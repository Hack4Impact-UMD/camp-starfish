import { CallableRequest, HttpsError, onCall } from "firebase-functions/https";
import { adminDb } from "../../../config/firebaseAdminConfig";
import { batchGetPersonDocs } from "../../../data/firestore/people";
import { toRecord } from "@/utils/data/toRecord";
import { ActivityPreferencesDoc, AdminAttendeeDoc, CamperAttendeeDoc, DaysOffScheduleDoc, StaffAttendeeDoc } from "@/data/firestore/types/documents";
import { FieldValue, Timestamp, Transaction, UpdateData } from "firebase-admin/firestore";
import { ActivityPreferences, BundleSectionSchedule, BunkJamboreeSectionSchedule, IndividualActivityPreferences, SectionSchedule } from "@/types/scheduling/schedulingTypes";
import { uniqueArray } from "@/utils/data/unique";
import { Person } from "@/types/people/personTypes";
import { batchGetAttendeeDocs, createAttendeeDoc, deleteAttendeeDoc, getAttendeeDocIfExists, updateAttendeeDoc } from "../../../data/firestore/attendees";
import { CreateAdminAttendeeRequest, CreateAttendeeRequest, CreateAttendeesRequestSchema, CreateCamperAttendeeRequest, CreateStaffAttendeeRequest, RemoveAttendeeRequestSchema, UpdateAttendeeRequest, UpdateAttendeeRequestSchema, UpdateCamperAttendeeRequest, UpdateStaffAttendeeRequest } from "@/hooks/attendees/types"
import { batchGetActivityPreferencesDocsIfExist, updateActivityPreferencesDoc } from "../../../data/firestore/activityPreferences";
import { batchGetSectionScheduleDocsIfExist } from "../../../data/firestore/sectionSchedules";
import { getSessionDoc, getSessionDocIfExists, listSessionDocs, updateSessionDoc } from "../../../data/firestore/sessions";
import { getDaysOffScheduleDocIfExists, updateDaysOffScheduleDoc } from "../../../data/firestore/daysOffSchedules";
import { objectEntries, objectKeys, objectValues } from "@/utils/types/typeUtils";
import { Attendee, Session } from "@/types/sessions/sessionTypes";
import { hasAttendee } from "@/types/sessions/sessionUtils";
import { batchGetBunkDocs, listBunkDocs, setBunkDoc } from "../../../data/firestore/bunks";
import { listSectionDocs } from "../../../data/firestore/sections";
import { BunkDoc } from "@/data/firestore/types/documents";
import { UUIDV4 } from "@/types/utils/idTypes";

function requireAdmin(req: CallableRequest<unknown>) {
  if (!req.auth || !req.auth.token.role) {
    throw new HttpsError("unauthenticated", "You are not signed in.");
  } else if (req.auth.token.role !== "ADMIN") {
    throw new HttpsError("permission-denied", "You do not have permission to perform this action.");
  }
}

interface SectionData {
  activityPreferences: ActivityPreferences;
  sectionSchedule: SectionSchedule;
}

/** Reads the preferences and working schedule of every section that has both (COMMON sections have neither). */
async function getSectionData(sessionId: string, transaction: Transaction): Promise<SectionData[]> {
  const sectionIds = (await listSectionDocs(sessionId, {}, transaction)).docs.map(section => section.id);
  const [activityPreferences, sectionSchedules] = await Promise.all([
    batchGetActivityPreferencesDocsIfExist(sessionId, sectionIds, transaction),
    batchGetSectionScheduleDocsIfExist(sessionId, sectionIds, transaction),
  ]);
  return sectionIds.flatMap((_sectionId, i) => {
    const activityPrefs = activityPreferences[i];
    const sectionSchedule = sectionSchedules[i];
    return activityPrefs && sectionSchedule ? [{ activityPreferences: activityPrefs, sectionSchedule }] : [];
  });
}

