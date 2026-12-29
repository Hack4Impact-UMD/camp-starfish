import z from "zod";

export const PostFormSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(50, "Name must be 50 characters or less"),
  description: z.string().trim().max(200, "Description must be 200 characters or less"),
  requiresAdminSupervision: z.boolean(),
});

export type PostFormData = z.infer<typeof PostFormSchema>;
