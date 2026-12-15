import { db } from "@/config/firebase";
import { getProgramAreaDoc } from "@/data/firestore/programAreas";
import { getSectionScheduleDoc, updateSectionScheduleDoc } from "@/data/firestore/sectionSchedules";
import { isBundleSectionSchedule, isBunkJamboreeSectionSchedule } from "@/types/scheduling/schedulingTypeGuards";
import { BundleActivityWithAssignments, BunkJamboreeActivityWithAssignments, NonBunkJamboreeActivityWithAssignments } from "@/types/scheduling/schedulingTypes";
import { AGE_GROUPS } from "@/types/sessions/sessionTypes";
import { UUIDV4, UUIDV4Schema } from "@/types/utils/idTypes";
import { useMutation } from "@tanstack/react-query";
import { runTransaction, Transaction, UpdateData } from "firebase/firestore";
import { uuidv4 } from "@/types/utils/idTypes";
import z from "zod";
import { ActivityPreferencesDoc, SectionScheduleDoc } from "@/data/firestore/types/documents";
import { updateActivityPreferencesDoc } from "@/data/firestore/activityPreferences";
import { getSessionDoc } from "@/data/firestore/sessions";
import { camperIds } from "@/types/sessions/sessionUtils";

export const CreateJamboreeActivityRequestSchema = z.strictObject({
  sessionId: z.uuid(),
  sectionId: z.uuid(),
  blockId: UUIDV4Schema,
  name: z.string().min(1, "Name is required").max(20, "Name must be 20 characters or less"),
  description: z.string().min(1, "Description is required").max(200, "Description must be 200 characters or less"),
  programAreaId: z.never().optional(),
  ageGroup: z.never().optional(),
});
export type CreateJamboreeActivityRequest = z.infer<typeof CreateJamboreeActivityRequestSchema>;

export const CreateBundleActivityRequestSchema = z.strictObject({
  sessionId: z.uuid(),
  sectionId: z.uuid(),
  blockId: UUIDV4Schema,
  name: z.string().min(1, "Name is required").max(20, "Name must be 20 characters or less"),
  description: z.string().min(1, "Description is required").max(200, "Description must be 200 characters or less"),
  programAreaId: z.string("Program area is required").min(1),
  ageGroup: z.enum(AGE_GROUPS)
});
export type CreateBundleActivityRequest = z.infer<typeof CreateBundleActivityRequestSchema>;

export const CreateActivityRequestSchema = z.union([CreateJamboreeActivityRequestSchema, CreateBundleActivityRequestSchema]);
export type CreateActivityRequest = z.infer<typeof CreateActivityRequestSchema>;

type ActivityIdentifier = {
  sessionId: string;
  sectionId: string;
  blockId: UUIDV4;
  activityId: UUIDV4;
}

async function createActivity(req: CreateActivityRequest) {
  const activityId = uuidv4();
  await runTransaction(db, async (transaction: Transaction) => {
    const session = await getSessionDoc(req.sessionId, transaction);
    const sectionSchedule = await getSectionScheduleDoc(req.sessionId, req.sectionId, transaction);
    if (isBundleSectionSchedule(sectionSchedule)) {
      const inputValidationResult = CreateBundleActivityRequestSchema.safeParse(req);
      if (!inputValidationResult.success) {
        throw new Error("Invalid input");
      }
      const { sessionId, sectionId, blockId, ...rest } = inputValidationResult.data;
      if (Object.values(sectionSchedule.blocks[blockId].activities).some((act) => act.programAreaId === rest.programAreaId)) {
        throw new Error("Cannot have multiple activities in the same block and program area");
      }
      const programArea = await getProgramAreaDoc(rest.programAreaId, transaction);
      if (programArea.isDeleted) {
        throw new Error("Program area does not exist");
      }
      await updateSectionScheduleDoc(sessionId, sectionId, {
        [`blocks.${blockId}.activities.${activityId}`]: {
          camperIds: [],
          staffIds: [],
          adminIds: [],
          ...rest,
        } satisfies BundleActivityWithAssignments
      } as unknown as UpdateData<SectionScheduleDoc>, transaction);
      addActivityToActivityPreferencesDoc({ sessionId, sectionId, blockId, activityId }, camperIds(session, req.ageGroup), transaction);
    } else {
      const inputValidationResult = CreateJamboreeActivityRequestSchema.safeParse(req);
      if (!inputValidationResult.success) {
        throw new Error("Invalid input");
      }
      const { sessionId, sectionId, blockId, ...rest } = inputValidationResult.data;
      if (Object.values(sectionSchedule.blocks[blockId].activities).some((act) => act.name === rest.name)) {
        throw new Error("Cannot have multiple activities in the same block with the same name");
      }
      await updateSectionScheduleDoc(sessionId, sectionId, {
        [`blocks.${blockId}.activities.${uuidv4()}`]: isBunkJamboreeSectionSchedule(sectionSchedule) ? {
          bunkNums: [],
          adminIds: [],
          ...rest,
        } satisfies BunkJamboreeActivityWithAssignments : {
          camperIds: [],
          staffIds: [],
          adminIds: [],
          ...rest
        } satisfies NonBunkJamboreeActivityWithAssignments
      } as unknown as UpdateData<SectionScheduleDoc>, transaction);
      addActivityToActivityPreferencesDoc({ sessionId, sectionId, blockId, activityId }, camperIds(session), transaction);
    }
  })
}

async function addActivityToActivityPreferencesDoc(ids: ActivityIdentifier, camperIds: number[], transaction: Transaction) {
  const { sessionId, sectionId, blockId, activityId } = ids;
  const activityPrefUpdates: UpdateData<ActivityPreferencesDoc> = {};
  // @ts-expect-error - TypeScript issue
  camperIds.forEach(camperId => activityPrefUpdates[`blocks.${blockId}.${camperId}.${activityId}`] = Infinity)
  await updateActivityPreferencesDoc(sessionId, sectionId, activityPrefUpdates, transaction);
}

export default function useCreateActivity() {
  return useMutation({
    mutationFn: (req: CreateActivityRequest) => createActivity(req),
    onSuccess: (_data, { sessionId, sectionId }, _result, { client }) => {
      client.invalidateQueries({ queryKey: ['sessions', sessionId, 'sections', sectionId, 'schedule'] });
    }
  })
}