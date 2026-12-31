import { AdminAttendee, Attendee, CamperAttendee, CommonSection, SchedulingSection, SchedulingSectionType, Section, SectionType, StaffAttendee } from "./sessionTypes";

export function isCommonSectionType(sectionType: SectionType): sectionType is "COMMON" { return sectionType === "COMMON"; };
export function isSchedulingSectionType(sectionType: SectionType): sectionType is SchedulingSectionType { return sectionType === "BUNDLE" || sectionType === "BUNK-JAMBO" || sectionType === "NON-BUNK-JAMBO"; };
export function isIndividualAssignmentsSectionType(sectionType: SectionType) { return sectionType === "BUNDLE" || sectionType === "NON-BUNK-JAMBO"; }
export function isBunkAssignmentsSectionType(sectionType: SectionType) { return sectionType === "BUNK-JAMBO"; }

export function isCommonSection(section: Section): section is CommonSection { return section.type === "COMMON"; };
export function isSchedulingSection(section: Section): section is SchedulingSection { return section.type === "BUNDLE" || section.type === "BUNK-JAMBO" || section.type === "NON-BUNK-JAMBO"; };

export function isCamperAttendee(attendee: Attendee): attendee is CamperAttendee { return attendee.role === "CAMPER"; };
export function isStaffAttendee(attendee: Attendee): attendee is StaffAttendee { return attendee.role === "STAFF"; };
export function isAdminAttendee(attendee: Attendee): attendee is AdminAttendee { return attendee.role === "ADMIN"; };