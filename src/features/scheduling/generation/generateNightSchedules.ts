import { getSessionDays } from "@/features/scheduling/generation/generateDaysOffSchedule";
import { MIN_COUNSELORS_ON_DUTY, MIN_NIGHT_BUNK_DUTY } from "@/features/scheduling/validation/constants";
import { ScheduleIssue } from "@/features/scheduling/validation/scheduleIssues";
import { validateNightSchedule, ValidateNightScheduleInput } from "@/features/scheduling/validation/validateNightSchedule";
import { isCounselorOffOnDate } from "@/features/scheduling/validation/validationUtils";
import partition from "@/utils/data/partition";
import { isAdminAttendee } from "@/types/sessions/sessionTypeGuards";
import { attendeeListQueryOptions } from "@/hooks/attendees/useAttendeeList";
import { bunkListQueryOptions } from "@/hooks/bunks/useBunkList";
import { getUseDaysOffScheduleOptions } from "@/hooks/daysOffSchedules/useDaysOffSchedule";
import { sessionQueryOptions } from "@/hooks/sessions/useSession";
import { Bunk, DaysOffSchedule, NightSchedule, NightSchedulePosition, Session } from "@/types/sessions/sessionTypes";
import { isEmptyBunk } from "@/types/sessions/sessionUtils";
import shuffle from "@/utils/data/shuffle";
import { objectKeysAsNumbers } from "@/utils/stringUtils";
import { objectKeys, StrictExtract } from "@/utils/types/typeUtils";
import { formatCalendarDay } from "@/utils/timeUtils";
import { useMutation } from "@tanstack/react-query";
import { Moment } from "moment";
import { UUIDV4 } from "@/types/utils/idTypes";

interface UseGenerateNightSchedulesRequest extends Pick<GenerateNightSchedulesRequest, "night" | "otherNightSchedules"> {
  sessionId: string;
}

export function useGenerateNightSchedules() {
  return useMutation({
    mutationFn: async (req: UseGenerateNightSchedulesRequest, { client }) => {
      const { sessionId, night, otherNightSchedules } = req;

      // Always refetch: who is off, in the session or in each bunk may have changed since it was cached
      const [session, daysOffSchedule, bunkPages, attendeePages] = await Promise.all([
        client.fetchQuery({ ...sessionQueryOptions(sessionId), staleTime: 0 }),
        client.fetchQuery({ ...getUseDaysOffScheduleOptions(sessionId), staleTime: 0 }),
        client.fetchInfiniteQuery({ ...bunkListQueryOptions(sessionId), staleTime: 0 }),
        client.fetchInfiniteQuery({ ...attendeeListQueryOptions(sessionId), staleTime: 0 }),
      ]);

      return generateNightSchedules({
        session,
        daysOffSchedule,
        bunks: bunkPages.pages.flatMap(page => page.docs),
        attendees: attendeePages.pages.flatMap(page => page.docs),
        night,
        otherNightSchedules
      })
    }
  })
}

/** The session's nights: every day except the last. */
export function getSessionNights(session: Pick<Session, "startDate" | "endDate">): Moment[] {
  return getSessionDays(session).slice(0, -1);
}

// TODO: days when counselors are "ALL ON" get the same schedule as any other night, since nothing in the project defines
// the term. To confirm with the camp: which days are "ALL ON" and how they're chosen, whether anyone can
// have those days off, and who is counselor on duty, night bunk duty and rover on them. Generation and validateNightSchedule
// both need the answer, or validation will report what generation does on those nights.

interface GenerateNightSchedulesRequest extends Omit<ValidateNightScheduleInput, "nightSchedule"> {
  session: Session;
  /** The only night to generate. All of the session's nights are generated if omitted. */
  night?: Moment;
  /** The schedules of nights that aren't generated, so the duties on them count when balancing who does what. */
  otherNightSchedules?: NightSchedule[];
}

interface GenerateNightSchedulesResult {
  nightSchedules: NightSchedule[];
  /** Every rule the schedules break, e.g. positions left empty because there aren't enough counselors. */
  issues: ScheduleIssue[];
}

