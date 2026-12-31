import { PersonDirectory, Session } from "@/types/sessions/sessionTypes";
import { ActivityPreferences, Block, ProgramArea, SectionSchedule } from "@/types/scheduling/schedulingTypes";
import { AgeGroup, Bunk, Freeplay, NightSchedule, Post, SchedulingSectionType, SectionType } from "@/types/sessions/sessionTypes";
import { Gender, Name, Role } from "@/types/people/personTypes";
import { DistributiveOmit, ReplaceType } from "@/utils/types/typeUtils";
import { Timestamp } from "firebase/firestore";
import { Moment } from "moment";
import { TimeOnlyMoment } from "@/utils/timeUtils";
import { UUIDV4 } from "@/types/utils/idTypes";

export type PersonDirectoryDoc = Omit<PersonDirectory, "page">;

interface BasePersonDoc {
  uid?: string;
  /** When uid was set, which is just before the Auth account is created */
  uidLinkedAt?: Timestamp;
  email?: string;
  name: Name;
  role: Role;
  gender: Gender;
  dateOfBirth: Timestamp;
}

export interface CamperDoc extends BasePersonDoc {
  role: "CAMPER";
  nonoListIds: number[];
}

export interface BaseCounselorDoc extends BasePersonDoc {
  role: "STAFF" | "ADMIN";
  email: string;
  nonoListIds: number[];
  yesyesListIds: number[];
}

export interface StaffDoc extends BaseCounselorDoc {
  role: "STAFF";
}

export interface AdminDoc extends BaseCounselorDoc {
  role: "ADMIN";
  isSuperAdmin: boolean;
}

export type CounselorDoc = StaffDoc | AdminDoc;
export type PersonDoc = CamperDoc | StaffDoc | AdminDoc;

export type SessionDoc = ReplaceType<Omit<Session, "id">, Moment, Timestamp>;

interface BaseAttendeeDoc {
  snapshot: {
    name: Name;
    gender: Gender;
    dateOfBirth: Timestamp;
    nonoList: number[];
  }
  role: Role;
}

export interface CamperAttendeeDoc extends BaseAttendeeDoc {
  role: "CAMPER";
  ageGroup: AgeGroup;
  level: 1 | 2 | 3 | 4 | 5;
  bunkId: UUIDV4;
  isOptedOutFromSwim: boolean;
}

export interface StaffAttendeeDoc extends BaseAttendeeDoc {
  role: "STAFF";
  programCounselorFor?: string;
  bunkId: UUIDV4;
  isLeadBunkCounselor: boolean;
  snapshot: BaseAttendeeDoc['snapshot'] & { yesyesList: number[]; };
}

export interface AdminAttendeeDoc extends BaseAttendeeDoc {
  role: "ADMIN";
  snapshot: BaseAttendeeDoc['snapshot'] & { yesyesList: number[]; };
}

export type AttendeeDoc = CamperAttendeeDoc | StaffAttendeeDoc | AdminAttendeeDoc;

interface BaseSectionDoc {
  name: string;
  type: SectionType;
  startDate: Timestamp;
  endDate: Timestamp;
}
export interface CommonSectionDoc extends BaseSectionDoc { type: "COMMON" };
export interface SchedulingSectionDoc extends BaseSectionDoc {
  type: SchedulingSectionType;
  publishedAt: Timestamp | null;
}
export type SectionDoc = CommonSectionDoc | SchedulingSectionDoc;

export type BlockDoc = ReplaceType<Block, Moment, Timestamp>;
export type SectionScheduleDoc = ReplaceType<DistributiveOmit<SectionSchedule, "sessionId" | "sectionId">, Moment | TimeOnlyMoment, Timestamp>;
export type BunkDoc = Omit<Bunk, "bunkId" | "sessionId">;
export type NightScheduleDoc = Omit<NightSchedule, "date" | "sessionId">;
export type FreeplayDoc = Omit<Freeplay, "date" | "sessionId">;

export type ProgramAreaDoc = Omit<ProgramArea, "id">;
export type PostDoc = Omit<Post, "id">;

/** Written as YYYY-MM-DD. Older documents have timestamps instead. */
type DayOffDoc = string | Timestamp;

export interface DaysOffScheduleDoc {
  daysOffInSession: DayOffDoc[];
  daysOffByCounselorId: {
    [counselorId: number]: DayOffDoc[];
  }
}

export type ActivityPreferencesDoc = Omit<ActivityPreferences, "sessionId" | "sectionId">;