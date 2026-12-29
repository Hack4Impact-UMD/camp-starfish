import { ActivityWithAssignments, Block, SectionSchedule } from "@/types/scheduling/schedulingTypes";
import { UUIDV4 } from "@/types/utils/idTypes";
import { AssignmentField, getAssignmentList, isSameAssignmentList } from "./moveAssignment";

// Not bunkNums: those are bunk numbers, which can equal a person's ID
const PERSON_FIELDS = ["camperIds", "staffIds", "adminIds"] as const satisfies readonly AssignmentField[];

/** Everyone the schedule lists (in activities and periods off) who isn't one of the given attendees, e.g. because they were removed from the session. */
export function getPeopleNotInSession(schedule: SectionSchedule, sessionAttendeeIds: number[]): number[] {
  const attendeeIds = new Set(sessionAttendeeIds);
  const listedIds = [
    ...Object.values<number[]>(schedule.alternatePeriodsOff ?? {}).flat(),
    ...Object.values<Block>(schedule.blocks).flatMap((block) => [
      ...(block.periodsOff ?? []),
      ...Object.values<ActivityWithAssignments>(block.activities).flatMap((activity) => PERSON_FIELDS.flatMap((field) => getAssignmentList(activity, field) ?? [])),
    ]),
  ];
  return [...new Set(listedIds)].filter((id) => !attendeeIds.has(id)).sort((a, b) => a - b);
}

/** Returns a copy of the schedule without the given people. Bunk numbers and everyone else keep their place and order. */
export function removePeopleFromSchedule(schedule: SectionSchedule, personIds: number[]): SectionSchedule {
  const removedIds = new Set(personIds);
  const withoutRemoved = (ids: number[]) => ids.filter((id) => !removedIds.has(id));

  const removeFromActivity = (activity: ActivityWithAssignments) => {
    const updated: Partial<Record<AssignmentField, number[]>> = {};
    for (const field of PERSON_FIELDS) {
      const list = getAssignmentList(activity, field);
      if (list) updated[field] = withoutRemoved(list);
    }
    return { ...activity, ...updated };
  };

  return {
    ...schedule,
    alternatePeriodsOff: Object.fromEntries(Object.entries(schedule.alternatePeriodsOff ?? {}).map(([periodId, ids]) => [periodId, withoutRemoved(ids)])),
    blocks: Object.fromEntries(Object.entries<Block>(schedule.blocks).map(([blockId, block]) => [blockId, {
      ...block,
      // Lists missing from older data stay missing, so saving doesn't treat them as edited
      ...(block.periodsOff && { periodsOff: withoutRemoved(block.periodsOff) }),
      activities: Object.fromEntries(Object.entries<ActivityWithAssignments>(block.activities).map(([activityId, activity]) => [activityId, removeFromActivity(activity)])),
    }])),
  } as SectionSchedule;
}

function isEditedList(base: number[] | undefined, edited: number[] | undefined): boolean {
  return !!edited && !isSameAssignmentList(edited, base);
}

/** The periods off that differ between the base schedule and the edited one. */
export function getChangedPeriodsOff(base: SectionSchedule, edited: SectionSchedule): { blockIds: UUIDV4[]; alternatePeriodIds: string[] } {
  return {
    blockIds: (Object.keys(edited.blocks) as UUIDV4[]).filter((blockId) => isEditedList(base.blocks[blockId]?.periodsOff, edited.blocks[blockId].periodsOff)),
    alternatePeriodIds: Object.keys(edited.alternatePeriodsOff ?? {}).filter((periodId) => isEditedList(base.alternatePeriodsOff?.[periodId], edited.alternatePeriodsOff[periodId])),
  };
}
