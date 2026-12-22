import { listSectionDocs } from "@/data/firestore/sections";
import { getSessionDoc, updateSessionDoc } from "@/data/firestore/sessions";
import useNotifications from "@/features/notifications/useNotifications";
import { Section } from "@/types/sessions/sessionTypes";
import { isDayInRange } from "@/utils/timeUtils";
import { useMutation } from "@tanstack/react-query";
import { Timestamp } from "firebase/firestore";
import { Moment } from "moment";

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
  if (startDate || endDate) {
    // Read from Firestore instead of the cache, which may be missing changes other ADMINs made
    const [session, { docs }] = await Promise.all([
      getSessionDoc(sessionId),
      listSectionDocs(sessionId, { orderBy: [{ fieldPath: "startDate", direction: "asc" }] }),
    ]);
    const currentRange: [Moment, Moment] = [session.startDate, session.endDate];
    const newRange: [Moment, Moment] = [startDate ?? session.startDate, endDate ?? session.endDate];
    if (newRange[0].isAfter(newRange[1], "day")) throw new Error("The session would end before it starts. Reload the page to see its current dates");
    // Days that are already outside don't block the change, since the calendar can't show them to be fixed
    const isMovedOutside = (day: Moment) => isDayInRange(day, currentRange) && !isDayInRange(day, newRange);
    const sectionsOutside = [...docs].filter((section) => isMovedOutside(section.startDate) || isMovedOutside(section.endDate));
    if (sectionsOutside.length > 0) throw new SectionsOutsideSessionError(sectionsOutside);
  }
  await updateSessionDoc(sessionId, {
    name,
    // Same day boundaries as useCreateSession
    startDate: startDate ? Timestamp.fromDate(startDate.clone().startOf('day').toDate()) : undefined,
    endDate: endDate ? Timestamp.fromDate(endDate.clone().endOf('day').toDate()) : undefined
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
