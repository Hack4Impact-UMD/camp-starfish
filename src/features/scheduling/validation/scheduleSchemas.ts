import { z } from "zod";
import { isMoment, Moment } from "moment";
import { AGE_GROUPS } from "@/types/sessions/sessionTypes";
import { UUIDV4Schema } from "@/types/utils/idTypes";

const personIds = z.array(z.number().int());
const baseActivity = {
  name: z.string(),
  description: z.string(),
};
const individual = { camperIds: personIds, staffIds: personIds, adminIds: personIds };
const individualActivity = z.object({ ...baseActivity, ...individual });
const bundleActivity = z.object({
  ...baseActivity,
  ...individual,
  programAreaId: z.string(),
  ageGroup: z.enum(AGE_GROUPS),
});
const bunkActivity = z.object({
  ...baseActivity,
  bunkIds: z.array(UUIDV4Schema),
  adminIds: personIds,
});
const block = <T extends z.ZodType>(activity: T) =>
  z.object({
    startTime: z.custom<Moment>((value) => isMoment(value) && value.isValid(), "Expected a valid Moment date"),
    endTime: z.custom<Moment>((value) => isMoment(value) && value.isValid(), "Expected a valid Moment date"),
    activities: z.record(z.string(), activity),
    periodsOff: personIds,
  });
const baseSchedule = {
  sessionId: z.string(),
  sectionId: z.string(),
  alternatePeriodsOff: z.record(z.string(), personIds),
};
const blocks = <T extends z.ZodType>(activity: T) =>
  z
    .record(z.string(), block(activity))
    .refine((value) => Object.keys(value).length > 0, "A section schedule must contain at least one block");

export const sectionScheduleSchema = z.discriminatedUnion("type", [ z.object({
  ...baseSchedule,
  type: z.literal("BUNDLE"),
  blocks: blocks(bundleActivity),
}), z.object({
  ...baseSchedule,
  type: z.literal("BUNK-JAMBO"),
  blocks: blocks(bunkActivity),
}), z.object({
  ...baseSchedule,
  type: z.literal("NON-BUNK-JAMBO"),
  blocks: blocks(individualActivity),
}), ]);

export const nightScheduleSchema = z.object({
  sessionId: z.string(),
  date: z.custom<Moment>((value) => isMoment(value) && value.isValid(), "Expected a valid Moment date"),
  bunks: z.record(UUIDV4Schema, z.object({
    "COUNSELOR-ON-DUTY": personIds,
    "NIGHT-BUNK-DUTY": personIds,
    ROVER: personIds,
  })),
});
