import { updateSectionDoc } from "@/data/firestore/sections";
import { copySectionScheduleToPublished, getSectionScheduleDoc } from "@/data/firestore/sectionSchedules";
import { useMutation } from "@tanstack/react-query";
import { runTransaction, Timestamp } from "firebase/firestore";
import { db } from "@/config/firebase";
import { sectionQueryOptions } from "@/hooks/sections/useSection";
import { sectionScheduleQueryOptions } from "@/hooks/schedules/useSectionSchedule";
import { SectionSchedule } from "@/types/scheduling/schedulingTypes";
import { isSameSectionSchedule } from "@/features/scheduling/generation/hooks/useSaveSectionSchedule";

/** Thrown when the saved schedule no longer matches the one the ADMIN chose to publish, so nothing was published. */
export class ScheduleChangedSincePublishError extends Error {
  constructor() {
    super("The saved schedule changed since it was loaded");
    this.name = "ScheduleChangedSincePublishError";
  }
}

/**
 * Publishes the saved schedule: STAFF see this copy until the next publish, so edits saved afterwards stay hidden from them.
 * The copy and publishedAt are written together so STAFF never see a publishedAt without the matching schedule.
 * expectedSchedule is the schedule the ADMIN is looking at; if the saved one differs (e.g. someone else saved since),
 * nothing is published, so STAFF never see a schedule the ADMIN didn't review.
 */
export async function publishSectionSchedule(sessionId: string, sectionId: string, expectedSchedule: SectionSchedule): Promise<void> {
  await runTransaction(db, async (transaction) => {
    const savedSchedule = await getSectionScheduleDoc(sessionId, sectionId, transaction);
    if (!isSameSectionSchedule(savedSchedule, expectedSchedule)) throw new ScheduleChangedSincePublishError();
    await copySectionScheduleToPublished(sessionId, sectionId, transaction);
    await updateSectionDoc(sessionId, sectionId, { publishedAt: Timestamp.now() }, transaction);
  });
}

interface PublishSectionSecheduleParams {
  sessionId: string;
  sectionId: string;
  expectedSchedule: SectionSchedule;
}

export function usePublishSectionSchedule() {
  return useMutation({
    mutationFn: ({ sessionId, sectionId, expectedSchedule }: PublishSectionSecheduleParams) => publishSectionSchedule(sessionId, sectionId, expectedSchedule),
    // Refetch the section so the "Last published" time updates, and the published copy in case it's cached
    onSuccess: (_data, { sessionId, sectionId }, _onMutateResult, { client }) => Promise.all([
      client.invalidateQueries({ queryKey: sectionQueryOptions(sessionId, sectionId).queryKey, exact: true }),
      client.invalidateQueries({ queryKey: sectionScheduleQueryOptions(sessionId, sectionId, "published").queryKey, exact: true }),
    ]),
  })
}
