import { EmailSchema, GenderSchema } from "@/hooks/people/types";
import { ALL_ROLES } from "@/types/people/personUtils";
import z from "zod";

export const PersonFormSchema = z.object({
  firstName: z.string().trim().min(1, "First name is required"),
  middleName: z.string(),
  lastName: z.string().trim().min(1, "Last name is required"),
  preferredName: z.string(),
  gender: GenderSchema,
  /** YYYY-MM-DD */
  dateOfBirth: z.string().min(1, "Date of birth is required"),
  /** Empty for campers, who have none */
  email: z.string(),
  role: z.enum(ALL_ROLES),
}).refine(({ role, email }) => role === "CAMPER" || EmailSchema.safeParse(email).success, {
  path: ["email"],
  message: "Enter a valid email address",
});

export type PersonFormData = z.infer<typeof PersonFormSchema>;
