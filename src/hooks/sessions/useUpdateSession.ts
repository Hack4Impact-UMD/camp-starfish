import { db } from "@/config/firebase";
import { isNotFoundError } from "@/data/firestore/firestoreClientOperations";
import { listSectionDocs } from "@/data/firestore/sections";
import { getSessionDoc, updateSessionDoc } from "@/data/firestore/sessions";
import useNotifications from "@/features/notifications/useNotifications";
import { Section } from "@/types/sessions/sessionTypes";
import { isDayInRange } from "@/utils/timeUtils";
import { useMutation } from "@tanstack/react-query";
import { runTransaction, Timestamp, Transaction } from "firebase/firestore";
import moment, { Moment } from "moment";

interface UpdateSessionRequest {
  sessionId: string;
  name?: string;
  startDate?: Moment;
  endDate?: Moment;
}

/** Thrown when the new dates would leave sections outside the session, so nothing was saved. */
export class SectionsOutsideSessionError extends Error {
  constructor(public sections: Section[]) {
    super(`These sections fall outside the new dates: ${sections.map((section) => section.name).join(", ")}`);
    this.name = "SectionsOutsideSessionError";
  }
}

async function updateSession(req: UpdateSessionRequest) {
  const { sessionId, name, startDate, endDate } = req;
  // Listed outside the transaction, which can only read single documents
  const sections = startDate || endDate
    ? (await listSectionDocs(sessionId, { orderBy: [{ fieldPath: "startDate", direction: "asc" }] })).docs
    : [];
  await runTransaction(db, async (transaction: Transaction) => {
    // Read from Firestore instead of the cache, which may be missing changes other ADMINs made
    const session = await getSessionDoc(sessionId, transaction).catch((err) => {
      throw isNotFoundError(err) ? new Error("This session was deleted.") : err;
    });
    if (startDate || endDate) {
      const newRange: [Moment, Moment] = [startDate ?? session.startDate, endDate ?? session.endDate];
      if (newRange[0].isAfter(newRange[1], "day")) throw new Error("The session would end before it starts. Reload the page to see its current dates");
      // Days that are already outside don't block the change, since the calendar can't show them to be fixed
      const isMovedOutside = (section: Section) => {
        const firstDay = moment.max(section.startDate, session.startDate);
        const lastDay = moment.min(section.endDate, session.endDate);
        return !firstDay.isAfter(lastDay, "day") && !(isDayInRange(firstDay, newRange) && isDayInRange(lastDay, newRange));
      };
      const sectionsOutside = sections.filter(isMovedOutside);
      if (sectionsOutside.length > 0) throw new SectionsOutsideSessionError(sectionsOutside);
    }
    await updateSessionDoc(sessionId, {
      name,
      // Same day boundaries as useCreateSession
      startDate: startDate ? Timestamp.fromDate(startDate.clone().startOf('day').toDate()) : undefined,
      endDate: endDate ? Timestamp.fromDate(endDate.clone().endOf('day').toDate()) : undefined
    }, transaction);
  });
}

export default function useUpdateSession() {
  const { error } = useNotifications();
  return useMutation({
    mutationFn: (req: UpdateSessionRequest) => updateSession(req),
    onSuccess: (_data, _vars, _result, { client }) =>
      // Returned so the modal closes once the new dates are loaded
      client.invalidateQueries({ queryKey: ['sessions'] }),
    onError: (err) => error(`Failed to update session: ${err.message}`),
  });
}
