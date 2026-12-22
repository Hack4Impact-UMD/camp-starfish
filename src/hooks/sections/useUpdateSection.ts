import { db } from "@/config/firebase";
import { deleteActivityPreferencesDoc, setActivityPreferencesDoc } from "@/data/firestore/activityPreferences";
import { updateSectionDoc } from "@/data/firestore/sections";
import { deletePublishedSectionScheduleDoc, deleteSectionScheduleDoc, setSectionScheduleDoc } from "@/data/firestore/sectionSchedules";
import { SchedulingSectionDoc } from "@/data/firestore/types/documents";
import useNotifications from "@/features/notifications/useNotifications";
import { getEmptyActivityPreferencesDoc, getEmptySectionScheduleDoc } from "@/types/scheduling/schedulingUtils";
import { SectionType } from "@/types/sessions/sessionTypes";
import { useMutation } from "@tanstack/react-query";
import { deleteField, runTransaction, Timestamp, Transaction, UpdateData } from "firebase/firestore";
import { Moment } from "moment";

interface UpdateSectionRequest {
  sessionId: string;
  sectionId: string;
  name?: string;
  startDate?: Moment;
  endDate?: Moment;
  type?: SectionType;
}

async function updateSection(req: UpdateSectionRequest) {
  const { sessionId, sectionId, ...updates } = req;
  switch (updates.type) {
    case "COMMON": {
      await runTransaction(db, async (transaction: Transaction) => {
        await Promise.all([
          updateSectionDoc(sessionId, sectionId, {
            name: updates.name,
            startDate: updates.startDate ? Timestamp.fromDate(updates.startDate.clone().startOf('day').toDate()) : undefined,
            endDate: updates.endDate ? Timestamp.fromDate(updates.endDate.clone().endOf('day').toDate()) : undefined,
            type: "COMMON",
            publishedAt: deleteField()
          }, transaction),
          deleteSectionScheduleDoc(sessionId, sectionId, transaction),
          deletePublishedSectionScheduleDoc(sessionId, sectionId, transaction),
          deleteActivityPreferencesDoc(sessionId, sectionId, transaction)
        ]);
      });
      break;
    }
    case "BUNDLE":
    case "BUNK-JAMBO":
    case "NON-BUNK-JAMBO": {
      const sectionUpdates: UpdateData<SchedulingSectionDoc> = {
        name: updates.name,
        startDate: updates.startDate ? Timestamp.fromDate(updates.startDate.clone().startOf('day').toDate()) : undefined,
        endDate: updates.endDate ? Timestamp.fromDate(updates.endDate.clone().endOf('day').toDate()) : undefined,
        type: updates.type,
        publishedAt: null
      }
      const sectionScheduleDoc = getEmptySectionScheduleDoc(updates.type);
      const activityPreferencesDoc = getEmptyActivityPreferencesDoc();
      await runTransaction(db, async (transaction: Transaction) => {
        await Promise.all([
          updateSectionDoc(sessionId, sectionId, sectionUpdates, transaction),
          setSectionScheduleDoc(sessionId, sectionId, sectionScheduleDoc, transaction),
          // The schedule is reset and the section unpublished, so STAFF must not keep seeing the old published copy
          deletePublishedSectionScheduleDoc(sessionId, sectionId, transaction),
          setActivityPreferencesDoc(sessionId, sectionId, activityPreferencesDoc, transaction)
        ])
      });
      break;
    }
    default: {
      await updateSectionDoc(sessionId, sectionId, {
        name: updates.name,
        startDate: updates.startDate ? Timestamp.fromDate(updates.startDate.clone().startOf('day').toDate()) : undefined,
        endDate: updates.endDate ? Timestamp.fromDate(updates.endDate.clone().endOf('day').toDate()) : undefined,
      });
    }
  }
}

export default function useUpdateSection() {
  const { error } = useNotifications();
  return useMutation({
    mutationFn: (req: UpdateSectionRequest) => updateSection(req),
    onSuccess: (_data, { sessionId }, _result, { client }) =>
      // Covers the section lists as well as the section itself and everything under it.
      // Returned so the modal closes once they're loaded, and reopening it starts from the new values.
      client.invalidateQueries({ queryKey: ['sessions', sessionId, 'sections'] }),
    onError: (err) => error(`Failed to update section: ${err.message}`),
  });
}