export default function generateNightSchedules(req: GenerateNightSchedulesRequest): GenerateNightSchedulesResult {
  const { session, daysOffSchedule, bunks, attendees, night, otherNightSchedules = [] } = req;
  const nights = getSessionNights(session).filter(date => !night || date.isSame(night, "day"));
  const adminIds = attendees.filter(isAdminAttendee).map(admin => admin.attendeeId);

  const nightSchedulesByDate: { [date: string]: NightSchedule; } = {};
  for (const date of nights) {
    nightSchedulesByDate[formatCalendarDay(date)] = {
      sessionId: session.id,
      date,
      bunks: {}
    };
  }
  for (const bunk of bunks) {
    if (isEmptyBunk(bunk)) continue;
    const bunkSchedules = generateNightSchedulesForBunk(bunk, daysOffSchedule, nights, otherNightSchedules);
    for (const dateStr in bunkSchedules) {
      nightSchedulesByDate[dateStr].bunks[bunk.bunkId] = bunkSchedules[dateStr];
    }
  }

  const nightSchedules = Object.values(nightSchedulesByDate);
  for (const nightSchedule of nightSchedules) {
    const roverIdsToBunkId: { [counselorId: number]: UUIDV4; } = {};
    for (const bunkId of objectKeys(nightSchedule.bunks)) {
      for (const roverId of nightSchedule.bunks[bunkId]["ROVER"]) {
        roverIdsToBunkId[roverId] = bunkId;
      }
    }

    // As for bunk counselors: nobody is on duty on their day off, or counselor on duty the night before it
    const nextDate = nightSchedule.date.clone().add(1, 'day');
    const { trueGroup: adminIdsWithTomorrowOff, falseGroup: availableAdminIds } = partition(
      adminIds.filter(adminId => !isCounselorOffOnDate(adminId, nightSchedule.date, daysOffSchedule)),
      adminId => isCounselorOffOnDate(adminId, nextDate, daysOffSchedule)
    );

    for (const bunkId of objectKeys(nightSchedule.bunks)) {
      nightSchedule.bunks[bunkId]["COUNSELOR-ON-DUTY"] = nightSchedule.bunks[bunkId]["COUNSELOR-ON-DUTY"].map(counselorId => {
        if (counselorId !== -1) return counselorId;
        const adminId = takeRandom(availableAdminIds);
        return adminId ?? null;
      }).filter(counselorId => counselorId !== null);
      nightSchedule.bunks[bunkId]["NIGHT-BUNK-DUTY"] = nightSchedule.bunks[bunkId]["NIGHT-BUNK-DUTY"].map(counselorId => {
        if (counselorId !== -1) return counselorId;
        const roverId = shuffle(objectKeysAsNumbers(roverIdsToBunkId)).shift();
        if (roverId === undefined) {
          const adminId = takeRandom(adminIdsWithTomorrowOff) ?? takeRandom(availableAdminIds);
          return adminId ?? null;
        }
        nightSchedule.bunks[roverIdsToBunkId[roverId]]["ROVER"] = nightSchedule.bunks[roverIdsToBunkId[roverId]]["ROVER"].filter(id => id !== roverId);
        delete roverIdsToBunkId[roverId];
        return roverId;
      }).filter(counselorId => counselorId !== null)
    }
  }

  const issues = nightSchedules.flatMap(nightSchedule => validateNightSchedule({ nightSchedule, attendees, bunks, daysOffSchedule }).issues);
  return { nightSchedules, issues };
}


