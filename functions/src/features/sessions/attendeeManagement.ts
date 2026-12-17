import { HttpsError, onCall } from "firebase-functions/https";
import { adminDb } from "../../config/firebaseAdminConfig";
import { batchGetPersonDocs } from "../../data/firestore/people";
import { toRecord } from "@/utils/data/toRecord";
import { createAttendeeDoc } from "../../data/firestore/attendees";
import { ActivityPreferencesDoc, AdminAttendeeDoc, CamperAttendeeDoc, DaysOffScheduleDoc, SectionScheduleDoc, StaffAttendeeDoc } from "@/data/firestore/types/documents";
import { DocumentSnapshot, FieldValue, Timestamp, Transaction, UpdateData } from "firebase-admin/firestore";
import { CreateAdminAttendeeRequest, CreateAttendeeRequest, CreateAttendeesRequestSchema, CreateCamperAttendeeRequest, CreateStaffAttendeeRequest } from "@/hooks/attendees/types"
import { mapActivityPreferencesFromFirestore, updateActivityPreferencesDoc } from "../../data/firestore/activityPreferences";
import { SectionsSubcollection } from "@/data/firestore/types/collections";
import { fromFirestore } from "../../data/firestore/sectionSchedules";
import { ActivityPreferences, BundleSectionSchedule, BunkJamboreeSectionSchedule, SectionSchedule } from "@/types/scheduling/schedulingTypes";
import { getSessionDoc, updateSessionDoc } from "../../data/firestore/sessions";
import { uniqueArray } from "@/utils/data/unique";
import { Person } from "@/types/people/personTypes";
import { updateDaysOffScheduleDoc } from "../../data/firestore/daysOffSchedules";
import { objectKeys, objectValues } from "@/utils/types/typeUtils";
import { Session } from "@/types/sessions/sessionTypes";
import { hasAttendee } from "@/types/sessions/sessionUtils";
import { batchGetBunkDocsIfExist, setBunkDoc } from "../../data/firestore/bunks";
import { BunkDoc } from "@/data/firestore/types/documents";

export const createAttendees = onCall(async (req) => {
  if (!req.auth || !req.auth.token.role) {
    throw new HttpsError("unauthenticated", "You are not signed in.");
  } else if (req.auth?.token.role !== "ADMIN") {
    throw new HttpsError("permission-denied", "You do not have permission to perform this action.");
  }

  const requestValidationResult = CreateAttendeesRequestSchema.safeParse(req.data);
  if (!requestValidationResult.success) {
    throw new HttpsError("invalid-argument", "Invalid Request");
  }

  const { sessionId, attendees } = requestValidationResult.data;
  await adminDb.runTransaction(async (transaction) => {
    const sessionPromise = getSessionDoc(sessionId, transaction);
    const peoplePromise = batchGetPersonDocs(attendees.map(attendee => attendee.attendeeId), transaction);
    const activityPreferencesPromise = await transaction.get(adminDb.collectionGroup(SectionsSubcollection.ACTIVITY_PREFERENCES).where('__name__', '>=', `/sessions/${sessionId}`).where('__name__', '<', `/sessions/${sessionId}\uf8ff`));
    const sectionSchedulesPromise = await transaction.get(adminDb.collectionGroup(SectionsSubcollection.SCHEDULE).where('__name__', '>=', `/sessions/${sessionId}`).where('__name__', '<', `/sessions/${sessionId}\uf8ff`));
    
    const data = await Promise.all([sessionPromise, peoplePromise, activityPreferencesPromise, sectionSchedulesPromise]);
    const session = data[0];
    const people = data[1];
    const activityPreferences = (data[2].docs as DocumentSnapshot<ActivityPreferencesDoc>[]).map(mapActivityPreferencesFromFirestore);
    const sectionSchedules = (data[3].docs as DocumentSnapshot<SectionScheduleDoc>[]).map(fromFirestore);

    const sectionData: { activityPreferences: ActivityPreferences, sectionSchedule: SectionSchedule }[] = [];
    for (const activityPrefs of activityPreferences) {
      const sectionSchedule = sectionSchedules.find(sectionSchedule => sectionSchedule.sectionId === activityPrefs.sectionId);
      // Preferences without a schedule (e.g. left over from an old section) have nothing to add attendees to
      if (!sectionSchedule) continue;
      sectionData.push({ activityPreferences: activityPrefs, sectionSchedule });
    }

    const peopleById = toRecord(people, person => person.id);
    const seenAttendeeIds = new Set<number>();
    const acceptedAttendees = attendees.filter(attendee => attendee.attendeeId in peopleById && peopleById[attendee.attendeeId].role === attendee.role && !hasAttendee(session, attendee.attendeeId) && !seenAttendeeIds.has(attendee.attendeeId) && !!seenAttendeeIds.add(attendee.attendeeId));
    if (acceptedAttendees.length === 0) return;

    // Read the bunks being added to before any write (transactions need all reads first)
    const bunkAttendees = acceptedAttendees.filter(att => att.role === "CAMPER" || att.role === "STAFF");
    const bunkNums = uniqueArray(bunkAttendees.map(att => att.bunk));
    const existingBunks = await batchGetBunkDocsIfExist(sessionId, bunkNums, transaction);

    await Promise.all([
      ...addAttendeesToBunks(bunkAttendees, bunkNums, existingBunks, sessionId, transaction),
      ...createAttendeeDocs(acceptedAttendees, peopleById, sessionId, transaction),
      ...addAttendeesToActivityPreferences(sectionData, acceptedAttendees.filter(att => att.role === "CAMPER" || att.role === "STAFF"), sessionId, transaction),
      updateSessionDocWithAttendeeIds(acceptedAttendees, sessionId, transaction),
      addCounselorsToDaysOffSchedule(acceptedAttendees.filter(att => att.role === "ADMIN" || att.role === "STAFF"), sessionId, transaction)
    ])
  });
});

