import { db } from "@/config/firebase";
import { setActivityPreferencesDoc } from "@/data/firestore/activityPreferences";
import { createSectionDoc } from "@/data/firestore/sections";
import { setSectionScheduleDoc } from "@/data/firestore/sectionSchedules";
import useNotifications from "@/features/notifications/useNotifications";
import { getEmptyActivityPreferencesDoc, getEmptySectionScheduleDoc } from "@/types/scheduling/schedulingUtils";
import { SectionType } from "@/types/sessions/sessionTypes";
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
  const { sessionId, ...rest } = req;
  if (rest.type === "COMMON") {
    await createSectionDoc(sessionId, {
      name: rest.name,
      startDate: Timestamp.fromDate(rest.startDate.clone().startOf('day').toDate()),
      endDate: Timestamp.fromDate(rest.endDate.clone().endOf('day').toDate()),
      type: rest.type,
    });
    return;
  }

  const sectionScheduleDoc = getEmptySectionScheduleDoc(rest.type);
  const activityPreferencesDoc = getEmptyActivityPreferencesDoc();
  await runTransaction(db, async (transaction: Transaction) => {
    const sectionId = await createSectionDoc(sessionId, {
      name: rest.name,
      startDate: Timestamp.fromDate(rest.startDate.clone().startOf('day').toDate()),
      endDate: Timestamp.fromDate(rest.endDate.clone().endOf('day').toDate()),
      type: rest.type,
      publishedAt: null,
    }, transaction);
    await Promise.all([
      setSectionScheduleDoc(sessionId, sectionId, sectionScheduleDoc, transaction),
      setActivityPreferencesDoc(sessionId, sectionId, activityPreferencesDoc, transaction),
    ]);
  })
}

export default function useCreateSection() {
  const { error } = useNotifications();
  return useMutation({
    mutationFn: (req: CreateSectionRequest) => createSection(req),
    onSuccess: (_data, { sessionId }, _result, { client }) => {
      client.invalidateQueries({ queryKey: ['sessions', sessionId, 'sections'] });
    },
    onError: (err) => error(`Failed to create section: ${err.message}`),
  });
}