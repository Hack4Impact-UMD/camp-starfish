import { db } from "@/config/firebase";
import { deleteActivityPreferencesDoc, setActivityPreferencesDoc } from "@/data/firestore/activityPreferences";
import { getSectionDoc, updateSectionDoc } from "@/data/firestore/sections";
import { deletePublishedSectionScheduleDoc, deleteSectionScheduleDoc, setSectionScheduleDoc } from "@/data/firestore/sectionSchedules";
import { getSessionDoc } from "@/data/firestore/sessions";
import useNotifications from "@/features/notifications/useNotifications";
import { sessionQueryOptions } from "@/hooks/sessions/useSession";
import { getEmptyActivityPreferencesDoc, getEmptySectionScheduleDoc } from "@/types/scheduling/schedulingUtils";
import { SectionType } from "@/types/sessions/sessionTypes";
import { isDayInRange } from "@/utils/timeUtils";
import { useMutation } from "@tanstack/react-query";
import { deleteField, runTransaction, Timestamp, Transaction } from "firebase/firestore";
import { Moment } from "moment";

interface UpdateSectionRequest {
  sessionId: string;
  sectionId: string;
  name?: string;
  startDate?: Moment;
  endDate?: Moment;
  type?: SectionType;
  /** The section's type when the form opened. Changing the type resets the section, so it fails if someone else changed it since. */
  expectedType: SectionType;
}

async function updateSection(req: UpdateSectionRequest) {
  const { sessionId, sectionId, name, startDate, endDate, type, expectedType } = req;
  await runTransaction(db, async (transaction: Transaction) => {
    const section = await getSectionDoc(sessionId, sectionId, transaction);
    // If someone else already changed it to this type, resetting it again would delete what they've added since
    const isTypeChange = type !== undefined && type !== section.type;
    if (isTypeChange && section.type !== expectedType) {
      throw new Error("Someone else changed this section's type. Reopen it to see the latest version");
    }

    if (startDate || endDate) {
      if ((startDate ?? section.startDate).isAfter(endDate ?? section.endDate, "day")) {
        throw new Error("The section would end before it starts. Reopen it to see its current dates");
      }
      const session = await getSessionDoc(sessionId, transaction);
      // Only checks the dates being changed, so a section that's partly outside can be fixed one date at a time
      const isOutsideSession = (day?: Moment) => !!day && !isDayInRange(day, [session.startDate, session.endDate]);
      if (isOutsideSession(startDate) || isOutsideSession(endDate)) {
        throw new Error("The section's dates must be within the session. Reopen it to see the session's current dates");
      }
    }

    const sectionUpdates = {
      name,
      startDate: startDate ? Timestamp.fromDate(startDate.clone().startOf('day').toDate()) : undefined,
      endDate: endDate ? Timestamp.fromDate(endDate.clone().endOf('day').toDate()) : undefined,
    };
    if (!isTypeChange) {
      await updateSectionDoc(sessionId, sectionId, sectionUpdates, transaction);
    } else if (type === "COMMON") {
      await Promise.all([
        updateSectionDoc(sessionId, sectionId, { ...sectionUpdates, type, publishedAt: deleteField() }, transaction),
        deleteSectionScheduleDoc(sessionId, sectionId, transaction),
        deletePublishedSectionScheduleDoc(sessionId, sectionId, transaction),
        deleteActivityPreferencesDoc(sessionId, sectionId, transaction)
      ]);
    } else {
      await Promise.all([
        updateSectionDoc(sessionId, sectionId, { ...sectionUpdates, type, publishedAt: null }, transaction),
        setSectionScheduleDoc(sessionId, sectionId, getEmptySectionScheduleDoc(type), transaction),
        // The schedule is reset and the section unpublished, so STAFF must not keep seeing the old published copy
        deletePublishedSectionScheduleDoc(sessionId, sectionId, transaction),
        setActivityPreferencesDoc(sessionId, sectionId, getEmptyActivityPreferencesDoc(type), transaction)
      ]);
    }
  });
}

export default function useUpdateSection() {
  const { error } = useNotifications();
  return useMutation({
    mutationFn: (req: UpdateSectionRequest) => updateSection(req),
    onSuccess: (_data, { sessionId, sectionId, type }, _result, { client }) => {
      if (type) {
        // Everything under the section (longer keys than its own) was reset, so the old data isn't shown while it's refetched
        const sectionKey = ['sessions', sessionId, 'sections', sectionId];
        client.removeQueries({ queryKey: sectionKey, predicate: (query) => query.queryKey.length > sectionKey.length });
      }
      // Covers the section lists as well as the section itself and everything under it.
      // Returned so the modal closes once they're loaded, and reopening it starts from the new values.
      return client.invalidateQueries({ queryKey: ['sessions', sessionId, 'sections'] });
    },
    onError: (err, { sessionId }, _result, { client }) => {
      error(`Failed to update section: ${err.message}`);
      // So reopening the form starts from the latest dates and type
      void client.invalidateQueries({ queryKey: sessionQueryOptions(sessionId).queryKey, exact: true });
      void client.invalidateQueries({ queryKey: ['sessions', sessionId, 'sections'] });
    },
  });
}