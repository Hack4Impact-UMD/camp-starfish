import { AGE_GROUPS } from "@/types/sessions/sessionTypes";
import { UUIDV4Schema } from "@/types/utils/idTypes";
import z from "zod";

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