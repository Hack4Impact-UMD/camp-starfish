import { getSectionDoc } from "@/data/firestore/sections";
import { queryOptions, useQuery } from "@tanstack/react-query";

export function sectionQueryOptions(sessionId: string, sectionId: string) {
  return queryOptions({
    queryKey: ['sessions', sessionId, 'sections', sectionId],
    queryFn: () => getSectionDoc(sessionId, sectionId),
  })
}

export default function useSection(sessionId: string, sectionId: string) {
  return useQuery(sectionQueryOptions(sessionId, sectionId));
}