export const createAttendees = onCall(async (req) => {
  requireAdmin(req);

  const requestValidationResult = CreateAttendeesRequestSchema.safeParse(req.data);
  if (!requestValidationResult.success) {
    throw new HttpsError("invalid-argument", "Invalid Request");
  }

  const { sessionId, attendees } = requestValidationResult.data;
  await adminDb.runTransaction(async (transaction) => {
    const [session, people, sectionData] = await Promise.all([
      getSessionDoc(sessionId, transaction),
      batchGetPersonDocs(attendees.map(attendee => attendee.attendeeId), transaction),
      getSectionData(sessionId, transaction),
    ]);

    const peopleById = toRecord(people, person => person.id);
    const seenAttendeeIds = new Set<number>();
    const acceptedAttendees = attendees.filter(attendee => attendee.attendeeId in peopleById && peopleById[attendee.attendeeId].role === attendee.role && !hasAttendee(session, attendee.attendeeId) && !seenAttendeeIds.has(attendee.attendeeId) && !!seenAttendeeIds.add(attendee.attendeeId));
    if (acceptedAttendees.length === 0) return;

    // Read the bunks being added to before any write (transactions need all reads first)
    const bunkAttendees = acceptedAttendees.filter(att => att.role === "CAMPER" || att.role === "STAFF");
    const bunkIds = uniqueArray(bunkAttendees.map(att => att.bunkId));
    const existingBunks = await batchGetBunkDocs(sessionId, bunkIds, transaction);
    const newLeadIdsByBunk = getNewLeadIdsByBunk(bunkAttendees);
    const replacedLeads = await getReplacedLeads(sessionId, bunkIds.filter(bunkNum => bunkNum in newLeadIdsByBunk).flatMap(bunkNum => existingBunks[bunkIds.indexOf(bunkNum)]?.counselorIds ?? []), transaction);

    await Promise.all([
      ...demoteLeads(replacedLeads, sessionId, transaction),
      ...addAttendeesToBunks(bunkAttendees, bunkIds, existingBunks, newLeadIdsByBunk, sessionId, transaction),
      ...createAttendeeDocs(acceptedAttendees, peopleById, newLeadIdsByBunk, sessionId, transaction),
      ...addAttendeesToActivityPreferences(sectionData, acceptedAttendees.filter(att => att.role === "CAMPER" || att.role === "STAFF"), sessionId, transaction),
      updateSessionDocWithAttendeeIds(acceptedAttendees, sessionId, transaction),
      addCounselorsToDaysOffSchedule(acceptedAttendees.filter(att => att.role === "ADMIN" || att.role === "STAFF"), sessionId, transaction)
    ])
  });
});

/** A bunk has one lead counselor. If several are requested for the same bunk, the first one is used. */
function getNewLeadIdsByBunk(attendeeRequests: (CreateCamperAttendeeRequest | CreateStaffAttendeeRequest)[]): Record<UUIDV4, number> {
  const leadIdsByBunk: Record<UUIDV4, number> = {};
  attendeeRequests.forEach(att => {
    if (att.role === "STAFF" && att.isLeadBunkCounselor && !(att.bunkId in leadIdsByBunk)) leadIdsByBunk[att.bunkId] = att.attendeeId;
  });
  return leadIdsByBunk;
}

/** Finds which of the given counselors are marked as lead, so they can be demoted when their bunk gets a new one. */
async function getReplacedLeads(sessionId: string, counselorIds: number[], transaction: Transaction): Promise<Attendee[]> {
  const counselors = await batchGetAttendeeDocs(sessionId, counselorIds, transaction);
  return counselors.filter(counselor => counselor.role === "STAFF" && counselor.isLeadBunkCounselor);
}

function demoteLeads(leads: Attendee[], sessionId: string, transaction: Transaction) {
  return leads.map(lead => updateAttendeeDoc(lead.attendeeId, sessionId, { isLeadBunkCounselor: false }, transaction));
}

