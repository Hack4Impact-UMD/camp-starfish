import { updateSectionDoc } from "@/data/firestore/sections";
import { useMutation } from "@tanstack/react-query";
import { Timestamp } from "firebase/firestore";
import { sectionQueryOptions } from "@/hooks/sections/useSection";

export async function publishSectionSchedule(sessionId: string, sectionId: string): Promise<void> {
  await updateSectionDoc(sessionId, sectionId, { publishedAt: Timestamp.now() });
}

interface PublishSectionSecheduleParams {
  sessionId: string;
  sectionId: string;
}

export function usePublishSectionSchedule() {
  return useMutation({
    mutationFn: ({ sessionId, sectionId }: PublishSectionSecheduleParams) => publishSectionSchedule(sessionId, sectionId),
    // Refetch the section so the "Last published" time updates
    onSuccess: (_data, { sessionId, sectionId }, _onMutateResult, { client }) =>
      client.invalidateQueries({ queryKey: sectionQueryOptions(sessionId, sectionId).queryKey, exact: true }),
  })
}
