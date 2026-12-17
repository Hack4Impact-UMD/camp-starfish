import { ScheduleVersion, sectionScheduleQueryOptions } from "@/hooks/schedules/useSectionSchedule";
import { SectionSchedule } from "@/types/scheduling/schedulingTypes";
import { UUIDV4 } from "@/types/utils/idTypes";
import { queryOptions } from "@tanstack/react-query";
import { memoize } from "micro-memoize";

type ActivityIdentifier = {
  sessionId: string;
  sectionId: string;
  blockId: UUIDV4;
  activityId: UUIDV4;
}

// A missing published copy is handled before any activity is rendered, so there's always a schedule here
// Memoized on the IDs themselves (not an object holding them) so the same selector is reused across renders
const selectActivityFactory = memoize((blockId: UUIDV4, activityId: UUIDV4) => (sectionSchedule: SectionSchedule | null) => {
  if (!sectionSchedule) throw Error("Schedule not found");
  return sectionSchedule.blocks[blockId]?.activities[activityId];
}, { maxSize: 100 });

export default function activityQueryOptions(ids: ActivityIdentifier, version: ScheduleVersion = "draft") {
  const { sessionId, sectionId, blockId, activityId } = ids;
  return queryOptions({
    ...sectionScheduleQueryOptions(sessionId, sectionId, version),
    select: selectActivityFactory(blockId, activityId)
  })
}