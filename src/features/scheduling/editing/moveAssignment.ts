import { ActivityWithAssignments, SectionSchedule } from "@/types/scheduling/schedulingTypes";
import { isBundleActivity } from "@/types/scheduling/schedulingTypeGuards";
import { AgeGroup } from "@/types/sessions/sessionTypes";
import { UUIDV4 } from "@/types/utils/idTypes";

export const ASSIGNMENT_FIELDS = ["camperIds", "staffIds", "adminIds", "bunkIds"] as const;
export type AssignmentField = (typeof ASSIGNMENT_FIELDS)[number];

export interface AssignmentListLocation {
  blockId: UUIDV4;
  activityId: UUIDV4;
  field: AssignmentField;
}

export interface AssignmentPosition {
  listId: string;
  index: number;
}

const SEPARATOR = "|";

/** Droppable ID for one assignment list (e.g. the campers of one activity). */
export function getAssignmentListId({ blockId, activityId, field }: AssignmentListLocation): string {
  return [blockId, activityId, field].join(SEPARATOR);
}

/**
 * Droppable type for an assignment list. Items can only be dropped into lists of the same type,
 * so assignees can only move between activities in the same block, and only into a list for the same role.
 */
export function getAssignmentListType(blockId: UUIDV4, field: AssignmentField): string {
  return [blockId, field].join(SEPARATOR);
}

/** Draggable ID for one assignee. Must be unique across the whole grid. */
export function getAssignmentItemId(location: AssignmentListLocation, assigneeId: number | UUIDV4): string {
  return [getAssignmentListId(location), assigneeId].join(SEPARATOR);
}

export function parseAssignmentListId(listId: string): AssignmentListLocation | null {
  const [blockId, activityId, field] = listId.split(SEPARATOR);
  if (!blockId || !activityId || !ASSIGNMENT_FIELDS.includes(field as AssignmentField)) {
    return null;
  }
  // IDs come from our own droppable IDs, so cast rather than validate (asUUID would throw on non-UUID keys)
  return { blockId: blockId as UUIDV4, activityId: activityId as UUIDV4, field: field as AssignmentField };
}

/** Inverse of getAssignmentItemId for people. Returns null for bunks, whose IDs are UUIDs. */
export function parseAssignmentItemId(itemId: string): { location: AssignmentListLocation; assigneeId: number } | null {
  const separatorIndex = itemId.lastIndexOf(SEPARATOR);
  const location = parseAssignmentListId(itemId.slice(0, separatorIndex));
  const assigneeId = Number(itemId.slice(separatorIndex + 1));
  if (separatorIndex === -1 || !location || !Number.isInteger(assigneeId)) {
    return null;
  }
  return { location, assigneeId };
}

/**
 * Bundle activities are meant for one age group. Returns false when a camper would be placed in an activity for the
 * other age group, so the UI can ask for confirmation. Jamboree activities, non-camper assignees and unknown campers return true.
 */
export function canAssignToActivity(
  field: AssignmentField,
  assigneeId: number,
  activity: ActivityWithAssignments | undefined,
  camperAgeGroups: Record<number, AgeGroup> = {},
): boolean {
  if (field !== "camperIds" || !activity || !isBundleActivity(activity)) {
    return true;
  }
  const camperAgeGroup = camperAgeGroups[assigneeId];
  return camperAgeGroup === undefined || camperAgeGroup === activity.ageGroup;
}

export function getAssignmentList(activity: ActivityWithAssignments | undefined, field: AssignmentField): number[] | undefined {
  const list = (activity as Partial<Record<AssignmentField, number[]>> | undefined)?.[field];
  return Array.isArray(list) ? list : undefined;
}

/** Looks up one assignment list in a schedule. Undefined if the block, activity or list doesn't exist. */
export function getScheduleAssignmentList(schedule: SectionSchedule, { blockId, activityId, field }: AssignmentListLocation): number[] | undefined {
  return getAssignmentList(schedule.blocks[blockId]?.activities[activityId], field);
}

