import { deleteSectionDoc } from "@/data/firestore/sections";
import { deletePublishedSectionScheduleDoc, deleteSectionScheduleDoc } from "@/data/firestore/sectionSchedules";
import { deleteActivityPreferencesDoc } from "@/data/firestore/activityPreferences";
import { db } from "@/config/firebase";
import useNotifications from "@/features/notifications/useNotifications";
import { useMutation } from "@tanstack/react-query";
import { writeBatch } from "firebase/firestore";

interface DeleteSectionRequest {
  sessionId: string;
  sectionId: string;
}

/** Deletes the section together with its subcollection docs, which Firestore doesn't delete along with it. */
async function deleteSection(req: DeleteSectionRequest) {
  const { sessionId, sectionId } = req;
  const batch = writeBatch(db);
  await deleteSectionScheduleDoc(sessionId, sectionId, batch);
  await deletePublishedSectionScheduleDoc(sessionId, sectionId, batch);
  await deleteActivityPreferencesDoc(sessionId, sectionId, batch);
  await deleteSectionDoc(sectionId, sessionId, batch);
  await batch.commit();
}

export default function useDeleteSection() {
  const { error } = useNotifications();
  return useMutation({
    mutationFn: (req : DeleteSectionRequest) => deleteSection(req),
    onSuccess: async (_data, { sessionId, sectionId }, _result, { client }) => {
      // Skip the deleted section's own queries, since refetching them would only fail
      await client.invalidateQueries({
        queryKey: ['sessions', sessionId, 'sections'],
        predicate: (query) => query.queryKey[3] !== sectionId,
      });
      client.removeQueries({ queryKey: ['sessions', sessionId, 'sections', sectionId] });
    },
    onError: (err) => error(`Failed to delete section: ${err.message}`),
  });
}
