import { getUseDaysOffSectionsOptions } from "@/hooks/daysOffSchedules/useDaysOffSections";
import { counselorListQueryOptions } from "@/hooks/daysOffSchedules/useCounselorList";
import { sessionQueryOptions } from "@/hooks/sessions/useSession";
import { CounselorAttendee, DaysOffSchedule, Session } from "@/types/sessions/sessionTypes";
import { isAdminAttendee, isStaffAttendee } from "@/types/sessions/sessionTypeGuards";
import { groupBy } from "@/utils/data/groupBy";
import partition from "@/utils/data/partition";
import shuffle from "@/utils/data/shuffle";
import { toRecord } from "@/utils/data/toRecord";
import { isDayInRange } from "@/utils/timeUtils";
import { UUIDV4 } from "@/types/utils/idTypes";
import { objectEntries } from "@/utils/types/typeUtils";
import { useMutation } from "@tanstack/react-query";
import { Moment } from "moment";

const DAYS_PER_WEEK = 7;

/** A scheduling section and the program areas its activities belong to (only bundles have program areas). */
export interface DaysOffSection {
  id: string;
  name: string;
  startDate: Moment;
  endDate: Moment;
  programAreaIds: string[];
}

/** The part of a calendar week (Sunday to Saturday) that falls within the session. */
export interface SessionWeek {
  days: Moment[];
  isPartial: boolean;
}

export type DaysOffWarning =
  | { code: "NO_SESSION_DAYS" }
  | { code: "NO_COUNSELORS" }
  | { code: "COUNSELORS_WITHOUT_ANY_DAY_OFF"; counselorIds: number[] }
  | { code: "COUNSELORS_WITHOUT_DAY_OFF"; week: SessionWeek; counselorIds: number[] }
  | { code: "BUNK_WITHOUT_COUNSELORS"; day: Moment; bunkId: UUIDV4 }
  | { code: "SECTION_WITHOUT_COUNSELORS"; section: DaysOffSection }
  | { code: "SECTION_WITHOUT_ADMINS"; section: DaysOffSection }
  | { code: "PROGRAM_AREA_WITHOUT_COUNSELORS"; section: DaysOffSection; programAreaId: string; counselorIds: number[] }
  | { code: "YES_YES_DAYS_OFF_DIFFER"; counselorIds: number[] }
  | { code: "YES_YES_NOT_MUTUAL"; counselorId: number; listedCounselorId: number };

interface UseGenerateDaysOffScheduleRequest {
  sessionId: string;
}

export default function useGenerateDaysOffSchedule() {
  return useMutation({
    mutationFn: async (req: UseGenerateDaysOffScheduleRequest, { client }) => {
      const { sessionId } = req;

      // Always refetch: cached attendees or sections may be out of date, e.g. right after a program counselor is assigned
      const [session, counselorPages, sections] = await Promise.all([
        client.fetchQuery({ ...sessionQueryOptions(sessionId), staleTime: 0 }),
        client.fetchInfiniteQuery({ ...counselorListQueryOptions(sessionId), staleTime: 0 }),
        client.fetchQuery({ ...getUseDaysOffSectionsOptions(sessionId), staleTime: 0 }),
      ]);
      const counselors = counselorPages.pages
        .flatMap(page => page.docs)
        .filter(attendee => isStaffAttendee(attendee) || isAdminAttendee(attendee));

      return generateDaysOffSchedule({ session, counselors: shuffle(counselors), sections });
    }
  })
}

export function getSessionDays(session: Pick<Session, "startDate" | "endDate">): Moment[] {
  const days: Moment[] = [];
  for (let day = session.startDate.clone().startOf("day"); day.isSameOrBefore(session.endDate, "day"); day = day.clone().add(1, "day")) {
    days.push(day);
  }
  return days;
}

export function getSessionWeeks(sessionDays: Moment[]): SessionWeek[] {
  const daysByWeek = groupBy(sessionDays, day => day.clone().startOf("week").format("YYYY-MM-DD"));
  return Object.keys(daysByWeek).sort().map(weekStart => ({
    days: daysByWeek[weekStart],
    isPartial: daysByWeek[weekStart].length < DAYS_PER_WEEK
  }));
}

interface DaysOffScheduleContext {
  session: Pick<Session, "id" | "startDate" | "endDate">;
  counselors: CounselorAttendee[];
  sections: DaysOffSection[];
}

export interface GeneratedDaysOffSchedule {
  schedule: DaysOffSchedule;
  warnings: DaysOffWarning[];
}

