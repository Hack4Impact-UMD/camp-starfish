import { UUIDV4Schema } from "@/types/utils/idTypes";
import z from "zod";

export const ActivityPreferencesFormValueSchema = z.union([
  z.number().int().min(1),
  z.string().length(0),
]);

const IndividualAssignmentsActivityPreferencesFormKeySchema = z.templateLiteral(
  [z.number().int().min(0), "_", UUIDV4Schema],
);
export type IndividualAssignmentsActivityPreferencesFormKey = z.infer<
  typeof IndividualAssignmentsActivityPreferencesFormKeySchema
>;
export const IndividualAssignmentsActivityPreferencesFormDataSchema = z.record(
  IndividualAssignmentsActivityPreferencesFormKeySchema,
  ActivityPreferencesFormValueSchema,
);

const BunkAssignmentsActivityPreferencesFormKeySchema = z.templateLiteral([
  UUIDV4Schema,
  "_",
  UUIDV4Schema,
]);
export type BunkAssignmentsActivityPreferencesFormKey = z.infer<
  typeof BunkAssignmentsActivityPreferencesFormKeySchema
>;
export const BunkAssignmentsActivityPreferencesFormDataSchema = z.record(
  BunkAssignmentsActivityPreferencesFormKeySchema,
  ActivityPreferencesFormValueSchema,
);