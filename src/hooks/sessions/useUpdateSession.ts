import { listSectionDocs } from "@/data/firestore/sections";
import { updateSessionDoc } from "@/data/firestore/sessions";
import useNotifications from "@/features/notifications/useNotifications";
import { Section } from "@/types/sessions/sessionTypes";
import { isDayInRange } from "@/utils/timeUtils";
import { useMutation } from "@tanstack/react-query";
import { Timestamp } from "firebase/firestore";
import { Moment } from "moment";

interface UpdateSessionRequest {
  sessionId: string;
  name?: string;
  /** Changed together, so the sections can be checked against the whole new range. */
  dates?: { startDate: Moment; endDate: Moment };
}

/** Thrown when the new dates would leave sections outside the session, so nothing was saved. */
export class SectionsOutsideSessionError extends Error {
  constructor(public sections: Section[]) {
    super(`These sections fall outside the new dates: ${sections.map((section) => section.name).join(", ")}`);
    this.name = "SectionsOutsideSessionError";
  }
}

async function updateSession(req: UpdateSessionRequest) {
  const { sessionId, name, dates } = req;
  if (dates) {
    // Read from Firestore instead of the cache, which may be missing sections other ADMINs added
    const { docs } = await listSectionDocs(sessionId, { orderBy: [{ fieldPath: "startDate", direction: "asc" }] });
    const range: [Moment, Moment] = [dates.startDate, dates.endDate];
    const sectionsOutside = [...docs].filter((section) => !isDayInRange(section.startDate, range) || !isDayInRange(section.endDate, range));
    if (sectionsOutside.length > 0) throw new SectionsOutsideSessionError(sectionsOutside);
  }
  await updateSessionDoc(sessionId, {
    name,
    // Same day boundaries as useCreateSession
    startDate: dates ? Timestamp.fromDate(dates.startDate.clone().startOf('day').toDate()) : undefined,
    endDate: dates ? Timestamp.fromDate(dates.endDate.clone().endOf('day').toDate()) : undefined
  });
}

export default function useUpdateSession() {
  const { error } = useNotifications();
  return useMutation({
    mutationFn: (req: UpdateSessionRequest) => updateSession(req),
    onSuccess: (_data, _vars, _result, { client }) => {
      client.invalidateQueries({ queryKey: ['sessions'] });
    },
    onError: (err) => error(`Failed to update session: ${err.message}`),
  });
}
