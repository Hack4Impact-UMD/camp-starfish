import { CreateBlockRequest, CreateBlockRequestSchema } from "@/features/scheduling/blockManagement/hooks/createBlock/createBlockValidators";
import { uuidv4 } from "@/types/utils/idTypes";
import { HttpsError, onCall } from "firebase-functions/https";
import { adminDb } from "../../../config/firebaseAdminConfig";
import { Timestamp, Transaction, UpdateData } from "firebase-admin/firestore";
import { getSessionDoc } from "../../../data/firestore/sessions";
import { updateSectionScheduleDoc } from "../../../data/firestore/sectionSchedules";
import { BlockDoc, SectionScheduleDoc } from "@/data/firestore/types/documents";
import * as SessionUtils from "@/types/sessions/sessionUtils";
import * as SessionTypeGuards from "@/types/sessions/sessionTypeGuards";
import { updateActivityPreferencesDoc } from "../../../data/firestore/activityPreferences";
import { getSectionDoc } from "../../../data/firestore/sections";
import { listBunkDocs } from "../../../data/firestore/bunks";
import moment from "moment";

async function createBlock(req: CreateBlockRequest) {
  const { sessionId, sectionId, startTime, endTime } = req;
  const blockId = uuidv4();
  await adminDb.runTransaction(async (tx: Transaction) => {
    const section = await getSectionDoc(sessionId, sectionId, tx);
    let activityPrefsUpdate: Promise<void> | null = null;
    if (SessionTypeGuards.isIndividualAssignmentsSectionType(section.type)) {
      const session = await getSessionDoc(sessionId, tx);
      const camperIds = SessionUtils.camperIds(session);
      activityPrefsUpdate = updateActivityPreferencesDoc(sessionId, sectionId, {
        [`blocks.${blockId}`]: camperIds.reduce((acc, camperId) => ({
          ...acc,
          [camperId]: {}
        }), {})
      }, tx);
    } else if (SessionTypeGuards.isBunkAssignmentsSectionType(section.type)) {
      const bunks = await listBunkDocs(sessionId, {}, tx);
      activityPrefsUpdate = updateActivityPreferencesDoc(sessionId, sectionId, {
        [`blocks.${blockId}`]: bunks.docs.reduce((acc, bunk) => ({
          ...acc,
          [bunk.bunkId]: {}
        }), {})
      }, tx);
    }
    const sectionScheduleUpdate = updateSectionScheduleDoc(sessionId, sectionId, {
      [`blocks.${blockId}`]: {
        activities: {},
        periodsOff: [],
        // @ts-expect-error - Timestamp class in Firestore client & admin SDKs are slightly different, doesn't affect functionality
        startTime: Timestamp.fromDate(startTime.toDate()),
        // @ts-expect-error - Timestamp class in Firestore client & admin SDKs are slightly different, doesn't affect functionality
        endTime: Timestamp.fromDate(endTime.toDate())
      } satisfies BlockDoc
    } as unknown as UpdateData<SectionScheduleDoc>, tx);
    await Promise.all([activityPrefsUpdate, sectionScheduleUpdate]);

    return blockId;
  });
}

const createBlockCloudFunction = onCall(async (req) => {
  if (!req.auth || !req.auth.token.role) {
    throw new HttpsError("unauthenticated", "You are not signed in.");
  } else if (req.auth?.token.role !== "ADMIN") {
    throw new HttpsError("permission-denied", "You do not have permission to perform this action.");
  }

  const deserializedData = JSON.parse(req.data);
  const createBlockRequest = {
    ...deserializedData,
    startTime: moment(deserializedData.startTime),
    endTime: moment(deserializedData.endTime),
  }

  const valResult = CreateBlockRequestSchema.safeParse(createBlockRequest);
  if (!valResult.success) {
    throw new HttpsError("invalid-argument", "Invalid input");
  }
  return await createBlock(valResult.data);
});

export default createBlockCloudFunction;