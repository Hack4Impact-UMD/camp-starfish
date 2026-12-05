import { updateSectionDoc } from "@/data/firestore/sections";
import { deletePublishedSectionScheduleDoc } from "@/data/firestore/sectionSchedules";
import { useMutation } from "@tanstack/react-query";
import { deleteField, writeBatch } from "firebase/firestore";
import { db } from "@/config/firebase";
import { sectionQueryOptions } from "@/hooks/sections/useSection";
import { sectionScheduleQueryOptions } from "@/hooks/schedules/useSectionSchedule";

export async function unpublishSectionSchedule(sessionId: string, sectionId: string): Promise<void> {
  const batch = writeBatch(db);
  await updateSectionDoc(sessionId, sectionId, { publishedAt: deleteField() }, batch);
  await deletePublishedSectionScheduleDoc(sessionId, sectionId, batch);
  await batch.commit();
}

interface UnpublishSectionSecheduleParams {
  sessionId: string;
  sectionId: string;
}

export function useUnpublishSectionSchedule() {
  return useMutation({
    mutationFn: ({ sessionId, sectionId }: UnpublishSectionSecheduleParams) => unpublishSectionSchedule(sessionId, sectionId),
    onSuccess: (_data, { sessionId, sectionId }, _onMutateResult, { client }) => Promise.all([
      client.invalidateQueries({ queryKey: sectionQueryOptions(sessionId, sectionId).queryKey, exact: true }),
      client.removeQueries({ queryKey: sectionScheduleQueryOptions(sessionId, sectionId, "published").queryKey, exact: true }),
    ]),
  })
}
