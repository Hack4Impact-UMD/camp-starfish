import { BunkActivityAssignments, IndividualActivityAssignments } from "@/types/scheduling/schedulingTypes";
import { isAdminAttendee, isCamperAttendee, isStaffAttendee } from "@/types/sessions/sessionTypeGuards";
import { AdminAttendee, Attendee, Bunk, CamperAttendee, CounselorAttendee, Freeplay, StaffAttendee } from "@/types/sessions/sessionTypes";
import { getFullName } from "@/types/people/personUtils";
import { toRecord } from "@/utils/data/toRecord";

export function canBeAssignedToIndividualActivityAssignments(attendee: Attendee, assignments: IndividualActivityAssignments) {
  const attendeeIds = getAttendeeIdsFromIndividualActivityAssignments(assignments);
  if (isCamperAttendee(attendee)) {
    return attendee.snapshot.nonoList.every((id) => !attendeeIds.includes(id))
  }
  const counselorIds = getCounelorIdsFromIndividualActivityAssignments(assignments);
  // Counselors in a relationship (yesyes list) must not share an activity.
  return attendee.snapshot.nonoList.every((id) => !attendeeIds.includes(id)) && attendee.snapshot.yesyesList.every((id) => !counselorIds.includes(id));
}

export function getAttendeeIdsFromIndividualActivityAssignments(assignments: IndividualActivityAssignments) {
  return [...assignments.camperIds, ...assignments.staffIds, ...assignments.adminIds];
}

export function getCounelorIdsFromIndividualActivityAssignments(assignments: IndividualActivityAssignments) {
  return [...assignments.staffIds, ...assignments.adminIds];
}

export function canBeAssignedToBunkAssignments(assignee: Bunk, assignments: BunkActivityAssignments, bunksByBunkNum: { [bunkNum: number]: Bunk; }, bunkMembersById: { [bunkMemberId: number]: StaffAttendee | CamperAttendee }): boolean
export function canBeAssignedToBunkAssignments(assignee: AdminAttendee, assignments: BunkActivityAssignments, bunksByBunkNum: { [bunkNum: number]: Bunk; }): boolean
export function canBeAssignedToBunkAssignments(assignee: AdminAttendee | Bunk, assignments: BunkActivityAssignments, bunksByBunkNum: { [bunkNum: number]: Bunk; }, bunkMembersById?: { [bunkMemberId: number]: StaffAttendee | CamperAttendee }): boolean {
  const attendeeIds = getAttendeeIdsFromBunkAssignments(assignments, bunksByBunkNum);
  const counselorIds = getCounselorIdsFromBunkAssignments(assignments, bunksByBunkNum);
  if ('attendeeId' in assignee) {
    return assignee.snapshot.nonoList.every((id) => !attendeeIds.includes(id)) && assignee.snapshot.yesyesList.every((id) => !counselorIds.includes(id));
  } else if (!bunkMembersById) {
    throw Error("Missing bunkMembersById field when checking if bunk can be assigned to bunk activity assignments.");
  };
  // Check the members of the bunk being assigned against everyone already in the activity.
  return assignee.camperIds.every((camperId: number) => {
    const camper = bunkMembersById[camperId] as CamperAttendee | undefined;
    return !camper || camper.snapshot.nonoList.every((id) => !attendeeIds.includes(id));
  }) && assignee.counselorIds.every((counselorId: number) => {
    const staffer = bunkMembersById[counselorId] as StaffAttendee | undefined;
    return !staffer || (staffer.snapshot.nonoList.every((id) => !attendeeIds.includes(id)) && staffer.snapshot.yesyesList.every((id) => !counselorIds.includes(id)));
  });
}

export function getAttendeeIdsFromBunkAssignments(assignments: BunkActivityAssignments, bunksByBunkNum: { [bunkNum: number]: Bunk }) {
  const attendeeIds = [...assignments.adminIds];
  assignments.bunkNums.forEach((bunkNum: number) => attendeeIds.push(...bunksByBunkNum[bunkNum].camperIds, ...bunksByBunkNum[bunkNum].counselorIds));
  return attendeeIds;
}

