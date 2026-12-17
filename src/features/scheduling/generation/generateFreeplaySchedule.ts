import { toRecord } from "@/utils/data/toRecord";
import { StaffAttendee, AdminAttendee, CamperAttendee, Freeplay, Post, Attendee } from "../../../types/sessions/sessionTypes";
import { groupBy } from "@/utils/data/groupBy";
import partition from "@/utils/data/partition";
import { Moment } from "moment";
import { useMutation } from "@tanstack/react-query";
import { attendeeListQueryOptions } from "@/hooks/attendees/useAttendeeList";
import { getUseFreeplayListOptions } from "@/hooks/freeplays/useFreeplayList";
import { postListQueryOptions } from "@/hooks/posts/usePostList";
import { UUIDV4 } from "@/types/utils/idTypes";
import { objectKeys } from "@/utils/types/typeUtils";

interface UseGenerateFreeplayScheduleRequest {
  sessionId: string;
  date: Moment;
}

export default function useGenerateFreeplaySchedule() {
  return useMutation({
    mutationFn: async (req: UseGenerateFreeplayScheduleRequest, { client }) => {
      const { sessionId, date } = req;

      const attendees = (await client.ensureInfiniteQueryData(attendeeListQueryOptions(sessionId))).pages.flatMap(page => page.docs);
      const posts = (await client.ensureInfiniteQueryData(postListQueryOptions())).pages.flatMap(page => page.docs);
      const otherFreeplaysInSession = (await client.ensureInfiniteQueryData(getUseFreeplayListOptions(sessionId, {
        where: [{ fieldPath: '__name__', operation: "!=", value: date.format("YYYY-MM-DD") }]
      }))).pages.flatMap(page => page.docs);

      return generateFreeplaySchedule({ sessionId, date, attendees, posts, otherFreeplaysInSession });
    }
  })
}

interface GenerateFreeplayScheduleRequest {
  sessionId: string;
  date: Moment;
  attendees: Attendee[];
  posts: Post[];
  otherFreeplaysInSession: Freeplay[];
}

