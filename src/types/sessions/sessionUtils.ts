import { AgeGroup, Bunk, SectionType, Session } from "./sessionTypes";

export const sectionTypes: SectionType[] = ["COMMON", "BUNDLE", "BUNK-JAMBO", "NON-BUNK-JAMBO"];
export function getFullSectionTypeName(sectionType: SectionType) {
  return {
    "COMMON": "Common",
    "BUNDLE": "Bundle",
    "BUNK-JAMBO": "Bunk Jamboree",
    "NON-BUNK-JAMBO": "Non-Bunk Jamboree"
  }[sectionType];
}

export function attendeeIds(session: Session) {
  return [
    ...session.attendeeIds.admins,
    ...session.attendeeIds.staff,
    ...camperIds(session)
  ]
}

export function camperIds(session: Session, ageGroup?: AgeGroup) {
  switch (ageGroup) {
    case "NAV": return session.attendeeIds.campers.NAV;
    case "OCP": return session.attendeeIds.campers.OCP;
    default: return [...session.attendeeIds.campers.NAV, ...session.attendeeIds.campers.OCP
    ]
  }
}

export function emptyAttendeeIds(): Session['attendeeIds'] {
  return {
    admins: [],
    staff: [],
    campers: {
      NAV: [],
      OCP: []
    }
  }
}

export function hasAttendee(session: Session, attendeeId: number): boolean {
  return attendeeIds(session).includes(attendeeId);
}

/** Bunks stay after their last member leaves the session, since schedules and preferences refer to them by number. */
export function isEmptyBunk(bunk: Bunk): boolean {
  return bunk.camperIds.length === 0 && bunk.counselorIds.length === 0;
}

/** How a bunk is shown to people. Schedules can refer to a bunk that no longer exists, which has no number to show. */
export function getBunkLabel(bunk: Bunk | undefined): string {
  return bunk ? `Bunk ${bunk.bunkNum}` : "Unknown bunk";
}