export function getCounselorIdsFromBunkAssignments(assignments: BunkActivityAssignments, bunksByBunkNum: { [bunkNum: number]: Bunk }) {
  const attendeeIds = [...assignments.adminIds];
  assignments.bunkNums.forEach((bunkNum: number) => attendeeIds.push(...bunksByBunkNum[bunkNum].counselorIds));
  return attendeeIds;
}

export function getFreeplayAssignmentId(freeplay: Freeplay | null, id: number): number[] | number | string | null {
  if (!freeplay) return null;
  for (const [postId, counselorIds] of Object.entries(freeplay.posts)) {
    if (counselorIds.includes(id)) {
      return postId;
    }
  }

  for (const [staffId, camperIds] of Object.entries(freeplay.buddies)) {
    if (Number(staffId) === id) {
      return camperIds;
    } else if (camperIds.includes(id)) {
      return Number(staffId);
    }
  }
  return null;
}

export function getAttendeesById<T extends Attendee>(attendees: T[]): Record<number, T> {
  const attendeesById: Record<number, T> = {};
  attendees.forEach(attendee => attendeesById[attendee.attendeeId] = attendee);
  return attendeesById;
}

export function groupAttendeesByBunk<T extends Attendee>(attendees: T[]): Record<number, T[]> {
  const attendeesByBunk: Record<number, T[]> = {};
  attendees.forEach(attendee => {
    if (isAdminAttendee(attendee)) {
      if (!attendeesByBunk[-1]) {
        attendeesByBunk[-1] = [];
      }
      attendeesByBunk[-1].push(attendee);
      return;
    }
    if (!attendeesByBunk[attendee.bunk]) {
      attendeesByBunk[attendee.bunk] = [];
    }
    attendeesByBunk[attendee.bunk].push(attendee);
  });
  return attendeesByBunk;
}

export function getAttendeeName(attendeesById: Record<number, Attendee>, attendeeId: number): string {
  const attendee = attendeesById[attendeeId];
  return attendee ? getFullName(attendee.snapshot.name) : `#${attendeeId}`;
}

export interface AttendeeGroups {
  campers: CamperAttendee[];
  staff: StaffAttendee[];
  admins: AdminAttendee[];
  attendeesById: Record<number, Attendee>;
  campersByBunk: Record<number, CamperAttendee[]>;
  staffByBunk: Record<number, StaffAttendee[]>;
}

export function getAttendeeGroups(attendees: Attendee[]): AttendeeGroups {
  const campers = attendees.filter(isCamperAttendee);
  const staff = attendees.filter(isStaffAttendee);
  const admins = attendees.filter(isAdminAttendee);
  return {
    campers,
    staff,
    admins,
    attendeesById: getAttendeesById(attendees),
    campersByBunk: groupAttendeesByBunk(campers),
    staffByBunk: groupAttendeesByBunk(staff),
  };
}

export function getYesYesListGroups(counselors: CounselorAttendee[]): number[][] {
  const yesyesListGroups: number[][] = [];
  const counselorsById = toRecord(counselors, (counselor) => counselor.attendeeId);
  const visitedCounselorIds = new Set<number>();
  for (const counselor of counselors) {
    if (!visitedCounselorIds.has(counselor.attendeeId)) {
      const group = getYesYesListGroup(counselor.attendeeId, visitedCounselorIds, counselorsById);
      yesyesListGroups.push(group);
    }
  }
  return yesyesListGroups;
}

function getYesYesListGroup(firstCounselorId: number, visited: Set<number>, counselorsById: Record<number, CounselorAttendee>): number[] {
  const group: number[] = [];
  const stack: number[] = [firstCounselorId];
  while (stack.length !== 0) {
    const nextCounselorId = stack.pop()!;
    // yes-yes partners who aren't counselors in this session are skipped
    if (!visited.has(nextCounselorId) && counselorsById[nextCounselorId]) {
      group.push(nextCounselorId);
      stack.push(...counselorsById[nextCounselorId].snapshot.yesyesList);
      visited.add(nextCounselorId);
    }
  }
  return group;
}