/**
 * Gives each counselor one day off per calendar week, spread evenly over the week's days.
 *
 * - A day never has more counselors off than an even spread over a full week needs, so a partial week only has room for
 *   a proportional share of the counselors. Whoever has had the fewest days off goes first; the rest are reported in the warnings.
 * - Counselors who list each other on their yes-yes lists get the same days off. In a full week that can take a day over its
 *   limit; in a partial week, groups larger than the limit get no day off.
 * - Where the limits allow, a section keeps at least one counselor and one admin, a bunk keeps at least one counselor
 *   each day, and a program area keeps at least one program counselor in each section that has activities for it.
 *
 * Deterministic: ties are broken by the order of `counselors`, so shuffle them first to vary the result.
 */
export function generateDaysOffSchedule(req: DaysOffScheduleContext): GeneratedDaysOffSchedule {
  const { session, counselors, sections } = req;

  const daysOffInSession = getSessionDays(session);
  const counselorsById = toRecord(counselors, counselor => counselor.attendeeId);
  const groups = getMutualYesYesGroups(counselors).map(group => group.map(id => counselorsById[id]));
  const daysOffByCounselorId: DaysOffSchedule["daysOffByCounselorId"] = {};
  counselors.forEach(counselor => daysOffByCounselorId[counselor.attendeeId] = []);

  const maxOffPerDay = Math.ceil(counselors.length / DAYS_PER_WEEK);

  for (const { days, isPartial } of getSessionWeeks(daysOffInSession)) {
    const maxOffInWeek = Math.ceil(counselors.length * days.length / DAYS_PER_WEEK);
    const numDaysOff = (group: CounselorAttendee[]) => daysOffByCounselorId[group[0].attendeeId].length;
    const isProgramCounselor = (counselor: CounselorAttendee) => isStaffAttendee(counselor) && counselor.programCounselorFor !== undefined;
    // In a full week everyone gets a day, so place the hardest to place first: larger groups, then program counselors.
    // In a partial week that would leave more bunks and program areas uncovered, because only some people get a day.
    const orderedGroups = isPartial
      ? groups.filter(group => group.length <= maxOffPerDay).sort((a, b) => numDaysOff(a) - numDaysOff(b))
      : [...groups].sort((a, b) => b.length - a.length || Number(b.some(isProgramCounselor)) - Number(a.some(isProgramCounselor)));

    const offByDay: CounselorAttendee[][] = days.map(() => []);
    let numOffInWeek = 0;
    let fewestDaysOffSkipped = Infinity;
    for (const group of orderedGroups) {
      const dayIndexes = days.map((_, index) => index);
      // In a full week, a group larger than the limit can still have a day to itself
      const openDayIndexes = dayIndexes.filter(index => offByDay[index].length === 0 || offByDay[index].length + group.length <= maxOffPerDay);
      if (isPartial) {
        // Don't give anyone another day ahead of a group that has had fewer but didn't fit this week
        if (numDaysOff(group) > fewestDaysOffSkipped) break;
        if (openDayIndexes.length === 0 || numOffInWeek + group.length > maxOffInWeek) {
          fewestDaysOffSkipped = numDaysOff(group);
          continue;
        }
      }

      const candidates = (openDayIndexes.length > 0 ? openDayIndexes : dayIndexes).map(index => ({
        index,
        costs: getDayOffCosts({ group, day: days[index], offThatDay: offByDay[index], counselors, sections, daysOffByCounselorId })
      }));
      const { index: chosenIndex } = candidates.reduce((best, candidate) => compareCosts(candidate.costs, best.costs) < 0 ? candidate : best);

      offByDay[chosenIndex].push(...group);
      group.forEach(counselor => daysOffByCounselorId[counselor.attendeeId].push(days[chosenIndex].clone()));
      numOffInWeek += group.length;
    }
  }

  const schedule: DaysOffSchedule = { sessionId: session.id, daysOffInSession, daysOffByCounselorId };
  return { schedule, warnings: getDaysOffWarnings(schedule, req) };
}

interface DayOffCostsRequest {
  group: CounselorAttendee[];
  day: Moment;
  offThatDay: CounselorAttendee[];
  counselors: CounselorAttendee[];
  sections: DaysOffSection[];
  daysOffByCounselorId: DaysOffSchedule["daysOffByCounselorId"];
}

