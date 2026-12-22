import { db } from "@/config/firebase";
import { setActivityPreferencesDoc } from "@/data/firestore/activityPreferences";
import { createSectionDoc } from "@/data/firestore/sections";
import { setSectionScheduleDoc } from "@/data/firestore/sectionSchedules";
import { getSessionDoc } from "@/data/firestore/sessions";
import useNotifications from "@/features/notifications/useNotifications";
import { sessionQueryOptions } from "@/hooks/sessions/useSession";
import { getEmptyActivityPreferencesDoc, getEmptySectionScheduleDoc } from "@/types/scheduling/schedulingUtils";
import { SectionType } from "@/types/sessions/sessionTypes";
import { isDayInRange } from "@/utils/timeUtils";
import { useMutation } from "@tanstack/react-query";
import { runTransaction, Timestamp, Transaction } from "firebase/firestore";
import { Moment } from "moment";

interface CreateSectionRequest {
  sessionId: string;
  name: string;
  startDate: Moment;
  endDate: Moment;
  type: SectionType;
}

async function createSection(req: CreateSectionRequest) {
  const { sessionId, name, startDate, endDate, type } = req;
  await runTransaction(db, async (transaction: Transaction) => {
    // Read from Firestore instead of the cache, which may be missing changes other ADMINs made
    const session = await getSessionDoc(sessionId, transaction);
    if (![startDate, endDate].every((day) => isDayInRange(day, [session.startDate, session.endDate]))) {
      throw new Error("The section's dates must be within the session. Reopen the form to see the session's current dates");
    }

    const section = {
      name,
      startDate: Timestamp.fromDate(startDate.clone().startOf('day').toDate()),
      endDate: Timestamp.fromDate(endDate.clone().endOf('day').toDate()),
    };
    if (type === "COMMON") {
      await createSectionDoc(sessionId, { ...section, type }, transaction);
      return;
    }
    const sectionId = await createSectionDoc(sessionId, { ...section, type, publishedAt: null }, transaction);
    await Promise.all([
      setSectionScheduleDoc(sessionId, sectionId, getEmptySectionScheduleDoc(type), transaction),
      setActivityPreferencesDoc(sessionId, sectionId, getEmptyActivityPreferencesDoc(), transaction),
    ]);
  });
}

export default function useCreateSection() {
  const { error } = useNotifications();
  return useMutation({
    mutationFn: (req: CreateSectionRequest) => createSection(req),
    onSuccess: (_data, { sessionId }, _result, { client }) => {
      client.invalidateQueries({ queryKey: ['sessions', sessionId, 'sections'] });
    },
    onError: (err, { sessionId }, _result, { client }) => {
      error(`Failed to create section: ${err.message}`);
      // So reopening the form offers the session's latest dates
      void client.invalidateQueries({ queryKey: sessionQueryOptions(sessionId).queryKey, exact: true });
    },
  });
}