import { toRecord } from "@/utils/data/toRecord";
import { StaffAttendee, AdminAttendee, CamperAttendee, Freeplay, Post, Attendee } from "../../../types/sessions/sessionTypes";
import { groupBy } from "@/utils/data/groupBy";
import partition from "@/utils/data/partition";
import shuffle from "@/utils/data/shuffle";
import { Moment } from "moment";
import { useMutation } from "@tanstack/react-query";
import { attendeeListQueryOptions } from "@/hooks/attendees/useAttendeeList";
import { getUseFreeplayListOptions } from "@/hooks/freeplays/useFreeplayList";
import { postListQueryOptions } from "@/hooks/posts/usePostList";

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
    const isPotentialCandidateBuddyInOtherFreeplay = buddiesInOtherFreeplays[attendee.attendeeId]?.has(potentialCandidateId) ?? false;
    const areInSameBunk = areAttendeesInSameBunk(attendee, attendeesById[potentialCandidateId]);
    return !isPotentialCandidateOnNonoList && !isPotentialCandidateBuddyInOtherFreeplay && !areInSameBunk && isAllowedBuddyGenderPairing(attendee, attendeesById[potentialCandidateId]);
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
    if (unassignedStaffIds.length === 0) {
      throw Error(`There are not enough counselors in the session to cover all ${posts.length} posts.`);
    }
    const staffIndex = Math.floor(Math.random() * unassignedStaffIds.length);
    const staffId = unassignedStaffIds[staffIndex];
    postAssignments[post.id] = [staffId];
    unassignedStaffIds = unassignedStaffIds.filter((_, i) => i !== staffIndex);
  }
  for (let i = 0; i < numCounselorsAssignedToPosts - posts.length; i++) {
    if (posts.length === 0) break;
    if (unassignedAdminIds.length !== 0) {
      const postIndex = Math.floor(Math.random() * posts.length);
      const postId = posts[postIndex].id;
      postAssignments[postId].push(unassignedAdminIds[0]);
      unassignedAdminIds = unassignedAdminIds.slice(1);
      continue;
    }
    if (postsNotRequiringAdminSupervision.length === 0 || unassignedStaffIds.length === 0) break;
    const postindex = Math.floor(Math.random() * postsNotRequiringAdminSupervision.length);
    const postId = postsNotRequiringAdminSupervision[postindex].id;
    postAssignments[postId].push(unassignedStaffIds[0]);
    unassignedStaffIds = unassignedStaffIds.slice(1);
  }

  // Each counselor buddies one camper group. When there are more campers than counselors, some campers in the same bunk
  // are grouped together: a group of k campers covers k campers with one counselor, so it removes k - 1 groups.
  const campersByBunk: { [bunkNum: number]: number[] } = groupBy(camperIds, camperId => campersById[camperId].bunk);
  const bunkNumsInRandomOrder = shuffle(Object.keys(campersByBunk).map(bunkNum => Number(bunkNum)));
  let groupsToRemove = Math.max(0, unassignedCamperIds.length - unassignedAdminIds.length - unassignedStaffIds.length);
  // First spread the grouping evenly across bunks, then grow groups in bunks that still have ungrouped campers
  // so that uneven bunk sizes can't leave more camper groups than counselors.
  const groupSizeByBunk: { [bunkNum: number]: number } = {};
  bunkNumsInRandomOrder.forEach((bunkNum, i) => {
    const bunksLeft = bunkNumsInRandomOrder.length - i;
    const groupSize = Math.min(Math.ceil(groupsToRemove / bunksLeft) + 1, campersByBunk[bunkNum].length);
    groupSizeByBunk[bunkNum] = groupSize;
    groupsToRemove -= groupSize - 1;
  });
  bunkNumsInRandomOrder.forEach(bunkNum => {
    const extra = Math.min(groupsToRemove, campersByBunk[bunkNum].length - groupSizeByBunk[bunkNum]);
    groupSizeByBunk[bunkNum] += extra;
    groupsToRemove -= extra;
  });
  if (groupsToRemove > 0) {
    throw Error(`There are not enough counselors left after posts to give all ${camperIds.length} campers a freeplay buddy.`);
  }
  const camperGroups: (number | number[])[] = [];
  bunkNumsInRandomOrder.forEach(bunkNum => {
    const bunkCamperIds = shuffle(campersByBunk[bunkNum]);
    const groupSize = groupSizeByBunk[bunkNum];
    if (groupSize >= 2) {
      camperGroups.push(bunkCamperIds.slice(0, groupSize));
      bunkCamperIds.slice(groupSize).forEach(camperId => camperGroups.push(camperId));
    } else {
      bunkCamperIds.forEach(camperId => camperGroups.push(camperId));
    }
  });

  const buddyAssignments: Freeplay["buddies"] = {};
  let camperGroupsWithBuddyCandidates = camperGroups.map(camperGroup => ({ camperGroup, buddyCandidates: typeof camperGroup === "number" ? buddyCandidatesById[camperGroup] : camperGroup.slice(1).reduce((prev, camperId) => prev.intersection(buddyCandidatesById[camperId]), buddyCandidatesById[camperGroup[0]]) }))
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
    camperGroupsWithBuddyCandidates = camperGroupsWithBuddyCandidates.filter(group => group !== assignedCamperGroup);
    buddyAssignments[counselorId] = typeof assignedCamperGroup.camperGroup === "number" ? [assignedCamperGroup.camperGroup] : assignedCamperGroup.camperGroup;
  }

  // just assign unassigned counselors to the remaining camper groups, this should be a rare case, so we can fix later with a more complex algorithm
  for (let i = 0; i < Math.min(unassignedCounselorIds.length, camperGroupsWithBuddyCandidates.length); i++) {
    const camperGroup = camperGroupsWithBuddyCandidates[i].camperGroup;
    buddyAssignments[unassignedCounselorIds[i]] = typeof camperGroup === "number" ? [camperGroup] : camperGroup;
  }
  if (camperGroupsWithBuddyCandidates.length > unassignedCounselorIds.length) {
    throw Error(`${camperGroupsWithBuddyCandidates.length - unassignedCounselorIds.length} camper groups could not be given a freeplay buddy.`);
  }

  return {
    sessionId,
    date,
    buddies: buddyAssignments,
    posts: postAssignments
  }
}

// A camper and a counselor can be buddies, except that female campers must have a female counselor
function isAllowedBuddyGenderPairing(buddy1: Attendee, buddy2: Attendee) {
  if ((buddy1.role === "CAMPER" && buddy2.role === "CAMPER") || (buddy1.role !== "CAMPER" && buddy2.role !== "CAMPER")) {
    return false;
  } else if (buddy1.role === "CAMPER") {
    return buddy1.snapshot.gender === "Female" ? buddy2.snapshot.gender === "Female" : true;
  }
  return buddy2.snapshot.gender === "Female" ? buddy1.snapshot.gender === "Female" : true;
}

function areAttendeesInSameBunk(attendee1: Attendee, attendee2: Attendee) {
  if (attendee1.role === "ADMIN" || attendee2.role === "ADMIN") {
    return false;
  }
  return attendee1.bunk === attendee2.bunk;
}