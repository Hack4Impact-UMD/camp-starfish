import { UUIDV4Schema } from "@/types/utils/idTypes";
import { AGE_GROUPS, SWIM_LEVELS } from "@/types/sessions/sessionTypes";
import z from "zod";

const CreateCamperAttendeeRequestSchema = z.object({
  attendeeId: z.number().min(1),
  role: z.literal("CAMPER"),
  ageGroup: z.enum(AGE_GROUPS),
  bunkId: UUIDV4Schema,
})

const CreateStaffAttendeeRequestSchema = z.object({
  attendeeId: z.number().min(1),
  role: z.literal("STAFF"),
  bunkId: UUIDV4Schema,
  isLeadBunkCounselor: z.boolean()
});

const CreateAdminAttendeeRequestSchema = z.object({
  attendeeId: z.number().min(1),
  role: z.literal("ADMIN")
});

const CreateAttendeeRequestSchema = z.union([CreateCamperAttendeeRequestSchema, CreateStaffAttendeeRequestSchema, CreateAdminAttendeeRequestSchema]);

export const CreateAttendeesRequestSchema = z.object({
  sessionId: z.uuid(),
  attendees: z.array(CreateAttendeeRequestSchema).min(1),
})

export const RemoveAttendeeRequestSchema = z.object({
  sessionId: z.uuid(),
  attendeeId: z.number().int().min(1),
});

export const UpdateCamperAttendeeRequestSchema = z.object({
  sessionId: z.uuid(),
  attendeeId: z.number().int().min(1),
  role: z.literal("CAMPER"),
  ageGroup: z.enum(AGE_GROUPS),
  bunkId: UUIDV4Schema,
  level: z.literal(SWIM_LEVELS),
});

export const UpdateStaffAttendeeRequestSchema = z.object({
  sessionId: z.uuid(),
  attendeeId: z.number().int().min(1),
  role: z.literal("STAFF"),
  bunkId: UUIDV4Schema,
  isLeadBunkCounselor: z.boolean(),
});

// ADMIN attendees have no bunk, age group or level, so there's nothing to update
export const UpdateAttendeeRequestSchema = z.discriminatedUnion("role", [UpdateCamperAttendeeRequestSchema, UpdateStaffAttendeeRequestSchema]);

export type CreateCamperAttendeeRequest = z.infer<typeof CreateCamperAttendeeRequestSchema>;
export type CreateStaffAttendeeRequest = z.infer<typeof CreateStaffAttendeeRequestSchema>;
export type CreateAdminAttendeeRequest = z.infer<typeof CreateAdminAttendeeRequestSchema>;
export type CreateAttendeeRequest = z.infer<typeof CreateAttendeeRequestSchema>;
export type CreateAttendeesRequest = z.infer<typeof CreateAttendeesRequestSchema>;
export type RemoveAttendeeRequest = z.infer<typeof RemoveAttendeeRequestSchema>;
export type UpdateCamperAttendeeRequest = z.infer<typeof UpdateCamperAttendeeRequestSchema>;
export type UpdateStaffAttendeeRequest = z.infer<typeof UpdateStaffAttendeeRequestSchema>;
export type UpdateAttendeeRequest = z.infer<typeof UpdateAttendeeRequestSchema>;
