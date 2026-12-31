import { db } from "@/config/firebase";
import { getSectionDoc, updateSectionDoc } from "@/data/firestore/sections";
import { getSessionDoc } from "@/data/firestore/sessions";
import { isDayInRange } from "@/utils/timeUtils";
import { useMutation } from "@tanstack/react-query";
import { runTransaction, Timestamp, Transaction } from "firebase/firestore";
import moment, { isMoment, Moment } from "moment";
import z from "zod";

const UpdateSectionRequestSchema = z.object({
  sessionId: z.uuidv4(),
  sectionId: z.uuidv4(),
  name: z.string().min(1).optional(),
  startDate: z.preprocess(val => isMoment(val) ? val.toDate() : null, z.date()).transform(val => moment(val)).optional(),
  endDate: z.preprocess(val => isMoment(val) ? val.toDate() : null, z.date()).transform(val => moment(val)).optional()
}).refine((val) => {
  return !(val.startDate && val.endDate && val.startDate.isAfter(val.endDate, 'day'))
}, "Start date must be before end date.");
type UpdateSectionRequest = z.infer<typeof UpdateSectionRequestSchema>;

async function updateSection(req: UpdateSectionRequest) {
  const valResult = UpdateSectionRequestSchema.safeParse(req);
  if (!valResult.success) { throw new Error("Invalid input"); }
  const { sessionId, sectionId, name, startDate, endDate } = req;
  await runTransaction(db, async (transaction: Transaction) => {
    if ((startDate && !endDate) || (!startDate && endDate)) {
      const section = await getSectionDoc(sessionId, sectionId, transaction);
      if (startDate && startDate.isAfter(section.endDate, 'day')) {
        throw new Error("The provided start date is after the section's end date.");
      } else if (endDate && section.startDate.isAfter(endDate, 'day')) {
        throw new Error("The provided end date is before the section's start date.");
      }
    }

    if (startDate || endDate) {
      const session = await getSessionDoc(sessionId, transaction);
      const isInSession = (day: Moment) => isDayInRange(day, [session.startDate, session.endDate]);
      if (startDate && !isInSession(startDate)) {
        throw new Error("Section start date must be within the parent session's date range.");
      }
      if (endDate && !isInSession(endDate)) {
        throw new Error("Section end date must be within the parent session's date range.");
      }
    }

    await updateSectionDoc(sessionId, sectionId, {
      name,
      startDate: startDate ? Timestamp.fromDate(startDate.clone().startOf('day').toDate()) : undefined,
      endDate: endDate ? Timestamp.fromDate(endDate.clone().endOf('day').toDate()) : undefined,
    }, transaction);
  });
}

export default function useUpdateSection() {
  return useMutation({
    mutationFn: (req: UpdateSectionRequest) => updateSection(req),
    onSuccess: (_data, { sessionId }, _result, { client }) => {
      return client.invalidateQueries({ queryKey: ['sessions', sessionId, 'sections'] });
    }
  });
}