/** How undesirable it is to give the group this day off, most important cost first. */
function getDayOffCosts(req: DayOffCostsRequest): number[] {
  const { group, day, offThatDay, counselors, sections, daysOffByCounselorId } = req;
  const groupIds = new Set(group.map(counselor => counselor.attendeeId));
  const offIds = new Set([...groupIds, ...offThatDay.map(counselor => counselor.attendeeId)]);

  // Admins aren't in a bunk, so they're spread out as a team of their own
  const teamOf = (counselor: CounselorAttendee) => isStaffAttendee(counselor) ? counselor.bunkId : null;
  let numEmptiedBunks = 0;
  let numTeammatesOff = 0;
  for (const team of new Set(group.map(teamOf))) {
    const teammates = counselors.filter(counselor => teamOf(counselor) === team);
    if (team !== null && teammates.every(teammate => offIds.has(teammate.attendeeId))) numEmptiedBunks++;
    numTeammatesOff += teammates.filter(teammate => offIds.has(teammate.attendeeId)).length;
  }

  let numSectionsWithoutCounselors = 0;
  let numSectionsWithoutAdmins = 0;
  let numUncoveredProgramAreas = 0;
  let numProgramCounselorsLost = 0;
  for (const section of sections.filter(section => isDayInRange(day, [section.startDate, section.endDate]))) {
    // Any day off during a section makes a counselor unavailable for all of it
    const isAlreadyOffInSection = (counselorId: number) => hasDayOffInSection(daysOffByCounselorId[counselorId], section);
    const isOffInSection = (counselorId: number) => groupIds.has(counselorId) || isAlreadyOffInSection(counselorId);
    // Only counts what this day off adds, so another day in a section they already miss costs nothing extra
    const newlyOff = group.filter(counselor => !isAlreadyOffInSection(counselor.attendeeId));
    if (newlyOff.length > 0 && counselors.every(counselor => isOffInSection(counselor.attendeeId))) numSectionsWithoutCounselors++;
    if (newlyOff.some(isAdminAttendee) && counselors.filter(isAdminAttendee).every(admin => isOffInSection(admin.attendeeId))) numSectionsWithoutAdmins++;
    for (const programAreaId of section.programAreaIds) {
      if (!newlyOff.some(counselor => isProgramCounselorFor(counselor, programAreaId))) continue;
      const programCounselors = counselors.filter(counselor => isProgramCounselorFor(counselor, programAreaId));
      if (programCounselors.every(counselor => isOffInSection(counselor.attendeeId))) numUncoveredProgramAreas++;
      numProgramCounselorsLost += programCounselors.filter(counselor => isOffInSection(counselor.attendeeId)).length;
    }
  }

  return [
    numSectionsWithoutCounselors,
    numSectionsWithoutAdmins,
    numEmptiedBunks,
    numUncoveredProgramAreas,
    offThatDay.length,
    numTeammatesOff,
    numProgramCounselorsLost,
  ];
}

function compareCosts(a: number[], b: number[]): number {
  const firstDifference = a.findIndex((cost, i) => cost !== b[i]);
  return firstDifference === -1 ? 0 : a[firstDifference] - b[firstDifference];
}