function createAttendeeDocs(attendeeRequests: CreateAttendeeRequest[], peopleById: Record<number, Person>, sessionId: string, transaction: Transaction) {
  return attendeeRequests.map(attendeeRequest => {
    const person = peopleById[attendeeRequest.attendeeId];
    if (person.role === "CAMPER" && attendeeRequest.role === "CAMPER") {
      return createAttendeeDoc(person.id, sessionId, {
        ageGroup: attendeeRequest.ageGroup,
        bunk: attendeeRequest.bunk,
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
        bunk: attendeeRequest.bunk,
        isLeadBunkCounselor: attendeeRequest.isLeadBunkCounselor,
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

function addAttendeesToBunks(attendeeRequests: (CreateCamperAttendeeRequest | CreateStaffAttendeeRequest)[], bunkNums: number[], existingBunks: (BunkDoc | undefined)[], sessionId: string, transaction: Transaction) {
  return bunkNums.map((bunkNum, i) => {
    const existingBunk = existingBunks[i];
    const bunkAttendees = attendeeRequests.filter(att => att.bunk === bunkNum);
    const newCounselors = bunkAttendees.filter(att => att.role === "STAFF");
    const newLeadCounselor = newCounselors.find(att => att.isLeadBunkCounselor);
    return setBunkDoc(sessionId, bunkNum, {
      // 0 means the bunk has no lead counselor yet
      leadCounselorId: newLeadCounselor?.attendeeId ?? existingBunk?.leadCounselorId ?? 0,
      counselorIds: uniqueArray([...(existingBunk?.counselorIds ?? []), ...newCounselors.map(att => att.attendeeId)]),
      camperIds: uniqueArray([...(existingBunk?.camperIds ?? []), ...bunkAttendees.filter(att => att.role === "CAMPER").map(att => att.attendeeId)]),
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

function addAttendeesToBunkJamboreeActivityPreferences(sectionSchedule: BunkJamboreeSectionSchedule, activityPreferences: ActivityPreferences, attendeeRequests: (CreateCamperAttendeeRequest | CreateStaffAttendeeRequest)[]): UpdateData<ActivityPreferencesDoc> {
  const updates: UpdateData<ActivityPreferencesDoc> = {};
  const bunkIds = uniqueArray(attendeeRequests.map(att => att.bunk));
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

function addAttendeesToActivityPreferences(sectionData: { activityPreferences: ActivityPreferences, sectionSchedule: SectionSchedule }[], attendeeRequests: (CreateCamperAttendeeRequest | CreateStaffAttendeeRequest)[], sessionId: string, transaction: Transaction) {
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