/** Returns a copy of the schedule with one assignment list replaced. The block and activity must exist. */
export function setScheduleAssignmentList(schedule: SectionSchedule, { blockId, activityId, field }: AssignmentListLocation, list: number[]): SectionSchedule {
  const block = schedule.blocks[blockId];
  return {
    ...schedule,
    blocks: {
      ...schedule.blocks,
      [blockId]: {
        ...block,
        activities: { ...block.activities, [activityId]: { ...block.activities[activityId], [field]: list } },
      },
    },
  } as SectionSchedule;
}

export function isSameAssignmentList(a: number[] | undefined, b: number[] | undefined): boolean {
  return !!a && !!b && a.length === b.length && a.every((id, i) => id === b[i]);
}

/** The assignment lists that differ between the base schedule and the edited one. */
export function getChangedAssignmentLists(base: SectionSchedule, edited: SectionSchedule): AssignmentListLocation[] {
  const changed: AssignmentListLocation[] = [];
  for (const [blockId, block] of Object.entries(edited.blocks) as [UUIDV4, SectionSchedule["blocks"][UUIDV4]][]) {
    for (const [activityId, activity] of Object.entries(block.activities) as [UUIDV4, ActivityWithAssignments][]) {
      for (const field of ASSIGNMENT_FIELDS) {
        const location = { blockId, activityId, field };
        const editedList = getAssignmentList(activity, field);
        if (editedList && !isSameAssignmentList(editedList, getScheduleAssignmentList(base, location))) {
          changed.push(location);
        }
      }
    }
  }
  return changed;
}

/**
 * Returns a copy of the schedule with one assignee moved from the source list to the destination list.
 * Returns the original schedule unchanged if the move is invalid
 * (different block or role, unknown list, or the assignee is already in the destination activity).
 * Age groups aren't enforced here: see canAssignToActivity, which the UI uses to ask for confirmation.
 */
export function moveAssignment(schedule: SectionSchedule, source: AssignmentPosition, destination: AssignmentPosition): SectionSchedule {
  const from = parseAssignmentListId(source.listId);
  const to = parseAssignmentListId(destination.listId);
  if (!from || !to || from.blockId !== to.blockId || from.field !== to.field) {
    return schedule;
  }

  const { blockId, field } = from;
  const block = schedule.blocks[blockId];
  const fromActivity = block?.activities[from.activityId];
  const toActivity = block?.activities[to.activityId];
  const fromList = getAssignmentList(fromActivity, field);
  const toList = getAssignmentList(toActivity, field);
  if (!fromList || !toList) {
    return schedule;
  }

  const isSameActivity = from.activityId === to.activityId;
  if (isSameActivity && source.index === destination.index) {
    return schedule;
  }

  const newFromList = [...fromList];
  const [assigneeId] = newFromList.splice(source.index, 1);
  if (assigneeId === undefined) {
    return schedule;
  }

  let updatedActivities: Record<UUIDV4, ActivityWithAssignments>;
  if (isSameActivity) {
    newFromList.splice(destination.index, 0, assigneeId);
    updatedActivities = { [from.activityId]: { ...fromActivity, [field]: newFromList } as ActivityWithAssignments };
  } else {
    if (toList.includes(assigneeId)) {
      return schedule;
    }
    const newToList = [...toList];
    newToList.splice(destination.index, 0, assigneeId);
    updatedActivities = {
      [from.activityId]: { ...fromActivity, [field]: newFromList } as ActivityWithAssignments,
      [to.activityId]: { ...toActivity, [field]: newToList } as ActivityWithAssignments,
    };
  }

  return {
    ...schedule,
    blocks: {
      ...schedule.blocks,
      [blockId]: {
        ...block,
        activities: { ...block.activities, ...updatedActivities },
      },
    },
  } as SectionSchedule;
}
