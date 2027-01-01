import { toRecord } from "@/utils/data/toRecord";
import { StaffAttendee, AdminAttendee, CamperAttendee, Freeplay, Post, Attendee } from "../../../types/sessions/sessionTypes";
import { groupBy } from "@/utils/data/groupBy";
import partition from "@/utils/data/partition";
import shuffle from "@/utils/data/shuffle";
import { useMutation } from "@tanstack/react-query";
import { attendeeListQueryOptions } from "@/hooks/attendees/useAttendeeList";
import freeplayListQueryOptions from "@/features/scheduling/freeplays/hooks/freeplayListQueryOptions";
import { postListQueryOptions } from "@/hooks/posts/usePostList";
import { getAttendeeName } from "@/features/scheduling/generation/schedulingUtils";
import { ScheduleIssue, toScheduleValidationResult } from "@/features/scheduling/validation/scheduleIssues";
import { UUIDV4 } from "@/types/utils/idTypes";

interface UseGenerateFreeplayScheduleRequest {
  sessionId: string;
  freeplayId: UUIDV4;
}

export default function useGenerateFreeplaySchedule() {
  return useMutation({
    mutationFn: async (req: UseGenerateFreeplayScheduleRequest, { client }) => {
      const { sessionId, freeplayId } = req;

      const attendees = (await client.ensureInfiniteQueryData(attendeeListQueryOptions(sessionId))).pages.flatMap(page => page.docs);
      const posts = (await client.ensureInfiniteQueryData(postListQueryOptions())).pages.flatMap(page => page.docs);
      const freeplays = (await client.ensureInfiniteQueryData(freeplayListQueryOptions(sessionId))).pages.flatMap(page => page.docs);
      const freeplay = freeplays.find(f => f.freeplayId === freeplayId);
      if (!freeplay) { throw new Error("Freeplay does not exist."); }
      const otherFreeplaysInSession = freeplays.filter(f => f.freeplayId !== freeplayId);

      return generateFreeplaySchedule({ freeplay, attendees, posts, otherFreeplaysInSession });
    }
  })
}

interface GenerateFreeplayScheduleRequest {
  freeplay: Freeplay;
  attendees: Attendee[];
  posts: Post[];
  otherFreeplaysInSession: Freeplay[];
}

interface GenerateFreeplayScheduleResult {
  /** Posts nobody could cover have an empty list, and campers without a buddy aren't in any buddy list. */
  freeplay: Freeplay;
  /** The posts nobody could cover and the campers without a buddy. Empty if the freeplay is complete. */
  issues: ScheduleIssue[];
}

const MAX_ATTEMPTS = 10;

/** What one counselor does during freeplay. Campers who share a counselor are always from the same bunk. */
type FreeplayJob = { postId: string } | { camperIds: number[] };

/**
 * Generates the freeplay for one day. If there aren't enough eligible counselors for everything, it returns the best
 * freeplay it can find instead of failing. Campers come before posts: a post can be closed for the day, but a camper
 * can't go without a buddy, so a post is left empty if that gives a camper a buddy. Safety rules are never relaxed.
 */
export function generateFreeplaySchedule(req: GenerateFreeplayScheduleRequest): GenerateFreeplayScheduleResult {
  const countCampersWithoutBuddy = (result: GenerateFreeplayScheduleResult) => result.issues.filter(issue => issue.code === "FREEPLAY_CAMPER_MISSING_BUDDY").length;

  let best = attemptFreeplaySchedule(req);
  // Attempts are random, so another one may close gaps that this one couldn't
  for (let i = 1; i < MAX_ATTEMPTS && best.issues.length > 0; i++) {
    const attempt = attemptFreeplaySchedule(req);
    const campersGained = countCampersWithoutBuddy(best) - countCampersWithoutBuddy(attempt);
    if (campersGained > 0 || (campersGained === 0 && attempt.issues.length < best.issues.length)) best = attempt;
  }
  return best;
}

