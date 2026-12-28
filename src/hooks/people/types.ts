import { COUNSELOR_ROLES, GENDERS } from "@/types/people/personUtils";
import z from "zod";

/** Emails are stored lowercase, so the same address always matches however it was typed. */
export const EmailSchema = z.string().trim().toLowerCase().pipe(z.email());

const OptionalNameSchema = z.string().trim().optional().transform(name => name || undefined);

export const NameSchema = z.object({
  firstName: z.string().trim().min(1),
  preferredName: OptionalNameSchema,
  middleName: OptionalNameSchema,
  lastName: z.string().trim().min(1),
});

export const GenderSchema = z.enum(GENDERS);

/** Only the fields that are sent are changed. Campers have no email, and their role can't change. */
export const UpdatePersonRequestSchema = z.object({
  personId: z.number().int().positive(),
  name: NameSchema.optional(),
  gender: GenderSchema.optional(),
  dateOfBirth: z.iso.datetime().optional(),
  email: EmailSchema.optional(),
  role: z.enum(COUNSELOR_ROLES).optional(),
});

export type UpdatePersonRequest = z.input<typeof UpdatePersonRequestSchema>;

/** People in the CSV who weren't created because their ID is already in use. */
export interface ProcessPeopleCsvResponse {
  skippedIds: number[];
}
