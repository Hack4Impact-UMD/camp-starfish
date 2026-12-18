import { TimeOnlyMomentSchema } from "@/utils/timeUtils";
import z from "zod";

export const CreateBlockRequestSchema = z.object({
  sessionId: z.string(),
  sectionId: z.string(),
  startTime: TimeOnlyMomentSchema,
  endTime: TimeOnlyMomentSchema
}).refine((req) => req.endTime.isAfter(req.startTime), {
  error: "End time must be after start time"
});export type CreateBlockRequest = z.infer<typeof CreateBlockRequestSchema>;