function createAttendeeDocs(attendeeRequests: CreateAttendeeRequest[], peopleById: Record<number, Person>, newLeadIdsByBunk: Record<UUIDV4, number>, sessionId: string, transaction: Transaction) {
  return attendeeRequests.map(attendeeRequest => {
    const person = peopleById[attendeeRequest.attendeeId];
    if (person.role === "CAMPER" && attendeeRequest.role === "CAMPER") {
      return createAttendeeDoc(person.id, sessionId, {
        ageGroup: attendeeRequest.ageGroup,
        bunkId: attendeeRequest.bunkId,
        isOptedOutFromSwim: false,
        level: 1,
        role: "CAMPER",
        snapshot: {
          // @ts-expect-error - Timestamp class in Firestore client & admin SDKs are slightly different, doesn't affect functionality
          dateOfBirth: Timestamp.fromDate(person.dateOfBirth.toDate()),
          gender: person.gender,
          name: person.name,
          nonoList: person.nonoListIds
        }
      } satisfies CamperAttendeeDoc, transaction);
    } else if (person.role === "STAFF" && attendeeRequest.role === "STAFF") {
      return createAttendeeDoc(person.id, sessionId, {
        bunkId: attendeeRequest.bunkId,
        isLeadBunkCounselor: newLeadIdsByBunk[attendeeRequest.bunkId] === person.id,
        role: "STAFF",
        snapshot: {
          // @ts-expect-error - Timestamp class in Firestore client & admin SDKs are slightly different, doesn't affect functionality
          dateOfBirth: Timestamp.fromDate(person.dateOfBirth.toDate()),
          gender: person.gender,
          name: person.name,
          nonoList: person.nonoListIds,
          yesyesList: person.yesyesListIds
        }
      } satisfies StaffAttendeeDoc, transaction);
    } else if (person.role === "ADMIN" && attendeeRequest.role === "ADMIN") {
      return createAttendeeDoc(person.id, sessionId, {
        role: "ADMIN",
        snapshot: {
          // @ts-expect-error - Timestamp class in Firestore client & admin SDKs are slightly different, doesn't affect functionality
          dateOfBirth: Timestamp.fromDate(person.dateOfBirth.toDate()),
          gender: person.gender,
          name: person.name,
          nonoList: person.nonoListIds,
          yesyesList: person.yesyesListIds
        }
      } satisfies AdminAttendeeDoc, transaction);
    }
    return;
  });
}

function addAttendeesToBunks(attendeeRequests: (CreateCamperAttendeeRequest | CreateStaffAttendeeRequest)[], bunkIds: UUIDV4[], existingBunks: (BunkDoc | undefined)[], newLeadIdsByBunk: Record<UUIDV4, number>, sessionId: string, transaction: Transaction) {
  return bunkIds.map((bunkId, i) => {
    const existingBunk = existingBunks[i];
    const bunkAttendees = attendeeRequests.filter(att => att.bunkId === bunkId);
    const newCounselors = bunkAttendees.filter(att => att.role === "STAFF");
    return setBunkDoc(sessionId, bunkId, {
      // 0 means the bunk has no lead counselor yet
      leadCounselorId: newLeadIdsByBunk[bunkId] ?? existingBunk?.leadCounselorId ?? 0,
      counselorIds: uniqueArray([...(existingBunk?.counselorIds ?? []), ...newCounselors.map(att => att.attendeeId)]),
      camperIds: uniqueArray([...(existingBunk?.camperIds ?? []), ...bunkAttendees.filter(att => att.role === "CAMPER").map(att => att.attendeeId)]),
      bunkNum: existingBunk?.bunkNum ?? Math.max(...existingBunks.filter(x => !!x).map(bunk => bunk.bunkNum)) + 1,
    }, transaction);
  });
}

// Written as one map per camper or bunk so activity names containing "." stay literal keys instead of nested field paths
function defaultActivityPreferences(activityKeys: string[]): { [activityKey: string]: number } {
  return Object.fromEntries(activityKeys.map(activityKey => [activityKey, Infinity]));
}

function addAttendeesToBundleActivityPreferences(sectionSchedule: BundleSectionSchedule, activityPreferences: ActivityPreferences, camperRequests: CreateCamperAttendeeRequest[]): UpdateData<ActivityPreferencesDoc> {
  const updates: UpdateData<ActivityPreferencesDoc> = {};
  const navCampers = camperRequests.filter(camper => camper.ageGroup === "NAV");
  const ocpCampers = camperRequests.filter(camper => camper.ageGroup === "OCP");
  for (const blockId of objectKeys(sectionSchedule.blocks)) {
    for (const camper of navCampers) {
      if (camper.attendeeId in (activityPreferences.blocks[blockId] ?? {})) continue;
      const activityKeys = objectValues(sectionSchedule.blocks[blockId].activities).filter(act => act.ageGroup === "NAV").map(activity => activity.programAreaId);
      if (activityKeys.length === 0) continue;
      // @ts-ignore - TypeScript can't type dynamic field paths
      updates[`blocks.${blockId}.${camper.attendeeId}`] = defaultActivityPreferences(activityKeys);
    }
    for (const camper of ocpCampers) {
      if (camper.attendeeId in (activityPreferences.blocks[blockId] ?? {})) continue;
      const activityKeys = Object.values(sectionSchedule.blocks[blockId].activities).filter(act => act.ageGroup === "OCP").map(activity => activity.programAreaId);
      if (activityKeys.length === 0) continue;
      // @ts-ignore - TypeScript can't type dynamic field paths
      updates[`blocks.${blockId}.${camper.attendeeId}`] = defaultActivityPreferences(activityKeys);
    }
  }
  return updates;
}

