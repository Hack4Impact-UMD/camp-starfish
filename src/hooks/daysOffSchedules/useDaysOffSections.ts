import { isNotFoundError } from "@/data/firestore/firestoreClientOperations";
import { getSectionScheduleDoc } from "@/data/firestore/sectionSchedules";
import { listSectionDocs } from "@/data/firestore/sections";
import { DaysOffSection } from "@/features/scheduling/generation/generateDaysOffSchedule";
import { isBundleSectionSchedule } from "@/types/scheduling/schedulingTypeGuards";
import { isSchedulingSection } from "@/types/sessions/sessionTypeGuards";
import { SchedulingSection } from "@/types/sessions/sessionTypes";
import { uniqueArray } from "@/utils/data/unique";
import { queryOptions, useQuery } from "@tanstack/react-query";

async function getProgramAreaIds(section: SchedulingSection): Promise<string[]> {
  if (section.type !== "BUNDLE") return [];
  try {
    const schedule = await getSectionScheduleDoc(section.sessionId, section.id);
    if (!isBundleSectionSchedule(schedule)) return [];
    return uniqueArray(Object.values(schedule.blocks).flatMap(block => Object.values(block.activities).map(activity => activity.programAreaId)));
  } catch (error) {
    if (isNotFoundError(error)) return [];
    throw error;
  }
}

async function listDaysOffSections(sessionId: string): Promise<DaysOffSection[]> {
  const { docs } = await listSectionDocs(sessionId);
  const sections = [...docs].filter(isSchedulingSection);
  return Promise.all(sections.map(async section => ({
    id: section.id,
    name: section.name,
    startDate: section.startDate,
    endDate: section.endDate,
    programAreaIds: await getProgramAreaIds(section)
  })));
}

export function getUseDaysOffSectionsOptions(sessionId: string) {
  return queryOptions({
    // Under 'sections' so that creating or deleting a section also refetches this
    queryKey: ['sessions', sessionId, 'sections', 'daysOffSections'],
    queryFn: () => listDaysOffSections(sessionId),
  });
}

/** The session's scheduling sections with the program areas they have activities for, used to plan days off around them. */
export default function useDaysOffSections(sessionId: string) {
  // Always refetch on mount, since sections and their activities can be changed elsewhere without invalidating this query
  return useQuery({ ...getUseDaysOffSectionsOptions(sessionId), staleTime: 0 });
}
