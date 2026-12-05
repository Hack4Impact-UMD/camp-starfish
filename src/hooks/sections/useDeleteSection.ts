import { deleteSectionDoc } from "@/data/firestore/sections";
import { deletePublishedSectionScheduleDoc, deleteSectionScheduleDoc } from "@/data/firestore/sectionSchedules";
import { deleteActivityPreferencesDoc } from "@/data/firestore/activityPreferences";
import { db } from "@/config/firebase";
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
  return useMutation({
    mutationFn: (req : DeleteSectionRequest) => deleteSection(req),
    // Refetch the session's sections (and drop the deleted section's cached queries) so it disappears from the UI
    onSuccess: (_data, { sessionId }, _result, { client }) =>
      client.invalidateQueries({ queryKey: ['sessions', sessionId, 'sections'] }),
  });
}