function addAttendeesToBunkJamboreeActivityPreferences(sectionSchedule: BunkJamboreeSectionSchedule, activityPreferences: ActivityPreferences, attendeeRequests: { bunkId: UUIDV4 }[]): UpdateData<ActivityPreferencesDoc> {
  const updates: UpdateData<ActivityPreferencesDoc> = {};
  const bunkIds = uniqueArray(attendeeRequests.map(att => att.bunkId));
  for (const blockId of objectKeys(sectionSchedule.blocks)) {
    for (const bunkId of bunkIds) {
      if (bunkId in (activityPreferences.blocks[blockId] ?? {})) continue;
      const activityKeys = objectValues(sectionSchedule.blocks[blockId].activities).map(activity => activity.name);
      if (activityKeys.length === 0) continue;
      // @ts-ignore - TypeScript can't type dynamic field paths
      updates[`blocks.${blockId}.${bunkId}`] = defaultActivityPreferences(activityKeys);
    }
  }
  return updates;
}

function addAttendeesToNonBunkJamboreeActivityPreferences(sectionSchedule: SectionSchedule, activityPreferences: ActivityPreferences, camperRequests: CreateCamperAttendeeRequest[]): UpdateData<ActivityPreferencesDoc> {
  const updates: UpdateData<ActivityPreferencesDoc> = {};
  for (const blockId of objectKeys(sectionSchedule.blocks)) {
    for (const camper of camperRequests) {
      if (camper.attendeeId in (activityPreferences.blocks[blockId] ?? {})) continue;
      const activityKeys = objectValues(sectionSchedule.blocks[blockId].activities).map(activity => activity.name);
      if (activityKeys.length === 0) continue;
      // @ts-ignore - TypeScript can't type dynamic field paths
      updates[`blocks.${blockId}.${camper.attendeeId}`] = defaultActivityPreferences(activityKeys);
    }
  }
  return updates;
}

function addAttendeesToActivityPreferences(sectionData: SectionData[], attendeeRequests: (CreateCamperAttendeeRequest | CreateStaffAttendeeRequest)[], sessionId: string, transaction: Transaction) {
  return sectionData.map(section => {
    const { activityPreferences, sectionSchedule } = section;
    let updates: UpdateData<ActivityPreferencesDoc> = {};
    switch (sectionSchedule.type) {
      case "BUNDLE":
        updates = addAttendeesToBundleActivityPreferences(sectionSchedule, activityPreferences, attendeeRequests.filter(att => att.role === "CAMPER"));
        break;
      case "BUNK-JAMBO":
        updates = addAttendeesToBunkJamboreeActivityPreferences(sectionSchedule, activityPreferences, attendeeRequests);
        break;
      case "NON-BUNK-JAMBO":
        updates = addAttendeesToNonBunkJamboreeActivityPreferences(sectionSchedule, activityPreferences, attendeeRequests.filter(att => att.role === "CAMPER"));
        break;
    }

    if (Object.keys(updates).length === 0) return;
    return updateActivityPreferencesDoc(sessionId, activityPreferences.sectionId, updates, transaction);
  });
}

function updateSessionDocWithAttendeeIds(attendeeRequests: CreateAttendeeRequest[], sessionId: string, transaction: Transaction) {
  const attendeeIdsByRoleAndAgeGroup: Session['attendeeIds'] = {
    admins: [],
    staff: [],
    campers: {
      NAV: [],
      OCP: []
    }
  };
  attendeeRequests.forEach((att) => {
    switch (att.role) {
      case "ADMIN": attendeeIdsByRoleAndAgeGroup.admins.push(att.attendeeId); return;
      case "STAFF": attendeeIdsByRoleAndAgeGroup.staff.push(att.attendeeId); return;
      case "CAMPER": attendeeIdsByRoleAndAgeGroup.campers[att.ageGroup].push(att.attendeeId); return;
    }
  })
  return updateSessionDoc(sessionId, {
    [`attendeeIds.admins`]: attendeeIdsByRoleAndAgeGroup.admins.length > 0 ? FieldValue.arrayUnion(...attendeeIdsByRoleAndAgeGroup.admins) : undefined,
    [`attendeeIds.staff`]: attendeeIdsByRoleAndAgeGroup.staff.length > 0 ? FieldValue.arrayUnion(...attendeeIdsByRoleAndAgeGroup.staff) : undefined,
    [`attendeeIds.campers.NAV`]: attendeeIdsByRoleAndAgeGroup.campers.NAV.length > 0 ? FieldValue.arrayUnion(...attendeeIdsByRoleAndAgeGroup.campers.NAV) : undefined,
    [`attendeeIds.campers.OCP`]: attendeeIdsByRoleAndAgeGroup.campers.OCP.length > 0 ? FieldValue.arrayUnion(...attendeeIdsByRoleAndAgeGroup.campers.OCP) : undefined
  }, transaction);
}

