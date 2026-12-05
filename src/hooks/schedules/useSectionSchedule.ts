import { getPublishedSectionScheduleDoc, getSectionScheduleDoc } from "@/data/firestore/sectionSchedules";
import { queryOptions, skipToken, useQuery } from "@tanstack/react-query";

/**
 * "draft" is the working schedule ADMINs edit and save.
 * "published" is the copy taken the last time it was published, the only one STAFF can read (see firestore.rules).
 */
export type ScheduleVersion = "draft" | "published";

export function sectionScheduleQueryOptions(sessionId: string, sectionId: string, version: ScheduleVersion = "draft") {
  return queryOptions({
    queryKey: ['sessions', sessionId, 'sections', sectionId, version === "draft" ? 'schedule' : 'publishedSchedule'],
    queryFn: () => version === "draft"
      ? getSectionScheduleDoc(sessionId, sectionId)
      : getPublishedSectionScheduleDoc(sessionId, sectionId)
  });
}

export default function useSectionSchedule(sessionId: string, sectionId: string, enabled: boolean = true, version: ScheduleVersion = "draft") {
  const defaultOptions = sectionScheduleQueryOptions(sessionId, sectionId, version);
  return useQuery({
    ...defaultOptions,
    queryFn: enabled ? defaultOptions.queryFn : skipToken
  });
}
