import { Moment } from "moment";
import { Gender, Name, Role } from "../people/personTypes";
import { StrictExtract } from "@/utils/types/typeUtils";
import { UUIDV4 } from "../utils/idTypes";

export interface Session {
  id: string;
  name: string;
  startDate: Moment;
  endDate: Moment;
  driveFolderId?: string;
  attendeeIds: {
    admins: number[];
    staff: number[];
    campers: Record<AgeGroup, number[]>;
  };
}

export type SchedulingSectionType = "BUNDLE" | "BUNK-JAMBO" | "NON-BUNK-JAMBO";
export type SectionType = SchedulingSectionType | "COMMON";

interface BaseSection {
  id: string;
  name: string;
  sessionId: string;
  type: SectionType;
  startDate: Moment;
  endDate: Moment;
}
export interface CommonSection extends BaseSection { type: "COMMON" };
export interface SchedulingSection extends BaseSection {
  type: SchedulingSectionType;
  publishedAt?: Moment;
}
export type Section = CommonSection | SchedulingSection;

export type AttendeeRole = StrictExtract<Role, "ADMIN" | "CAMPER" | "STAFF">;

interface BaseAttendee {
  attendeeId: number;
  sessionId: string;
  snapshot: {
    name: Name
    gender: Gender;
    dateOfBirth: Moment;
    nonoList: number[];
  };
  role: AttendeeRole;
}

export const AGE_GROUPS = ["NAV", "OCP"] as const;
export type AgeGroup = (typeof AGE_GROUPS)[number];

export const SWIM_LEVELS = [1, 2, 3, 4, 5] as const;
export type SwimLevel = (typeof SWIM_LEVELS)[number];

export interface CamperAttendee extends BaseAttendee {
  role: "CAMPER";
  ageGroup: AgeGroup;
  level: SwimLevel;
  bunkId: UUIDV4;
  isOptedOutFromSwim: boolean;
}
export interface StaffAttendee extends BaseAttendee {
  role: "STAFF";
  programCounselorFor?: string;
  bunkId: UUIDV4;
  isLeadBunkCounselor: boolean;
  snapshot: BaseAttendee['snapshot'] & { yesyesList: number[] };
}
export interface AdminAttendee extends BaseAttendee {
  role: "ADMIN";
  snapshot: BaseAttendee['snapshot'] & { yesyesList: number[] };
}
export type Attendee = CamperAttendee | StaffAttendee | AdminAttendee;
export type CounselorAttendee = StaffAttendee | AdminAttendee;

export interface Bunk {
  bunkId: UUIDV4;
  sessionId: string;
  bunkNum: number;
  leadCounselorId: number;
  counselorIds: number[];
  camperIds: number[];
}

export type NightSchedulePosition = "COUNSELOR-ON-DUTY" | "NIGHT-BUNK-DUTY" | "ROVER";
export interface NightSchedule {
  sessionId: string;
  date: Moment;
  bunks: {
    [bunkId: UUIDV4]: Record<NightSchedulePosition, number[]>
  }
}

export interface Freeplay {
  sessionId: string;
  freeplayId: UUIDV4;
  date: Moment;
  posts: { [postId: string]: number[]; };
  buddies: Record<number, number[]>;
}

export interface Post {
  id: string;
  name: string;
  description?: string;
  requiresAdminSupervision: boolean;
}

export interface DaysOffSchedule {
  sessionId: string;
  daysOffInSession: Moment[];
  daysOffByCounselorId: {
    [counselorId: number]: Moment[];
  }
}

export interface PersonDirectoryItem {
  name: Name;
  role: Role;
}

export interface PersonDirectory {
  page: number;
  [personId: number]: PersonDirectoryItem;
}