function addCounselorsToDaysOffSchedule(attendeeRequests: (CreateStaffAttendeeRequest | CreateAdminAttendeeRequest)[], sessionId: string, transaction: Transaction) {
  const updates: UpdateData<DaysOffScheduleDoc> = attendeeRequests.reduce((acc, attendeeRequest) => ({ ...acc, [`daysOffByCounselorId.${attendeeRequest.attendeeId}`]: [] }), {} as UpdateData<DaysOffScheduleDoc>);
  if (Object.keys(updates).length === 0) return;
  return updateDaysOffScheduleDoc(sessionId, updates, transaction);
}

/**
 * Removes an attendee from a session. Safe to retry: anything already removed is skipped, so a repeated call succeeds without
 * writing, and it cleans up whatever still references the attendee even if their attendee doc is gone.
 *
 * Schedules (working, published, night and freeplay) are left as they are: changing a published schedule would alter what STAFF
 * see without an ADMIN reviewing it, and schedule validation already reports unknown people in the working schedule.
 */
export const removeAttendee = onCall(async (req) => {
  requireAdmin(req);

  const requestValidationResult = RemoveAttendeeRequestSchema.safeParse(req.data);
  if (!requestValidationResult.success) {
    throw new HttpsError("invalid-argument", "Invalid Request");
  }

  const { sessionId, attendeeId } = requestValidationResult.data;
  const sessionExists = await removeAttendeeFromSession(sessionId, attendeeId);
  if (!sessionExists) throw new HttpsError("not-found", "This session no longer exists.");
});

/** Does the work of removeAttendee, in one transaction. Returns false if the session doesn't exist. */
async function removeAttendeeFromSession(sessionId: string, attendeeId: number): Promise<boolean> {
  return await adminDb.runTransaction(async (transaction) => {
    const [session, attendee, bunks, sectionData, daysOffSchedule] = await Promise.all([
      getSessionDocIfExists(sessionId, transaction),
      getAttendeeDocIfExists(attendeeId, sessionId, transaction),
      listBunkDocs(sessionId, {}, transaction),
      getSectionData(sessionId, transaction),
      getDaysOffScheduleDocIfExists(sessionId, transaction),
    ]);
    if (!session) return false;

    const bunksById = toRecord(bunks.docs, bunk => bunk.bunkId);
    await Promise.all([
      attendee && deleteAttendeeDoc(attendeeId, sessionId, transaction),
      // Bunks stay even when empty, since schedules and preferences refer to them by number
      ...objectEntries(bunksById).filter(([_bunkId, bunk]) => isInBunk(bunk, attendeeId)).map(([bunkId, bunk]) => setBunkDoc(sessionId, bunkId, withoutAttendee(bunk, attendeeId), transaction)),
      ...removeAttendeeFromActivityPreferences(sectionData, attendeeId, sessionId, transaction),
      hasAttendee(session, attendeeId) && updateSessionDoc(sessionId, {
        [`attendeeIds.admins`]: FieldValue.arrayRemove(attendeeId),
        [`attendeeIds.staff`]: FieldValue.arrayRemove(attendeeId),
        [`attendeeIds.campers.NAV`]: FieldValue.arrayRemove(attendeeId),
        [`attendeeIds.campers.OCP`]: FieldValue.arrayRemove(attendeeId),
      }, transaction),
      daysOffSchedule && attendeeId in daysOffSchedule.daysOffByCounselorId && updateDaysOffScheduleDoc(sessionId, {
        [`daysOffByCounselorId.${attendeeId}`]: FieldValue.delete(),
      }, transaction),
    ]);
    return true;
  });
}

