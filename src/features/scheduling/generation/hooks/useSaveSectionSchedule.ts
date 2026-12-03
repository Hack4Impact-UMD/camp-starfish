import { getSectionScheduleDoc, setSectionScheduleDoc, updateSectionScheduleDoc } from "@/data/firestore/sectionSchedules";
import { SectionScheduleDoc } from "@/data/firestore/types/documents";
import { SectionSchedule } from "@/types/scheduling/schedulingTypes";
import { objectEntries } from "@/utils/types/typeUtils";
import { useMutation } from "@tanstack/react-query";
import { sectionScheduleQueryOptions } from "@/hooks/schedules/useSectionSchedule";
import { runTransaction, Timestamp, UpdateData } from "firebase/firestore";
import { db } from "@/config/firebase";
import {
  getChangedAssignmentLists,
  getScheduleAssignmentList,
  isSameAssignmentList,
  setScheduleAssignmentList,
} from "@/features/scheduling/editing/moveAssignment";

interface SaveSectionScheduleRequest {
  sectionSchedule: SectionSchedule;
  /**
   * The saved schedule the edits in sectionSchedule were made on top of.
   * If given, only the assignment lists that changed since then are written, and only if nobody else changed them
   * (or deleted their block/activity) in the meantime. If omitted, the whole schedule is overwritten (e.g. after generating).
   */
  baseSchedule?: SectionSchedule;
}

/** Thrown when the schedule was changed elsewhere in a way that conflicts with the edits being saved. */
export class ScheduleConflictError extends Error {
  constructor() {
    super("The schedule was changed elsewhere since editing started");
    this.name = "ScheduleConflictError";
  }
}

async function overwriteSectionSchedule(sectionSchedule: SectionSchedule): Promise<SectionSchedule> {
  const { sessionId, sectionId, ...doc } = sectionSchedule;
  await setSectionScheduleDoc(sessionId, sectionId, {
    ...doc,
    blocks: objectEntries(doc.blocks).reduce((acc, [blockId, block]) => ({
      ...acc,
      [blockId]: {
        ...block,
        startTime: Timestamp.fromDate(block.startTime.toDate()),
        endTime: Timestamp.fromDate(block.endTime.toDate())
      }
    }), {})
  });
  return sectionSchedule;
}

/** Writes only the changed assignment lists, so changes made elsewhere (new activities, deleted blocks, ...) are kept. */
async function saveScheduleEdits(sectionSchedule: SectionSchedule, baseSchedule: SectionSchedule): Promise<SectionSchedule> {
  const { sessionId, sectionId } = sectionSchedule;
  const changedLists = getChangedAssignmentLists(baseSchedule, sectionSchedule);

  return runTransaction(db, async (transaction) => {
    const serverSchedule = await getSectionScheduleDoc(sessionId, sectionId, transaction);
    const updates: Record<string, number[]> = {};
    let mergedSchedule = serverSchedule;

    for (const location of changedLists) {
      // Also fails if the list's block or activity was deleted (serverList is undefined)
      const serverList = getScheduleAssignmentList(serverSchedule, location);
      if (!isSameAssignmentList(serverList, getScheduleAssignmentList(baseSchedule, location))) {
        throw new ScheduleConflictError();
      }
      const { blockId, activityId, field } = location;
      const editedList = getScheduleAssignmentList(sectionSchedule, location)!;
      updates[`blocks.${blockId}.activities.${activityId}.${field}`] = editedList;
      mergedSchedule = setScheduleAssignmentList(mergedSchedule, location, editedList);
    }

    if (changedLists.length > 0) {
      await updateSectionScheduleDoc(sessionId, sectionId, updates as unknown as UpdateData<SectionScheduleDoc>, transaction);
    }
    return mergedSchedule;
  });
}

export async function saveSectionSchedule({ sectionSchedule, baseSchedule }: SaveSectionScheduleRequest): Promise<SectionSchedule> {
  return baseSchedule
    ? saveScheduleEdits(sectionSchedule, baseSchedule)
    : overwriteSectionSchedule(sectionSchedule);
}

export default function useSaveSectionSchedule() {
  return useMutation({
    mutationFn: (req: SaveSectionScheduleRequest) => saveSectionSchedule(req),
    onSuccess: (savedSchedule, { sectionSchedule }, _onMutateResult, { client }) => {
      const { queryKey } = sectionScheduleQueryOptions(sectionSchedule.sessionId, sectionSchedule.sectionId);
      // Show the saved schedule immediately instead of the stale cached one while refetching
      client.setQueryData(queryKey, savedSchedule);
      return client.invalidateQueries({ queryKey });
    },
  })
}
