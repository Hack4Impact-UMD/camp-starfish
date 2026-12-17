import { HttpsError, onCall } from "firebase-functions/https";
import { CreateActivityRequest, CreateActivityRequestSchema, CreateBundleActivityRequest, CreateBundleActivityRequestSchema, CreateJamboreeActivityRequest, CreateJamboreeActivityRequestSchema } from "@/features/scheduling/activityManagement/hooks/createActivity/createActivityValidators";
import { UUIDV4, uuidv4 } from "@/types/utils/idTypes";
import { adminDb } from "../../../config/firebaseAdminConfig";
import { Transaction, UpdateData } from "firebase-admin/firestore";
import { getSectionScheduleDoc, updateSectionScheduleDoc } from "../../../data/firestore/sectionSchedules";
import { isBundleSectionSchedule, isBunkJamboreeSectionSchedule } from "@/types/scheduling/schedulingTypeGuards";
import { objectValues } from "@/utils/types/typeUtils";
import { BundleActivityWithAssignments, BunkJamboreeActivityWithAssignments, NonBunkJamboreeActivityWithAssignments } from "@/types/scheduling/schedulingTypes";
import { getSessionDoc } from "../../../data/firestore/sessions";
import { ActivityPreferencesDoc, SectionScheduleDoc } from "@/data/firestore/types/documents";
import { updateActivityPreferencesDoc } from "../../../data/firestore/activityPreferences";
import { listBunkDocs } from "../../../data/firestore/bunks";
import { getProgramAreaDoc } from "../../../data/firestore/programAreas";
import { camperIds } from "@/types/sessions/sessionUtils";

const createActivityCloudFunction = onCall(async (req) => {
  if (!req.auth || !req.auth.token.role) {
    throw new HttpsError("unauthenticated", "You are not signed in.");
  } else if (req.auth?.token.role !== "ADMIN") {
    throw new HttpsError("permission-denied", "You do not have permission to perform this action.");
  }

  const valResult = CreateActivityRequestSchema.safeParse(req.data);
  if (!valResult.success) {
    throw new HttpsError("invalid-argument", "Invalid input");
  }
  return await createActivity(valResult.data);
});

async function createActivity(req: CreateActivityRequest) {
  const activityId = uuidv4();
  return await adminDb.runTransaction(async (transaction: Transaction) => {
    const sectionSchedule = await getSectionScheduleDoc(req.sessionId, req.sectionId, transaction);
    if (isBundleSectionSchedule(sectionSchedule)) {
      const valResult = CreateBundleActivityRequestSchema.safeParse(req);
      if (!valResult.success) {
        throw new HttpsError("invalid-argument", "Invalid input");
      } else if (objectValues(sectionSchedule.blocks[valResult.data.blockId].activities).some((act) => act.programAreaId === valResult.data.programAreaId)) {
        throw new HttpsError("failed-precondition", "Cannot have multiple activities in the same block and program area");
      }
      const programArea = await getProgramAreaDoc(valResult.data.programAreaId, transaction);
      if (programArea.isDeleted) {
        throw new HttpsError("failed-precondition", "Program area does not exist");
      }
      await createBundleActivity(valResult.data, activityId, transaction);
    } else {
      const valResult = CreateJamboreeActivityRequestSchema.safeParse(req);
      if (!valResult.success) {
        throw new HttpsError("invalid-argument", "Invalid input");
      } else if (objectValues(sectionSchedule.blocks[valResult.data.blockId].activities).some((act) => act.name === valResult.data.name)) {
        throw new HttpsError("failed-precondition", "Cannot have multiple activities in the same block with the same name");
      }
      await (isBunkJamboreeSectionSchedule(sectionSchedule) ? createBunkJamboreeActivity(valResult.data, activityId, transaction) : createNonBunkJamboreeActivity(valResult.data, activityId, transaction));
    }
    return activityId;
  });
}

async function createBundleActivity(req: CreateBundleActivityRequest, activityId: UUIDV4, transaction: Transaction) {
  const { sessionId, sectionId, blockId, ...rest } = req;
  const session = await getSessionDoc(sessionId, transaction);
  const sectionScheduleUpdate = updateSectionScheduleDoc(sessionId, sectionId, {
    [`blocks.${blockId}.activities.${activityId}`]: {
      camperIds: [],
      staffIds: [],
      adminIds: [],
      ...rest,
    } satisfies BundleActivityWithAssignments
  } as unknown as UpdateData<SectionScheduleDoc>, transaction);

  const activityPrefUpdates: UpdateData<ActivityPreferencesDoc> = {};
  // @ts-expect-error - TypeScript limitation
  camperIds(session, rest.ageGroup).forEach(camperId => activityPrefUpdates[`blocks.${blockId}.${camperId}.${activityId}`] = Infinity)
  const activityPrefsUpdate = updateActivityPreferencesDoc(sessionId, sectionId, activityPrefUpdates, transaction);

  await Promise.all([sectionScheduleUpdate, activityPrefsUpdate]);
}

async function createBunkJamboreeActivity(req: CreateJamboreeActivityRequest, activityId: UUIDV4, transaction: Transaction) {
  const { sessionId, sectionId, blockId, ...rest } = req;
  const bunks = await listBunkDocs(sessionId, {}, transaction);
  const sectionScheduleUpdate = updateSectionScheduleDoc(sessionId, sectionId, {
    [`blocks.${blockId}.activities.${activityId}`]: {
      bunkIds: [],
      adminIds: [],
      ...rest,
    } satisfies BunkJamboreeActivityWithAssignments
  } as unknown as UpdateData<SectionScheduleDoc>, transaction);

  const activityPrefUpdates: UpdateData<ActivityPreferencesDoc> = {};
  // @ts-expect-error - TypeScript limitation
  bunks.docs.forEach(bunk => activityPrefUpdates[`blocks.${blockId}.${bunk.bunkId}.${activityId}`] = Infinity)
  const activityPrefsUpdate = updateActivityPreferencesDoc(sessionId, sectionId, activityPrefUpdates, transaction);

  await Promise.all([sectionScheduleUpdate, activityPrefsUpdate]);
}

async function createNonBunkJamboreeActivity(req: CreateJamboreeActivityRequest, activityId: UUIDV4, transaction: Transaction) {
  const { sessionId, sectionId, blockId, ...rest } = req;
  const session = await getSessionDoc(sessionId, transaction);
  const sectionScheduleUpdate = updateSectionScheduleDoc(sessionId, sectionId, {
    [`blocks.${blockId}.activities.${activityId}`]: {
      camperIds: [],
      staffIds: [],
      adminIds: [],
      ...rest
    } satisfies NonBunkJamboreeActivityWithAssignments
  } as unknown as UpdateData<SectionScheduleDoc>, transaction);

  const activityPrefUpdates: UpdateData<ActivityPreferencesDoc> = {};
  // @ts-expect-error - TypeScript limitation
  camperIds(session).forEach(camperId => activityPrefUpdates[`blocks.${blockId}.${camperId}.${activityId}`] = Infinity)
  const activityPrefsUpdate = updateActivityPreferencesDoc(sessionId, sectionId, activityPrefUpdates, transaction);

  await Promise.all([sectionScheduleUpdate, activityPrefsUpdate]);
}

export default createActivityCloudFunction;