const ATTENDEE_ID_FIELD_PATHS = ["attendeeIds.admins", "attendeeIds.staff", "attendeeIds.campers.NAV", "attendeeIds.campers.OCP"] as const;

/**
 * Removes a person from every session they attend, with one transaction per session. If one fails, the others still go
 * through and calling this again only has the failed ones left.
 */
export async function removeAttendeeFromAllSessions(attendeeId: number): Promise<void> {
  const sessions = (await Promise.all(ATTENDEE_ID_FIELD_PATHS.map(fieldPath => listSessionDocs({ where: [{ fieldPath, operation: "array-contains", value: attendeeId }] })))).flat();
  const results = await Promise.allSettled(uniqueArray(sessions.map(session => session.id)).map(sessionId => removeAttendeeFromSession(sessionId, attendeeId)));
  const failure = results.find(result => result.status === "rejected");
  if (failure) throw failure.reason;
}

function isInBunk(bunk: BunkDoc, attendeeId: number): boolean {
  return bunk.leadCounselorId === attendeeId || bunk.counselorIds.includes(attendeeId) || bunk.camperIds.includes(attendeeId);
}

function withoutAttendee(bunk: BunkDoc, attendeeId: number): BunkDoc {
  return {
    ...bunk,
    leadCounselorId: bunk.leadCounselorId === attendeeId ? 0 : bunk.leadCounselorId,
    counselorIds: bunk.counselorIds.filter(id => id !== attendeeId),
    camperIds: bunk.camperIds.filter(id => id !== attendeeId),
  };
}

function removeAttendeeFromActivityPreferences(sectionData: SectionData[], attendeeId: number, sessionId: string, transaction: Transaction) {
  return sectionData.map(({ activityPreferences, sectionSchedule }) => {
    // Bunk jamboree preferences are keyed by bunk number, which could equal the attendee's ID
    if (sectionSchedule.type === "BUNK-JAMBO") return;
    const updates: UpdateData<ActivityPreferencesDoc> = {};
    for (const blockId of objectKeys(activityPreferences.blocks)) {
      if (!(attendeeId in activityPreferences.blocks[blockId])) continue;
      // @ts-ignore - TypeScript can't type dynamic field paths
      updates[`blocks.${blockId}.${attendeeId}`] = FieldValue.delete();
    }
    if (Object.keys(updates).length === 0) return;
    return updateActivityPreferencesDoc(sessionId, activityPreferences.sectionId, updates, transaction);
  });
}

/** Changes a camper's bunk, age group and level, or a staff member's bunk and whether they lead it. Schedules are left as they are. */
export const updateAttendee = onCall(async (req) => {
  requireAdmin(req);

  const requestValidationResult = UpdateAttendeeRequestSchema.safeParse(req.data);
  if (!requestValidationResult.success) {
    throw new HttpsError("invalid-argument", "Invalid Request");
  }

  const update = requestValidationResult.data;
  const { sessionId, attendeeId } = update;
  await adminDb.runTransaction(async (transaction) => {
    const [session, attendee, bunks, sectionData] = await Promise.all([
      getSessionDocIfExists(sessionId, transaction),
      getAttendeeDocIfExists(attendeeId, sessionId, transaction),
      listBunkDocs(sessionId, {}, transaction),
      getSectionData(sessionId, transaction),
    ]);

    const bunksById = toRecord(bunks.docs, bunk => bunk.bunkId)
    if (!session) throw new HttpsError("not-found", "This session no longer exists.");
    if (!attendee) throw new HttpsError("not-found", "This person is no longer in the session.");
    if (attendee.role !== update.role) throw new HttpsError("failed-precondition", "This person's role in the session is different. Refresh and try again.");

    const isNewLead = update.role === "STAFF" && update.isLeadBunkCounselor;
    const otherCounselorIds = (bunksById[update.bunkId]?.counselorIds ?? [] as number[]).filter((id: number) => id !== attendeeId);
    const replacedLeads = isNewLead ? await getReplacedLeads(sessionId, otherCounselorIds, transaction) : [];

    await Promise.all([
      ...demoteLeads(replacedLeads, sessionId, transaction),
      ...moveAttendeeToBunk(update, bunksById, transaction),
      ...updateActivityPreferencesForAttendee(sectionData, update, attendee, transaction),
      ...(update.role === "CAMPER" ? updateCamper(update, transaction) : [updateAttendeeDoc(attendeeId, sessionId, { bunkId: update.bunkId, isLeadBunkCounselor: update.isLeadBunkCounselor }, transaction)]),
    ]);
  });
});

