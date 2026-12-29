import { AgeGroup, SchedulingSectionType } from "../sessions/sessionTypes";
import { UUIDV4 } from "../utils/idTypes";
import { TimeOnlyMoment } from "@/utils/timeUtils";

interface BaseSectionSchedule {
  sessionId: string;
  sectionId: string;
  type: SchedulingSectionType;
  blocks: Record<UUIDV4, Block>;
  alternatePeriodsOff: { [periodId: string]: number[] };
}
export interface BundleSectionSchedule extends BaseSectionSchedule {
  type: "BUNDLE",
  blocks: Record<UUIDV4, BundleBlock>;
}
export interface BunkJamboreeSectionSchedule extends BaseSectionSchedule {
  type: "BUNK-JAMBO",
  blocks: Record<UUIDV4, BunkJamboreeBlock>;
}
export interface NonBunkJamboreeSectionSchedule extends BaseSectionSchedule {
  type: "NON-BUNK-JAMBO",
  blocks: Record<UUIDV4, NonBunkJamboreeBlock>;
}
export type SectionSchedule = BundleSectionSchedule | BunkJamboreeSectionSchedule | NonBunkJamboreeSectionSchedule;

interface BaseBlock {
  startTime: TimeOnlyMoment;
  endTime: TimeOnlyMoment;
  activities: Record<UUIDV4, ActivityWithAssignments>;
  periodsOff: number[];
}
export interface BundleBlock extends BaseBlock { activities: Record<UUIDV4, BundleActivityWithAssignments>; }
export interface BunkJamboreeBlock extends BaseBlock { activities: Record<UUIDV4, BunkJamboreeActivityWithAssignments>; }
export interface NonBunkJamboreeBlock extends BaseBlock { activities: Record<UUIDV4, NonBunkJamboreeActivityWithAssignments>; }
export interface EmptyBlock extends BaseBlock { activities: Record<UUIDV4, never>; };
export type Block = BundleBlock | BunkJamboreeBlock | NonBunkJamboreeBlock | EmptyBlock;

export type BundleActivityWithAssignments = BundleActivity & IndividualActivityAssignments;
export type BunkJamboreeActivityWithAssignments = JamboreeActivity & BunkActivityAssignments;
export type NonBunkJamboreeActivityWithAssignments = JamboreeActivity & IndividualActivityAssignments;
export type ActivityWithAssignments = BundleActivityWithAssignments | BunkJamboreeActivityWithAssignments | NonBunkJamboreeActivityWithAssignments;

interface BaseActivity {
  name: string;
  description: string;
}
export interface JamboreeActivity extends BaseActivity {
  programAreaId?: never;
  ageGroup?: never;
};
export interface BundleActivity extends BaseActivity {
  programAreaId: string;
  ageGroup: AgeGroup;
}
export interface ProgramArea {
  id: string;
  name: string;
  description?: string;
  isDeleted: boolean;
  ageGroups: AgeGroup[]
}
export type Activity = BundleActivity | JamboreeActivity;

export interface IndividualActivityAssignments {
  camperIds: number[];
  staffIds: number[];
  adminIds: number[];
}
export interface BunkActivityAssignments {
  bunkIds: UUIDV4[];
  adminIds: number[];
}
export type ActivityAssignments = IndividualActivityAssignments | BunkActivityAssignments;

export interface AssigneeActivityPreferences { [activityId: UUIDV4]: number; };

export interface IndividualBlockActivityPreferences { [camperId: number]: AssigneeActivityPreferences; }
export interface BunkBlockActivityPreferences { [bunkId: UUIDV4]: AssigneeActivityPreferences; }
export type BlockActivityPreferences = IndividualBlockActivityPreferences | BunkBlockActivityPreferences;

export type BaseActivityPreferences = {
  type: SchedulingSectionType
  sessionId: string;
  sectionId: string;
  blocks: Record<UUIDV4, BlockActivityPreferences>;
};
export interface IndividualActivityPreferences extends BaseActivityPreferences { type: "BUNDLE" | "NON-BUNK-JAMBO"; blocks: Record<UUIDV4, IndividualBlockActivityPreferences>; };
export interface BunkActivityPreferences extends BaseActivityPreferences { type: "BUNK-JAMBO"; blocks: Record<UUIDV4, BunkBlockActivityPreferences>; };
export type ActivityPreferences = IndividualActivityPreferences | BunkActivityPreferences;
