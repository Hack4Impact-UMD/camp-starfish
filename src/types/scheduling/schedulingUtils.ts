import { ActivityPreferencesDoc, SectionScheduleDoc } from "@/data/firestore/types/documents";
import { isBundleActivity, isJamboreeActivity } from "@/types/scheduling/schedulingTypeGuards";
import { Activity, Block, BundleActivity, JamboreeActivity, SectionSchedule } from "@/types/scheduling/schedulingTypes";
import { SchedulingSectionType } from "../sessions/sessionTypes";
import { objectEntries } from "@/utils/types/typeUtils";
import { UUIDV4 } from "../utils/idTypes";
import { combineSortFns } from "@/utils/sortUtils";

export function getActivityName(activity: Activity): string {
  return isBundleActivity(activity) ? `${activity.programAreaId}: ${activity.name}` : activity.name;
}

const CAPITAL_A_CHAR_CODE = 65;
export function getBlockIndexFromNum(num: number) {
  if (num < 0) { throw new Error("Invalid block num"); }
  let numDigits = 1;
  let mult = 26;
  while (num >= mult) {
    num -= mult;
    numDigits++;
    mult *= 26;
  }
  let blockIndex = "";
  for (let i = 0; i < numDigits; i++) {
    const remainder = num % 26;
    blockIndex = String.fromCharCode(remainder + CAPITAL_A_CHAR_CODE) + blockIndex;
    num = (num - remainder) / 26;
  }
  return blockIndex;
}

export function getEmptySectionScheduleDoc(type: SchedulingSectionType): SectionScheduleDoc {
  return {
    type,
    blocks: {},
    alternatePeriodsOff: {}
  }
}

export function getEmptyActivityPreferencesDoc(type: SchedulingSectionType): ActivityPreferencesDoc {
  return {
    type,
    blocks: {}
  }
}

export function getBlocksInOrder(blocks: SectionSchedule['blocks']): [UUIDV4, Block][] {
  return objectEntries(blocks).sort(([blockIdA, blockA], [blockIdB, blockB]) => {
    if (blockA.startTime.isBefore(blockB.startTime)) {
      return -1;
    } else if (blockA.startTime.isAfter(blockB.startTime)) {
      return 1;
    } else if (blockA.endTime.isBefore(blockB.endTime)) {
      return -1;
    } else if (blockA.endTime.isAfter(blockB.endTime)) {
      return 1;
    }
    return blockIdA.localeCompare(blockIdB);
  });
}

type ActivityEntry = [UUIDV4, Activity];

function isBundleActivityEntries(activityEntries: ActivityEntry[]): activityEntries is [UUIDV4, BundleActivity][] {
  return activityEntries.length > 0 && isBundleActivity(activityEntries[0][1]);
}

function isJamboreeActivityEntries(activityEntries: ActivityEntry[]): activityEntries is [UUIDV4, JamboreeActivity][] {
  return activityEntries.length > 0 && isJamboreeActivity(activityEntries[0][1]);
}

export function getActivitiesInOrder(activities: SectionSchedule['blocks'][UUIDV4]['activities']): [UUIDV4, Activity][] {
  const activityEntries = objectEntries(activities) as ActivityEntry[];
  if (activityEntries.length === 0) {
    return [];
  } else if (isBundleActivityEntries(activityEntries)) {
    return activityEntries.sort(combineSortFns([
      ([_activityIdA, activityA], [_activityIdB, activityB]) => activityA.programAreaId.localeCompare(activityB.programAreaId),
      ([_activityIdA, activityA], [_activityIdB, activityB]) => activityA.name.localeCompare(activityB.name),
      ([activityIdA, _activityA], [activityIdB, _activityB]) => activityIdA.localeCompare(activityIdB),
    ]));
  } else if (isJamboreeActivityEntries(activityEntries)) {
    return activityEntries.sort(combineSortFns([
      ([_activityIdA, activityA], [_activityIdB, activityB]) => activityA.name.localeCompare(activityB.name),
      ([activityIdA, _activityA], [activityIdB, _activityB]) => activityIdA.localeCompare(activityIdB),
    ]));    
  }
  throw new Error("Unable to get activities in order");
}