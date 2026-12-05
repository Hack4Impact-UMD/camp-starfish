import { ScheduleVersion, sectionScheduleQueryOptions } from "@/hooks/schedules/useSectionSchedule";
import { SectionSchedule } from "@/types/scheduling/schedulingTypes";
import { UUIDV4 } from "@/types/utils/idTypes";
import { queryOptions } from "@tanstack/react-query";
import { memoize } from "micro-memoize";

type BlockIdentifier = {
  sessionId: string;
  sectionId: string;
  blockId: UUIDV4;
}

const selectBlockFactory = memoize((blockId: UUIDV4) => (sectionSchedule: SectionSchedule) => sectionSchedule.blocks[blockId], { maxSize: 10 });

export default function blockQueryOptions(blockIds: BlockIdentifier, version: ScheduleVersion = "draft") {
  const { sessionId, sectionId, blockId } = blockIds;
  return queryOptions({
    ...sectionScheduleQueryOptions(sessionId, sectionId, version),
    select: selectBlockFactory(blockId)
  })
}