function generateNightSchedulesForBunk(bunk: Bunk, daysOffSchedule: DaysOffSchedule, nights: Moment[], otherNightSchedules: NightSchedule[]): { [date: string]: Record<NightSchedulePosition, number[]>; } {
  const positionCounts: { [counselorId: number]: Record<StrictExtract<NightSchedulePosition, "COUNSELOR-ON-DUTY" | "NIGHT-BUNK-DUTY">, number>; } = {};
  // Counts duties in any bunk, since rovers fill in for other bunks
  const otherAssignments = otherNightSchedules.flatMap(nightSchedule => Object.values(nightSchedule.bunks));
  for (const counselorId of bunk.counselorIds) {
    positionCounts[counselorId] = {
      "COUNSELOR-ON-DUTY": otherAssignments.filter(assignments => assignments["COUNSELOR-ON-DUTY"].includes(counselorId)).length,
      "NIGHT-BUNK-DUTY": otherAssignments.filter(assignments => assignments["NIGHT-BUNK-DUTY"].includes(counselorId)).length
    };
  }

  const assignments: ReturnType<typeof generateNightSchedulesForBunk> = {};
  for (const currDate of nights) {
    const counselorsWithDayOff: number[] = [];
    const counselorsWithTomorrowOff: number[] = [];

    const isCurrDateADayOff = daysOffSchedule.daysOffInSession.some(dayOff => dayOff.isSame(currDate, 'day'));
    const isTomorrowADayOff = daysOffSchedule.daysOffInSession.some(dayOff => dayOff.isSame(currDate.clone().add(1, 'day'), 'day'));
    for (const counselorId of objectKeysAsNumbers(daysOffSchedule.daysOffByCounselorId)) {
      if (!bunk.counselorIds.includes(counselorId)) {
        continue;
      }
      if (isCurrDateADayOff && daysOffSchedule.daysOffByCounselorId[counselorId].some(day => day.isSame(currDate, 'day'))) {
        counselorsWithDayOff.push(counselorId);
      }
      if (isTomorrowADayOff && daysOffSchedule.daysOffByCounselorId[counselorId].some(day => day.isSame(currDate.clone().add(1, 'day'), 'day'))) {
        counselorsWithTomorrowOff.push(counselorId);
      }
    }

    const dayAssignments: Record<NightSchedulePosition, number[]> = {
      "COUNSELOR-ON-DUTY": [],
      "NIGHT-BUNK-DUTY": [],
      "ROVER": []
    };
    for (let i = 0; i < MIN_COUNSELORS_ON_DUTY; i++) {
      const eligibleCounselorIds = bunk.counselorIds.filter(counselorId => !counselorsWithDayOff.includes(counselorId) && !counselorsWithTomorrowOff.includes(counselorId) && !isAssigned(dayAssignments, counselorId));
      if (eligibleCounselorIds.length === 0) {
        dayAssignments["COUNSELOR-ON-DUTY"].push(-1);
        continue;
      }
      const eligibleCounselorIdsSortedByLeastCod = shuffle(eligibleCounselorIds).sort((a, b) => positionCounts[a]["COUNSELOR-ON-DUTY"] - positionCounts[b]["COUNSELOR-ON-DUTY"]);
      const assignedCounselorId = eligibleCounselorIdsSortedByLeastCod[0];
      dayAssignments["COUNSELOR-ON-DUTY"].push(assignedCounselorId);
      positionCounts[assignedCounselorId]["COUNSELOR-ON-DUTY"]++;
    }
    for (let i = 0; i < MIN_NIGHT_BUNK_DUTY; i++) {
      const eligibleCounselorIds = bunk.counselorIds.filter(counselorId => !counselorsWithDayOff.includes(counselorId) && !isAssigned(dayAssignments, counselorId));
      if (eligibleCounselorIds.length === 0) {
        dayAssignments["NIGHT-BUNK-DUTY"].push(-1);
        continue;
      }
      const eligibleCounselorIdsSortedByLeastNbd = shuffle(eligibleCounselorIds).sort((a, b) => positionCounts[a]["NIGHT-BUNK-DUTY"] - positionCounts[b]["NIGHT-BUNK-DUTY"]);
      const assignedCounselorId = eligibleCounselorIdsSortedByLeastNbd[0];
      dayAssignments["NIGHT-BUNK-DUTY"].push(assignedCounselorId);
      positionCounts[assignedCounselorId]["NIGHT-BUNK-DUTY"]++;
    }
    const remainingCounselorIds = bunk.counselorIds.filter(counselorId => !counselorsWithDayOff.includes(counselorId) && !isAssigned(dayAssignments, counselorId));
    dayAssignments["ROVER"] = remainingCounselorIds;

    assignments[formatCalendarDay(currDate)] = dayAssignments;
  }
  return assignments;
}

function isAssigned(assignments: NightSchedule['bunks'][UUIDV4], counselorId: number) {
  return [...assignments["COUNSELOR-ON-DUTY"], ...assignments["NIGHT-BUNK-DUTY"], ...assignments["ROVER"]].includes(counselorId);
}

/** Removes a random element from the array (in place) and returns it, or undefined if the array is empty. */
function takeRandom<T>(array: T[]): T | undefined {
  if (array.length === 0) return undefined;
  return array.splice(Math.floor(Math.random() * array.length), 1)[0];
}