function updateCamper(update: UpdateCamperAttendeeRequest, transaction: Transaction) {
  const { sessionId, attendeeId, bunkId, ageGroup, level } = update;
  return [
    updateAttendeeDoc(attendeeId, sessionId, { bunkId, ageGroup, level }, transaction),
    updateSessionDoc(sessionId, {
      [`attendeeIds.campers.NAV`]: ageGroup === "NAV" ? FieldValue.arrayUnion(attendeeId) : FieldValue.arrayRemove(attendeeId),
      [`attendeeIds.campers.OCP`]: ageGroup === "OCP" ? FieldValue.arrayUnion(attendeeId) : FieldValue.arrayRemove(attendeeId),
    }, transaction),
  ];
}

/** Rewrites the bunk being joined and any other bunk that lists the attendee, so they always end up in exactly one. */
function moveAttendeeToBunk(update: UpdateCamperAttendeeRequest | UpdateStaffAttendeeRequest, bunksById: Record<UUIDV4, BunkDoc>, transaction: Transaction) {
  const { sessionId, attendeeId } = update;
  const oldBunks = objectEntries(bunksById).filter(([bunkNum, bunk]) => bunkNum !== update.bunkId && isInBunk(bunk, attendeeId));
  const newBunk = withoutAttendee(bunksById[update.bunkId] ?? { leadCounselorId: 0, counselorIds: [], camperIds: [] }, attendeeId);
  if (update.role === "CAMPER") {
    newBunk.camperIds.push(attendeeId);
  } else {
    newBunk.counselorIds.push(attendeeId);
    if (update.isLeadBunkCounselor) newBunk.leadCounselorId = attendeeId;
  }
  return [
    ...oldBunks.map(([bunkNum, bunk]) => setBunkDoc(sessionId, bunkNum, withoutAttendee(bunk, attendeeId), transaction)),
    setBunkDoc(sessionId, update.bunkId, newBunk, transaction),
  ];
}

function updateActivityPreferencesForAttendee(sectionData: SectionData[], update: UpdateAttendeeRequest, attendee: Attendee, transaction: Transaction) {
  return sectionData.map(({ activityPreferences, sectionSchedule }) => {
    let updates: UpdateData<ActivityPreferencesDoc> = {};
    if (sectionSchedule.type === "BUNK-JAMBO") {
      // Bunk preferences belong to the bunk, not its members: only a bunk without any yet needs defaults
      updates = addAttendeesToBunkJamboreeActivityPreferences(sectionSchedule, activityPreferences, [update]);
    } else if (sectionSchedule.type === "BUNDLE" && update.role === "CAMPER" && attendee.role === "CAMPER" && update.ageGroup !== attendee.ageGroup) {
      updates = replaceBundleActivityPreferencesForAgeGroup(sectionSchedule, activityPreferences as IndividualActivityPreferences, update);
    }
    if (Object.keys(updates).length === 0) return;
    return updateActivityPreferencesDoc(update.sessionId, activityPreferences.sectionId, updates, transaction);
  });
}

/** Bundle activities are per age group, so a camper changing groups gets the new group's activities, keeping ranks for any they already had. */
function replaceBundleActivityPreferencesForAgeGroup(sectionSchedule: BundleSectionSchedule, activityPreferences: IndividualActivityPreferences, camper: UpdateCamperAttendeeRequest): UpdateData<ActivityPreferencesDoc> {
  const updates: UpdateData<ActivityPreferencesDoc> = {};
  for (const blockId of objectKeys(sectionSchedule.blocks)) {
    const currentPreferences = activityPreferences.blocks[blockId]?.[camper.attendeeId];
    const activityKeys = objectEntries(sectionSchedule.blocks[blockId].activities).filter(([_actId, act]) => act.ageGroup === camper.ageGroup).map(([activityId, _activity]) => activityId);
    if (activityKeys.length === 0 && !currentPreferences) continue;
    // @ts-ignore - TypeScript can't type dynamic field paths
    updates[`blocks.${blockId}.${camper.attendeeId}`] = activityKeys.length === 0
      ? FieldValue.delete()
      : Object.fromEntries(activityKeys.map(activityKey => [activityKey, currentPreferences?.[activityKey] ?? Infinity]));
  }
  return updates;
}