/** Checks any days off schedule, whether it was generated or edited by hand. */
export function getDaysOffWarnings(schedule: DaysOffSchedule, context: DaysOffScheduleContext): DaysOffWarning[] {
  const { session, counselors, sections } = context;
  const sessionDays = getSessionDays(session);
  if (sessionDays.length === 0) return [{ code: "NO_SESSION_DAYS" }];
  if (counselors.length === 0) return [{ code: "NO_COUNSELORS" }];

  const warnings: DaysOffWarning[] = [];
  const daysOffOf = (counselorId: number) => schedule.daysOffByCounselorId[counselorId] ?? [];
  const isOff = (counselorId: number, day: Moment) => daysOffOf(counselorId).some(dayOff => dayOff.isSame(day, "day"));

  const hasDayOff = (counselorId: number) => sessionDays.some(day => isOff(counselorId, day));
  const { trueGroup: idsWithDayOff, falseGroup: idsWithoutDayOff } = partition(counselors.map(counselor => counselor.attendeeId), hasDayOff);
  if (idsWithoutDayOff.length > 0) warnings.push({ code: "COUNSELORS_WITHOUT_ANY_DAY_OFF", counselorIds: idsWithoutDayOff });
  for (const week of getSessionWeeks(sessionDays)) {
    const counselorIds = idsWithDayOff.filter(id => !week.days.some(day => isOff(id, day)));
    if (counselorIds.length > 0) warnings.push({ code: "COUNSELORS_WITHOUT_DAY_OFF", week, counselorIds });
  }

  const staffByBunk = groupBy(counselors.filter(isStaffAttendee), staff => staff.bunkId);
  for (const day of sessionDays) {
    for (const [bunkId, staff] of objectEntries(staffByBunk)) {
      if (staff.every(staffer => isOff(staffer.attendeeId, day))) {
        warnings.push({ code: "BUNK_WITHOUT_COUNSELORS", day, bunkId });
      }
    }
  }

  for (const section of sections) {
    const isUnavailable = (counselor: CounselorAttendee) => hasDayOffInSection(daysOffOf(counselor.attendeeId), section);
    if (counselors.every(isUnavailable)) {
      warnings.push({ code: "SECTION_WITHOUT_COUNSELORS", section });
      continue;
    }
    const admins = counselors.filter(isAdminAttendee);
    if (admins.length > 0 && admins.every(isUnavailable)) warnings.push({ code: "SECTION_WITHOUT_ADMINS", section });
    for (const programAreaId of section.programAreaIds) {
      const programCounselors = counselors.filter(counselor => isProgramCounselorFor(counselor, programAreaId));
      if (programCounselors.length > 0 && programCounselors.every(isUnavailable)) {
        warnings.push({
          code: "PROGRAM_AREA_WITHOUT_COUNSELORS",
          section,
          programAreaId,
          counselorIds: programCounselors.map(counselor => counselor.attendeeId)
        });
      }
    }
  }

  const dayKeys = (counselorId: number) => daysOffOf(counselorId).map(day => day.format("YYYY-MM-DD")).sort().join();
  for (const group of getMutualYesYesGroups(counselors)) {
    if (group.some(counselorId => dayKeys(counselorId) !== dayKeys(group[0]))) {
      warnings.push({ code: "YES_YES_DAYS_OFF_DIFFER", counselorIds: group });
    }
  }
  const counselorsById = toRecord(counselors, counselor => counselor.attendeeId);
  for (const counselor of counselors) {
    for (const listedId of counselor.snapshot.yesyesList) {
      if (counselorsById[listedId] && !counselorsById[listedId].snapshot.yesyesList.includes(counselor.attendeeId)) {
        warnings.push({ code: "YES_YES_NOT_MUTUAL", counselorId: counselor.attendeeId, listedCounselorId: listedId });
      }
    }
  }
  return warnings;
}

/** How many people can be scheduled in a section. Counselors include admins. */
export interface SectionAvailability {
  section: DaysOffSection;
  numCounselorsAvailable: number;
  numCounselors: number;
  numAdminsAvailable: number;
  numAdmins: number;
}

/** Counts who has no day off during each section, in order of start date. */
export function getSectionAvailability(schedule: DaysOffSchedule, context: Pick<DaysOffScheduleContext, "counselors" | "sections">): SectionAvailability[] {
  const { counselors, sections } = context;
  const admins = counselors.filter(isAdminAttendee);
  return [...sections].sort((a, b) => a.startDate.diff(b.startDate)).map(section => {
    const isAvailable = (counselor: CounselorAttendee) => !hasDayOffInSection(schedule.daysOffByCounselorId[counselor.attendeeId] ?? [], section);
    return {
      section,
      numCounselorsAvailable: counselors.filter(isAvailable).length,
      numCounselors: counselors.length,
      numAdminsAvailable: admins.filter(isAvailable).length,
      numAdmins: admins.length
    };
  });
}

/** Groups counselors connected by yes-yes lists, only following pairs who list each other. Everyone else is in a group of one. */
function getMutualYesYesGroups(counselors: CounselorAttendee[]): number[][] {
  const counselorsById = toRecord(counselors, counselor => counselor.attendeeId);
  const visited = new Set<number>();
  const groups: number[][] = [];
  for (const { attendeeId } of counselors) {
    if (visited.has(attendeeId)) continue;
    visited.add(attendeeId);
    const group = [attendeeId];
    // The group grows while it's iterated over, so partners of partners are included too
    for (const memberId of group) {
      for (const partnerId of counselorsById[memberId].snapshot.yesyesList) {
        if (!visited.has(partnerId) && counselorsById[partnerId]?.snapshot.yesyesList.includes(memberId)) {
          visited.add(partnerId);
          group.push(partnerId);
        }
      }
    }
    groups.push(group);
  }
  return groups;
}

function hasDayOffInSection(daysOff: Moment[], section: Pick<DaysOffSection, "startDate" | "endDate">): boolean {
  return daysOff.some(day => isDayInRange(day, [section.startDate, section.endDate]));
}

function isProgramCounselorFor(counselor: CounselorAttendee, programAreaId: string): boolean {
  return isStaffAttendee(counselor) && counselor.programCounselorFor === programAreaId;
}
