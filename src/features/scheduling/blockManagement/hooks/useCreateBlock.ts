import { db } from "@/config/firebase";
import { getActivityPreferencesDocIfExists, updateActivityPreferencesDoc } from "@/data/firestore/activityPreferences";
import { listBunkDocs } from "@/data/firestore/bunks";
import { getSectionDoc } from "@/data/firestore/sections";
import { updateSectionScheduleDoc } from "@/data/firestore/sectionSchedules";
import { BlockDoc, SectionScheduleDoc } from "@/data/firestore/types/documents";
import { uuidv4 } from "@/types/utils/idTypes";
import { TimeOnlyMomentSchema } from "@/utils/timeUtils";
import { useMutation } from "@tanstack/react-query";
import { runTransaction, Timestamp, Transaction, UpdateData } from "firebase/firestore";
import z from "zod";
import * as SessionUtils from "@/types/sessions/sessionUtils";
import { getSessionDoc } from "@/data/firestore/sessions";

const CreateBlockRequestSchema = z.object({
  sessionId: z.string(),
  sectionId: z.string(),
  startTime: TimeOnlyMomentSchema,
  endTime: TimeOnlyMomentSchema
}).refine((req) => req.endTime.isAfter(req.startTime), {
  error: "End time must be after start time"
});
type CreateBlockRequest = z.infer<typeof CreateBlockRequestSchema>;

async function createBlock(req: CreateBlockRequest) {
  const valResult = CreateBlockRequestSchema.parse(req);
  const { sessionId, sectionId, startTime, endTime } = valResult;
  const blockId = uuidv4();
  return runTransaction(db, async (tx: Transaction) => {
    const section = await getSectionDoc(sessionId, sectionId, tx);
    // Bunks rank activities together in bunk jamborees, so preferences are keyed by bunk number there
    // (transactions can't run queries, so the bunk list is read outside of it)
    const preferenceOwnerIds = section.type === "BUNK-JAMBO"
      ? (await listBunkDocs(sessionId)).docs.map((bunk) => bunk.bunkNum)
      : SessionUtils.camperIds(await getSessionDoc(sessionId, tx));
    const preferences = await getActivityPreferencesDocIfExists(sessionId, sectionId, tx);
    const sectionScheduleUpdate = updateSectionScheduleDoc(sessionId, sectionId, {
      [`blocks.${blockId}`]: {
        activities: {},
        periodsOff: [],
        startTime: Timestamp.fromDate(startTime.toDate()),
        endTime: Timestamp.fromDate(endTime.toDate())
      } satisfies BlockDoc
    } as unknown as UpdateData<SectionScheduleDoc>, tx);
    const activityPrefsUpdate = preferences && updateActivityPreferencesDoc(sessionId, sectionId, {
      [`blocks.${blockId}`]: Object.fromEntries(preferenceOwnerIds.map((ownerId) => [ownerId, {}]))
    }, tx);
    await Promise.all([sectionScheduleUpdate, activityPrefsUpdate]);
    return blockId;
  });
}

export default function useCreateBlock() {
  return useMutation({
    mutationKey: ['create-block'],
    mutationFn: createBlock,
    onSuccess: (_data, variables, _onMutateResult, { client }) => {
      const { sessionId, sectionId } = variables;
      client.invalidateQueries({
        predicate: (query) => query.queryHash === JSON.stringify(['sessions', sessionId, 'sections', sectionId, 'schedule']) ||
          query.queryHash === JSON.stringify(['sessions', sessionId, 'sections', sectionId, 'activityPreferences'])
      })
    },
  })
}