import { db } from "@/config/firebase";
import { getActivityPreferencesDoc, updateActivityPreferencesDoc } from "@/data/firestore/activityPreferences";
import { listBunkDocs } from "@/data/firestore/bunks";
import { isNotFoundError } from "@/data/firestore/firestoreClientOperations";
import { getProgramAreaDoc } from "@/data/firestore/programAreas";
import { getSectionScheduleDoc, updateSectionScheduleDoc } from "@/data/firestore/sectionSchedules";
import { isBundleSectionSchedule, isBunkJamboreeSectionSchedule } from "@/types/scheduling/schedulingTypeGuards";
import { BundleActivityWithAssignments, BunkJamboreeActivityWithAssignments, NonBunkJamboreeActivityWithAssignments } from "@/types/scheduling/schedulingTypes";
import { AGE_GROUPS, SchedulingSectionType } from "@/types/sessions/sessionTypes";
import { UUIDV4Schema } from "@/types/utils/idTypes";
import { useMutation } from "@tanstack/react-query";
import { runTransaction, Transaction, UpdateData } from "firebase/firestore";
import { uuidv4 } from "@/types/utils/idTypes";
import z from "zod";
import { ActivityPreferencesDoc, SectionScheduleDoc } from "@/data/firestore/types/documents";
import { getSessionDoc } from "@/data/firestore/sessions";
import { addUnrankedOption } from "@/features/scheduling/preferences/preferenceGroups";
import { getUseActivityPreferencesOptions } from "@/hooks/activityPreferences/useActivityPreferences";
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

/**
 * Adds the new activity to the block's preferences as unranked. Returns a function that writes it,
 * since a transaction's reads all have to come before its writes.
 */
async function prepareActivityPreferences(req: CreateActivityRequest, type: SchedulingSectionType, transaction: Transaction) {
  const { sessionId, sectionId, blockId } = req;
  const preferences = await getActivityPreferencesDoc(sessionId, sectionId, transaction).catch((error) => {
    // Sections created before preferences existed don't have a document; unranked activities don't need one
    if (isNotFoundError(error)) return null;
    throw error;
  });
  if (!preferences) return async () => {};

  let ownerIds: number[];
  if (type === "BUNK-JAMBO") {
    ownerIds = (await listBunkDocs(sessionId)).docs.map((bunk) => bunk.bunkNum);
  } else {
    const session = await getSessionDoc(sessionId, transaction);
    // Bundle activities are only for campers in their age group
    ownerIds = req.ageGroup ? session.attendeeIds.campers[req.ageGroup] : camperIds(session);
  }
  const blockPreferences = addUnrankedOption(preferences.blocks[blockId], ownerIds, req.programAreaId ?? req.name);
  return () => updateActivityPreferencesDoc(sessionId, sectionId, {
    [`blocks.${blockId}`]: blockPreferences,
  } as unknown as UpdateData<ActivityPreferencesDoc>, transaction);
}

async function createActivity(req: CreateActivityRequest) {
  await runTransaction(db, async (transaction: Transaction) => {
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
      const writePreferences = await prepareActivityPreferences(inputValidationResult.data, sectionSchedule.type, transaction);
      await updateSectionScheduleDoc(sessionId, sectionId, {
        [`blocks.${blockId}.activities.${uuidv4()}`]: {
          camperIds: [],
          staffIds: [],
          adminIds: [],
          ...rest,
        } satisfies BundleActivityWithAssignments
      } as unknown as UpdateData<SectionScheduleDoc>, transaction);
      await writePreferences();
    } else {
      const inputValidationResult = CreateJamboreeActivityRequestSchema.safeParse(req);
      if (!inputValidationResult.success) {
        throw new Error("Invalid input");
      }
      const { sessionId, sectionId, blockId, ...rest } = inputValidationResult.data;
      if (Object.values(sectionSchedule.blocks[blockId].activities).some((act) => act.name === rest.name)) {
        throw new Error("Cannot have multiple activities in the same block with the same name");
      }
      const writePreferences = await prepareActivityPreferences(inputValidationResult.data, sectionSchedule.type, transaction);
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
      await writePreferences();
    }
  })
}

export default function useCreateActivity() {
  return useMutation({
    mutationFn: (req: CreateActivityRequest) => createActivity(req),
    onSuccess: (_data, { sessionId, sectionId }, _result, { client }) => {
      client.invalidateQueries({ queryKey: ['sessions', sessionId, 'sections', sectionId, 'schedule'] });
      client.invalidateQueries({ queryKey: getUseActivityPreferencesOptions({ sessionId, sectionId }).queryKey });
    }
  })
}