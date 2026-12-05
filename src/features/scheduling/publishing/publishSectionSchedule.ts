import { updateSectionDoc } from "@/data/firestore/sections";
import { copySectionScheduleToPublished } from "@/data/firestore/sectionSchedules";
import { useMutation } from "@tanstack/react-query";
import { runTransaction, Timestamp } from "firebase/firestore";
import { db } from "@/config/firebase";
import { sectionQueryOptions } from "@/hooks/sections/useSection";
import { sectionScheduleQueryOptions } from "@/hooks/schedules/useSectionSchedule";

/**
 * Publishes the saved schedule: STAFF see this copy until the next publish, so edits saved afterwards stay hidden from them.
 * The copy and publishedAt are written together so STAFF never see a publishedAt without the matching schedule.
 */
export async function publishSectionSchedule(sessionId: string, sectionId: string): Promise<void> {
  await runTransaction(db, async (transaction) => {
    await copySectionScheduleToPublished(sessionId, sectionId, transaction);
    await updateSectionDoc(sessionId, sectionId, { publishedAt: Timestamp.now() }, transaction);
  });
}

interface PublishSectionSecheduleParams {
  sessionId: string;
  sectionId: string;
}

export function usePublishSectionSchedule() {
  return useMutation({
    mutationFn: ({ sessionId, sectionId }: PublishSectionSecheduleParams) => publishSectionSchedule(sessionId, sectionId),
    // Refetch the section so the "Last published" time updates, and the published copy in case it's cached
    onSuccess: (_data, { sessionId, sectionId }, _onMutateResult, { client }) => Promise.all([
      client.invalidateQueries({ queryKey: sectionQueryOptions(sessionId, sectionId).queryKey, exact: true }),
      client.invalidateQueries({ queryKey: sectionScheduleQueryOptions(sessionId, sectionId, "published").queryKey, exact: true }),
    ]),
  })
}
