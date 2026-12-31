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
import { useMutation } from "@tanstack/react-query";
import { UUIDV4 } from "@/types/utils/idTypes";

interface UseGenerateNightSchedulesRequest {
  sessionId: string;
}

export function useGenerateNightSchedules() {
  return useMutation({
    mutationFn: async (req: UseGenerateNightSchedulesRequest, { client }) => {
      const { sessionId } = req;
      const session = await client.ensureQueryData(sessionQueryOptions(sessionId));
      const daysOffSchedule = await client.ensureQueryData(getUseDaysOffScheduleOptions(sessionId));
      const bunks = (await client.ensureInfiniteQueryData(bunkListQueryOptions(sessionId, {}))).pages.flatMap(page => page.docs);
      const attendees = (await client.ensureInfiniteQueryData(attendeeListQueryOptions(sessionId))).pages.flatMap(page => page.docs);

      return generateNightSchedules({
        session,
        daysOffSchedule,
        bunks,
        attendees
      })
    }
  })
}

// TODO: handle days when counselors are "ALL ON"

interface GenerateNightSchedulesRequest extends Omit<ValidateNightScheduleInput, "nightSchedule"> {
  session: Session;
}

interface GenerateNightSchedulesResult {
  nightSchedules: NightSchedule[];
  /** Every rule the schedules break, e.g. positions left empty because there aren't enough counselors. */
  issues: ScheduleIssue[];
}

export default function generateNightSchedules(req: GenerateNightSchedulesRequest): GenerateNightSchedulesResult {
  const { session, daysOffSchedule, bunks, attendees } = req;
  const adminIds = attendees.filter(isAdminAttendee).map(admin => admin.attendeeId);

  const nightSchedulesByDate: { [date: string]: NightSchedule; } = {};
  for (let currDate = session.startDate.clone(); currDate.isBefore(session.endDate, "day"); currDate = currDate.add(1, 'day')) {
    nightSchedulesByDate[currDate.format("YYYY-MM-DD")] = {
      sessionId: session.id,
      date: currDate.clone(),
      bunks: {}
    };
  }
  for (const bunk of bunks) {
    if (isEmptyBunk(bunk)) continue;
    const bunkSchedules = generateNightSchedulesForBunk(bunk, daysOffSchedule, session);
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


function generateNightSchedulesForBunk(bunk: Bunk, daysOffSchedule: DaysOffSchedule, session: Session): { [date: string]: Record<NightSchedulePosition, number[]>; } {
  const positionCounts: { [counselorId: number]: Record<StrictExtract<NightSchedulePosition, "COUNSELOR-ON-DUTY" | "NIGHT-BUNK-DUTY">, number>; } = {};
  for (const counselorId of bunk.counselorIds) {
    positionCounts[counselorId] = {
      "COUNSELOR-ON-DUTY": 0,
      "NIGHT-BUNK-DUTY": 0
    };
  }

  const assignments: ReturnType<typeof generateNightSchedulesForBunk> = {};
  for (let currDate = session.startDate.clone(); currDate.isBefore(session.endDate, "day"); currDate = currDate.clone().add(1, 'day')) {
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

    assignments[currDate.format("YYYY-MM-DD")] = dayAssignments;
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
