import { getPublishedSectionScheduleDoc, getSectionScheduleDoc } from "@/data/firestore/sectionSchedules";
import { queryOptions, skipToken, useQuery, UseQueryResult } from "@tanstack/react-query";
import { SectionSchedule } from "@/types/scheduling/schedulingTypes";

/**
 * "draft" is the working schedule ADMINs edit and save.
 * "published" is the copy taken the last time it was published, the only one STAFF can read (see firestore.rules).
 * The published copy is null if it doesn't exist, e.g. for sections published before published copies existed.
 */
export type ScheduleVersion = "draft" | "published";

function draftSectionScheduleQueryOptions(sessionId: string, sectionId: string) {
  return queryOptions({
    queryKey: ['sessions', sessionId, 'sections', sectionId, 'schedule'],
    queryFn: () => getSectionScheduleDoc(sessionId, sectionId)
  });
}

function publishedSectionScheduleQueryOptions(sessionId: string, sectionId: string) {
  return queryOptions({
    queryKey: ['sessions', sessionId, 'sections', sectionId, 'publishedSchedule'],
    queryFn: () => getPublishedSectionScheduleDoc(sessionId, sectionId)
  });
}

export function sectionScheduleQueryOptions(sessionId: string, sectionId: string, version?: "draft"): ReturnType<typeof draftSectionScheduleQueryOptions>;
export function sectionScheduleQueryOptions(sessionId: string, sectionId: string, version: ScheduleVersion): ReturnType<typeof publishedSectionScheduleQueryOptions>;
export function sectionScheduleQueryOptions(sessionId: string, sectionId: string, version: ScheduleVersion = "draft") {
  return version === "draft"
    ? draftSectionScheduleQueryOptions(sessionId, sectionId)
    : publishedSectionScheduleQueryOptions(sessionId, sectionId);
}

export default function useSectionSchedule(sessionId: string, sectionId: string, enabled?: boolean, version?: "draft"): UseQueryResult<SectionSchedule>;
export default function useSectionSchedule(sessionId: string, sectionId: string, enabled: boolean, version: ScheduleVersion): UseQueryResult<SectionSchedule | null>;
export default function useSectionSchedule(sessionId: string, sectionId: string, enabled: boolean = true, version: ScheduleVersion = "draft") {
  const defaultOptions = sectionScheduleQueryOptions(sessionId, sectionId, version);
  return useQuery({
    ...defaultOptions,
    queryFn: enabled ? defaultOptions.queryFn : skipToken
  });
}
