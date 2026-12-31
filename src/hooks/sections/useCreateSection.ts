import { db } from "@/config/firebase";
import { setActivityPreferencesDoc } from "@/data/firestore/activityPreferences";
import { setSectionDoc } from "@/data/firestore/sections";
import { setSectionScheduleDoc } from "@/data/firestore/sectionSchedules";
import { getSessionDoc } from "@/data/firestore/sessions";
import useNotifications from "@/features/notifications/useNotifications";
import { getEmptyActivityPreferencesDoc, getEmptySectionScheduleDoc } from "@/types/scheduling/schedulingUtils";
import { SectionType } from "@/types/sessions/sessionTypes";
import { uuidv4 } from "@/types/utils/idTypes";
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
  const sectionId = uuidv4();
  await runTransaction(db, async (transaction: Transaction) => {
    const session = await getSessionDoc(sessionId, transaction);
    if (![startDate, endDate].every((day) => isDayInRange(day, [session.startDate, session.endDate]))) {
      throw new Error("The section's dates must be within the session. Reopen the form to see the session's current dates");
    }

    if (type === "COMMON") {
      await setSectionDoc(sessionId, sectionId, {
        name,
        startDate: Timestamp.fromDate(startDate.clone().startOf('day').toDate()),
        endDate: Timestamp.fromDate(endDate.clone().endOf('day').toDate()),
        type,
      });
      return;
    }

    await Promise.all([
      setSectionDoc(sessionId, sectionId, {
        name,
        startDate: Timestamp.fromDate(startDate.clone().startOf('day').toDate()),
        endDate: Timestamp.fromDate(endDate.clone().endOf('day').toDate()),
        type,
        publishedAt: null
      }),
      setSectionScheduleDoc(sessionId, sectionId, getEmptySectionScheduleDoc(type), transaction),
      setActivityPreferencesDoc(sessionId, sectionId, getEmptyActivityPreferencesDoc(type), transaction),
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
    onError: (err) => {
      error(`Failed to create section: ${err.message}`);
    },
  });
}