function attemptFreeplaySchedule(req: GenerateFreeplayScheduleRequest): GenerateFreeplayScheduleResult {
  const { freeplay, attendees, posts, otherFreeplaysInSession } = req;
  const { sessionId, freeplayId, date } = freeplay;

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
    // The no-no list applies both ways: neither buddy may have the other on theirs
    const isPotentialCandidateOnNonoList = attendee.snapshot.nonoList.includes(potentialCandidateId) || attendeesById[potentialCandidateId].snapshot.nonoList.includes(attendee.attendeeId);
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
  posts.forEach(post => postAssignments[post.id] = []);
  for (const post of postsRequiringAdminSupervision) {
    if (unassignedAdminIds.length === 0) break;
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
    if (unassignedStaffIds.length === 0) break;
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
  const campersByBunk: { [bunkNum: number]: number[] } = groupBy(camperIds, camperId => campersById[camperId].bunkId);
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

  // Match camper groups to free counselors so that every group gets a counselor all of its campers can have.
  // Augmenting paths (Kuhn's algorithm) find a full matching whenever one exists, unlike a greedy pass.
  const freeCounselorIds = new Set([...unassignedAdminIds, ...unassignedStaffIds]);
  const camperGroupsWithBuddyCandidates = shuffle(camperGroups.map(camperGroup => {
    const groupCamperIds = typeof camperGroup === "number" ? [camperGroup] : camperGroup;
    const buddyCandidates = groupCamperIds.slice(1).reduce((prev, camperId) => prev.intersection(buddyCandidatesById[camperId]), buddyCandidatesById[groupCamperIds[0]]);
    return { camperIds: groupCamperIds, buddyCandidates: shuffle([...buddyCandidates.intersection(freeCounselorIds)]) };
  }));
  const groupIndexByCounselorId = new Map<number, number>();
  const tryAssign = (groupIndex: number, visitedCounselorIds: Set<number>): boolean => {
    for (const counselorId of camperGroupsWithBuddyCandidates[groupIndex].buddyCandidates) {
      if (visitedCounselorIds.has(counselorId)) continue;
      visitedCounselorIds.add(counselorId);
      const currentGroupIndex = groupIndexByCounselorId.get(counselorId);
      if (currentGroupIndex === undefined || tryAssign(currentGroupIndex, visitedCounselorIds)) {
        groupIndexByCounselorId.set(counselorId, groupIndex);
        return true;
      }
    }
    return false;
  };
  camperGroupsWithBuddyCandidates.forEach((_, groupIndex) => tryAssign(groupIndex, new Set()));

  let jobsByCounselorId = new Map<number, FreeplayJob>();
  posts.forEach(post => postAssignments[post.id].forEach(counselorId => jobsByCounselorId.set(counselorId, { postId: post.id })));
  groupIndexByCounselorId.forEach((groupIndex, counselorId) => jobsByCounselorId.set(counselorId, { camperIds: camperGroupsWithBuddyCandidates[groupIndex].camperIds }));

  // The steps above choose counselors for posts and group campers without looking at who can be whose buddy, so a gap
  // may still be fillable by moving people around. Fill what's left, only closing posts when nothing else works.
  const postsById = toRecord(posts, post => post.id);
  const isEligible = (counselorId: number, job: FreeplayJob) => "postId" in job
    ? !postsById[job.postId].requiresAdminSupervision || counselorId in adminsById
    : job.camperIds.every(camperId => buddyCandidatesById[camperId].has(counselorId));
  const isPostCovered = (postId: string, jobs: Map<number, FreeplayJob>) => [...jobs.values()].some(job => "postId" in job && job.postId === postId);
  const hasBuddy = (camperId: number, jobs: Map<number, FreeplayJob>) => [...jobs.values()].some(job => "camperIds" in job && job.camperIds.includes(camperId));

  /** Returns the jobs with the new job added, moving other counselors if needed, or null if that would open another gap. */
  const addJob = (job: FreeplayJob, jobs: Map<number, FreeplayJob>, allowed: { sharing: boolean, closingPosts: boolean }, visitedCounselorIds = new Set<number>()): Map<number, FreeplayJob> | null => {
    const eligibleCounselorIds = shuffle(counselorIds.filter(counselorId => isEligible(counselorId, job)));
    const freeCounselorId = eligibleCounselorIds.find(counselorId => !jobs.has(counselorId));
    if (freeCounselorId !== undefined) return new Map(jobs).set(freeCounselorId, job);

    if (allowed.sharing && "camperIds" in job) {
      const bunk = campersById[job.camperIds[0]].bunkId;
      const [smallestGroup] = eligibleCounselorIds.flatMap(counselorId => {
        const currentJob = jobs.get(counselorId)!;
        return "camperIds" in currentJob && campersById[currentJob.camperIds[0]].bunkId === bunk ? [{ counselorId, camperIds: currentJob.camperIds }] : [];
      }).sort((a, b) => a.camperIds.length - b.camperIds.length);
      if (smallestGroup) return new Map(jobs).set(smallestGroup.counselorId, { camperIds: [...smallestGroup.camperIds, ...job.camperIds] });
    }

    // Groups come last: if only some of a group can be moved, the counselors tried for them aren't tried again
    const getGroupSize = (counselorId: number) => {
      const currentJob = jobs.get(counselorId)!;
      return "camperIds" in currentJob ? currentJob.camperIds.length : 0;
    };
    for (const counselorId of eligibleCounselorIds.sort((a, b) => getGroupSize(a) - getGroupSize(b))) {
      if (visitedCounselorIds.has(counselorId)) continue;
      visitedCounselorIds.add(counselorId);
      const displacedJob = jobs.get(counselorId)!;
      let newJobs: Map<number, FreeplayJob> | null = new Map(jobs).set(counselorId, job);
      if ("camperIds" in displacedJob) {
        for (const camperId of displacedJob.camperIds) {
          newJobs = newJobs && addJob({ camperIds: [camperId] }, newJobs, allowed, visitedCounselorIds);
        }
      } else if (!allowed.closingPosts && !isPostCovered(displacedJob.postId, newJobs)) {
        newJobs = addJob(displacedJob, newJobs, allowed, visitedCounselorIds);
      }
      if (newJobs) return newJobs;
    }
    return null;
  };

  // Each change can make another one possible, so repeat until nothing changes. This ends because every change gives a
  // camper a buddy or covers a post without taking a buddy away.
  let previousJobs: Map<number, FreeplayJob>;
  do {
    previousJobs = jobsByCounselorId;
    for (const camperId of camperIds.filter(id => !hasBuddy(id, previousJobs))) {
      const job = { camperIds: [camperId] };
      jobsByCounselorId = addJob(job, jobsByCounselorId, { sharing: false, closingPosts: false })
        ?? addJob(job, jobsByCounselorId, { sharing: true, closingPosts: false })
        ?? addJob(job, jobsByCounselorId, { sharing: true, closingPosts: true })
        ?? jobsByCounselorId;
    }
    for (const post of posts) {
      if (isPostCovered(post.id, jobsByCounselorId)) continue;
      jobsByCounselorId = addJob({ postId: post.id }, jobsByCounselorId, { sharing: true, closingPosts: false }) ?? jobsByCounselorId;
    }
  } while (jobsByCounselorId !== previousJobs);

  const newFreeplay: Freeplay = {
    sessionId,
    freeplayId,
    date,
    buddies: {},
    posts: Object.fromEntries(posts.map(post => [post.id, []]))
  };
  jobsByCounselorId.forEach((job, counselorId) => {
    if ("postId" in job) {
      newFreeplay.posts[job.postId].push(counselorId);
    } else {
      newFreeplay.buddies[counselorId] = job.camperIds;
    }
  });

  return { freeplay: newFreeplay, issues: getFreeplayGaps(newFreeplay, posts, campers, buddyCandidatesById) };
}

function getFreeplayGaps(freeplay: Freeplay, posts: Post[], campers: CamperAttendee[], buddyCandidatesById: Record<number, Set<number>>): ScheduleIssue[] {
  const dateLabel = freeplay.date.format("YYYY-MM-DD");
  const campersById = toRecord(campers, camper => camper.attendeeId);
  const camperIdsWithBuddy = new Set(Object.values(freeplay.buddies).flat());

  const postIssues = posts.filter(post => freeplay.posts[post.id].length === 0).map((post): ScheduleIssue => ({
    code: "FREEPLAY_POST_UNFILLED",
    severity: "error",
    message: `Nobody is covering the ${post.name} post on ${dateLabel}. There is no ${post.requiresAdminSupervision ? "admin" : "counselor"} left for it.`,
    date: dateLabel,
    postId: post.id,
  }));
  const camperIssues = campers.filter(camper => !camperIdsWithBuddy.has(camper.attendeeId)).map((camper): ScheduleIssue => ({
    code: "FREEPLAY_CAMPER_MISSING_BUDDY",
    severity: "error",
    message: `${getAttendeeName(campersById, camper.attendeeId)} has no freeplay buddy on ${dateLabel}. ${buddyCandidatesById[camper.attendeeId].size === 0
      ? "No counselor in the session is allowed to be their buddy."
      : "Every counselor who is allowed to be their buddy is already with other campers."}`,
    date: dateLabel,
    attendeeId: camper.attendeeId,
    bunkId: camper.bunkId,
  }));
  return toScheduleValidationResult([...postIssues, ...camperIssues]).issues;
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
  return attendee1.bunkId === attendee2.bunkId;
}