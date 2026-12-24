import { AGE_GROUPS } from "@/types/sessions/sessionTypes";
import z from "zod";

export const UpdateProgramAreaSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1, "Name is required").max(50, "Name must be 50 characters or less"),
  description: z.string().trim().max(200, "Description must be 200 characters or less"),
  ageGroups: z.array(z.enum(AGE_GROUPS)).min(1, "Select at least one age group"),
});

export const CreateProgramAreaSchema = UpdateProgramAreaSchema.extend({
  // The code is the document ID and is shown on schedules, so it's kept short and uppercase
  id: z.string().trim().toUpperCase()
    .min(1, "Code is required")
    .max(6, "Code must be 6 characters or less")
    .regex(/^[A-Z0-9&-]*$/, "Code can only contain letters, numbers, & and -"),
});

export type ProgramAreaFormData = z.infer<typeof UpdateProgramAreaSchema>;