export function generateFreeplaySchedule(req: GenerateFreeplayScheduleRequest): Freeplay {
  const { sessionId, date, attendees, posts, otherFreeplaysInSession } = req;

  const campers: CamperAttendee[] = [];
  const staff: StaffAttendee[] = [];
  const admins: AdminAttendee[] = [];
  attendees.forEach(attendee => {
    switch (attendee.role) {
      case "CAMPER":
        campers.push(attendee);
        break;
      case "STAFF":
        staff.push(attendee);
        break;
      case "ADMIN":
        admins.push(attendee);
        break;
      default: throw Error("Unknown attendee role");
    }
  });

  const campersById = toRecord(campers, c => c.attendeeId);
  const staffById = toRecord(staff, s => s.attendeeId);
  const adminsById = toRecord(admins, a => a.attendeeId);
  const attendeesById = { ...campersById, ...staffById, ...adminsById };

  const buddiesInOtherFreeplays: { [attendeeId: number]: Set<number>; } = {};
  for (const freeplay of otherFreeplaysInSession) {
    for (const [counselorIdStr, camperIds] of Object.entries(freeplay.buddies)) {
      const counselorId = Number(counselorIdStr);
      if (!(counselorId in buddiesInOtherFreeplays)) {
        buddiesInOtherFreeplays[counselorId] = new Set();
      }
      camperIds.forEach(camperId => {
        buddiesInOtherFreeplays[counselorId].add(camperId);
        if (!(camperId in buddiesInOtherFreeplays)) {
          buddiesInOtherFreeplays[camperId] = new Set();
        }
        buddiesInOtherFreeplays[camperId].add(counselorId);
      });
    }
  }

  const camperIds = campers.map(camper => camper.attendeeId);
  const counselorIds = [...staff, ...admins].map(counselor => counselor.attendeeId);
  const buddyCandidatesById: { [attendeeId: number]: Set<number>; } = {};
  attendees.forEach(attendee => buddyCandidatesById[attendee.attendeeId] = new Set((attendee.role === "CAMPER" ? counselorIds : camperIds).filter(potentialCandidateId => {
    const isPotentialCandidateOnNonoList = attendee.snapshot.nonoList.includes(potentialCandidateId);
    const isPotentialCandidateBuddyInOtherFreeplay = buddiesInOtherFreeplays[attendee.attendeeId].has(potentialCandidateId);
    const areInSameBunk = areAttendeesInSameBunk(attendee, attendeesById[potentialCandidateId]);
    return !isPotentialCandidateOnNonoList && !isPotentialCandidateBuddyInOtherFreeplay && !areInSameBunk && isFemaleCounselorAssignedToFemaleCamper(attendee, attendeesById[potentialCandidateId]);
  })));

  const unassignedCamperIds: number[] = camperIds;
  let unassignedStaffIds: number[] = staff.map(staff => staff.attendeeId);
  let unassignedAdminIds: number[] = admins.map(admin => admin.attendeeId);

  const postAssignments: Freeplay["posts"] = {};
  const numCounselorsAssignedToPosts = Math.max(posts.length, counselorIds.length - camperIds.length);
  const { trueGroup: postsRequiringAdminSupervision, falseGroup: postsNotRequiringAdminSupervision } = partition(posts, post => post.requiresAdminSupervision);
  if (postsRequiringAdminSupervision.length > unassignedAdminIds.length) {
    throw Error(`There are ${postsRequiringAdminSupervision.length} posts that require admin supervision, but there are only ${unassignedAdminIds.length} admins in the session.`);
  }
  for (const post of postsRequiringAdminSupervision) {
    const adminIndex = Math.floor(Math.random() * unassignedAdminIds.length);
    const adminId = unassignedAdminIds[adminIndex];
    postAssignments[post.id] = [adminId];
    unassignedAdminIds = unassignedAdminIds.filter((_, i) => i !== adminIndex);
  }
  for (const post of postsNotRequiringAdminSupervision) {
    if (unassignedAdminIds.length !== 0) {
      const adminIndex = Math.floor(Math.random() * unassignedAdminIds.length);
      const adminId = unassignedAdminIds[adminIndex];
      postAssignments[post.id] = [adminId];
      unassignedAdminIds = unassignedAdminIds.filter((_, i) => i !== adminIndex);
      continue;
    }
    const staffIndex = Math.floor(Math.random() * unassignedStaffIds.length);
    const staffId = unassignedStaffIds[staffIndex];
    postAssignments[post.id] = [staffId];
    unassignedStaffIds = unassignedStaffIds.filter((_, i) => i !== staffIndex);
  }
  for (let i = 0; i < numCounselorsAssignedToPosts - posts.length; i++) {
    if (unassignedAdminIds.length !== 0) {
      const postIndex = Math.floor(Math.random() * posts.length);
      const postId = posts[postIndex].id;
      postAssignments[postId].push(unassignedAdminIds[0]);
      unassignedAdminIds = unassignedAdminIds.slice(1);
      continue;
    }
    const postindex = Math.floor(Math.random() * postsNotRequiringAdminSupervision.length);
    const postId = postsNotRequiringAdminSupervision[postindex].id;
    postAssignments[postId].push(unassignedStaffIds[0]);
    unassignedStaffIds = unassignedStaffIds.slice(1);
  }

  const campersByBunk: { [bunkId: UUIDV4]: number[] } = groupBy(camperIds, camperId => campersById[camperId].bunkId);
  let ungroupedBunkIds = objectKeys(campersByBunk);
  const numBunks = ungroupedBunkIds.length;
  const numExtraCampers = unassignedCamperIds.length - unassignedAdminIds.length - unassignedStaffIds.length;
  const numExtraCampersToGroupPerBunk = Math.floor(numExtraCampers / numBunks);
  const numBunksWithAdditionalCamperToGroup = numExtraCampers % numBunks;
  const camperGroups: (number | number[])[] = [];
  for (let i = 0; i < numBunks; i++) {
    const bunkIndex = Math.floor(Math.random() * ungroupedBunkIds.length);
    const bunkId = ungroupedBunkIds[bunkIndex];
    ungroupedBunkIds = ungroupedBunkIds.filter((_, i) => i !== bunkIndex);
    if (i >= numExtraCampers) {
      campersByBunk[bunkId].forEach(camperId => camperGroups.push(camperId));
      continue;
    }
    const numCampersInGroup = numExtraCampersToGroupPerBunk + (i < numBunksWithAdditionalCamperToGroup ? 1 : 0);
    const bunkGroup: number[] = [];
    for (let j = 0; j < numCampersInGroup; j++) {
      const camperIndex = Math.floor(Math.random() * campersByBunk[bunkId].length);
      const camperId = campersByBunk[bunkId][camperIndex];
      campersByBunk[bunkId] = campersByBunk[bunkId].filter((_, i) => i !== camperIndex);
      bunkGroup.push(camperId);
    }
    camperGroups.push(bunkGroup);
    campersByBunk[bunkId].forEach(camperId => camperGroups.push(camperId));
  }

  const buddyAssignments: Freeplay["buddies"] = {};
  let camperGroupsWithBuddyCandidates = camperGroups.map(camperGroup => ({ camperGroup, buddyCandidates: typeof camperGroup === "number" ? buddyCandidatesById[camperGroup] : camperGroup.reduce((prev, camperId) => prev.union(buddyCandidatesById[camperId]), new Set<number>()) }))
  const numCounselorsToAssign = unassignedAdminIds.length + unassignedStaffIds.length;
  const unassignedCounselorIds: number[] = [];
  for (let i = 0; i < numCounselorsToAssign; i++) {
    const counselorId = unassignedAdminIds.shift() ?? unassignedStaffIds.shift()!;
    const validCamperGroups = camperGroupsWithBuddyCandidates.filter(({ buddyCandidates }) => buddyCandidates.has(counselorId));
    if (validCamperGroups.length === 0) {
      unassignedCounselorIds.push(counselorId);
      continue;
    }
    const camperGroupIndex = Math.floor(Math.random() * validCamperGroups.length);
    const assignedCamperGroup = validCamperGroups[camperGroupIndex];
    camperGroupsWithBuddyCandidates = camperGroupsWithBuddyCandidates.filter((_, i) => i !== camperGroupIndex);
    buddyAssignments[counselorId] = typeof assignedCamperGroup.camperGroup === "number" ? [assignedCamperGroup.camperGroup] : assignedCamperGroup.camperGroup;
  }

  // just assign unassigned counselors to random camper groups, this should be a rare case, so we can fix later with a more complex algorithm
  for (let i = 0; i < unassignedCounselorIds.length; i++) {
    const camperGroup = camperGroupsWithBuddyCandidates[i].camperGroup;
    buddyAssignments[unassignedCounselorIds[i]] = typeof camperGroup === "number" ? [camperGroup] : camperGroup;
  }

  return {
    sessionId,
    date,
    buddies: buddyAssignments,
    posts: postAssignments
  }
}

function isFemaleCounselorAssignedToFemaleCamper(buddy1: Attendee, buddy2: Attendee) {
  if ((buddy1.role === "CAMPER" && buddy2.role === "CAMPER") || (buddy1.role !== "CAMPER" && buddy2.role !== "CAMPER")) {
    return false;
  } else if (buddy1.role === "CAMPER") {
    return buddy1.snapshot.gender === "Female" ? buddy2.snapshot.gender === "Female" : false;
  }
  return buddy2.snapshot.gender === "Female" ? buddy1.snapshot.gender === "Female" : false;
}

function areAttendeesInSameBunk(attendee1: Attendee, attendee2: Attendee) {
  if (attendee1.role === "ADMIN" || attendee2.role === "ADMIN") {
    return false;
  }
  return attendee1.bunkId === attendee2.bunkId;
}