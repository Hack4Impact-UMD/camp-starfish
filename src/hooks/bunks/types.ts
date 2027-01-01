import z from "zod";

export const CreateBunkRequestSchema = z.object({
  sessionId: z.uuid(),
  bunkNum: z.number().int().min(1),
});
export type CreateBunkRequest = z.infer<typeof CreateBunkRequestSchema>;
