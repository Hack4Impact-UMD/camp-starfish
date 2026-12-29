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
import { getChangedPeriodsOff } from "@/features/scheduling/editing/removePeople";

interface SaveSectionScheduleRequest {
  sectionSchedule: SectionSchedule;
  /**
   * The saved schedule the edits in sectionSchedule were made on top of.
   * If given, only the assignment lists and periods off that changed since then are written, and only if nobody else changed them
   * (or deleted their block/activity) in the meantime. If omitted, the whole schedule is overwritten (e.g. after generating).
   */
  baseSchedule?: SectionSchedule;
  overwriteBaseline?: SectionSchedule;
}

export class ScheduleChangedError extends Error {
  constructor(public currentSchedule: SectionSchedule) {
    super("The saved schedule has changed.");
  }
}

function normalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(normalize);
  if (value && typeof value === "object") {
    if ("toJSON" in value && typeof value.toJSON === "function") return value.toJSON();
    return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => [key, normalize(item)]));
  }
  return value;
}

/** Whether two schedules have the same contents, regardless of key order and of how times are represented. */
export function isSameSectionSchedule(a: SectionSchedule, b: SectionSchedule): boolean {
  return JSON.stringify(normalize(a)) === JSON.stringify(normalize(b));
}

/** Thrown when the schedule was changed elsewhere in a way that conflicts with the edits being saved. */
export class ScheduleConflictError extends Error {
  constructor() {
    super("The schedule was changed elsewhere since editing started");
    this.name = "ScheduleConflictError";
  }
}

async function overwriteSectionSchedule(sectionSchedule: SectionSchedule, baseline?: SectionSchedule): Promise<SectionSchedule> {
  const { sessionId, sectionId, ...doc } = sectionSchedule;
  const docToSave = {
    ...doc,
    blocks: objectEntries(doc.blocks).reduce((acc, [blockId, block]) => ({
      ...acc,
      [blockId]: {
        ...block,
        startTime: Timestamp.fromDate(block.startTime.toDate()),
        endTime: Timestamp.fromDate(block.endTime.toDate())
      }
    }), {})
  };
  if (baseline) {
    await runTransaction(db, async (transaction) => {
      const current = await getSectionScheduleDoc(sessionId, sectionId, transaction);
      // Replacing a schedule of another type would leave the section with one that doesn't match its type
      if (current.type !== sectionSchedule.type) throw new ScheduleConflictError();
      if (!isSameSectionSchedule(current, baseline)) throw new ScheduleChangedError(current);
      await setSectionScheduleDoc(sessionId, sectionId, docToSave, transaction);
    });
  } else {
    await setSectionScheduleDoc(sessionId, sectionId, docToSave);
  }
  return sectionSchedule;
}

/** Writes only the changed assignment lists and periods off, so changes made elsewhere (new activities, deleted blocks, ...) are kept. */
async function saveScheduleEdits(sectionSchedule: SectionSchedule, baseSchedule: SectionSchedule): Promise<SectionSchedule> {
  const { sessionId, sectionId } = sectionSchedule;
  const changedLists = getChangedAssignmentLists(baseSchedule, sectionSchedule);
  const changedPeriodsOff = getChangedPeriodsOff(baseSchedule, sectionSchedule);

  return runTransaction(db, async (transaction) => {
    const serverSchedule = await getSectionScheduleDoc(sessionId, sectionId, transaction);
    const updates: Record<string, number[] | SectionSchedule["alternatePeriodsOff"]> = {};
    let mergedSchedule: SectionSchedule = serverSchedule;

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

    for (const blockId of changedPeriodsOff.blockIds) {
      // Also fails if the block was deleted
      if (!isSameAssignmentList(serverSchedule.blocks[blockId]?.periodsOff, baseSchedule.blocks[blockId]?.periodsOff)) {
        throw new ScheduleConflictError();
      }
      const { periodsOff } = sectionSchedule.blocks[blockId];
      updates[`blocks.${blockId}.periodsOff`] = periodsOff;
      mergedSchedule = {
        ...mergedSchedule,
        blocks: { ...mergedSchedule.blocks, [blockId]: { ...mergedSchedule.blocks[blockId], periodsOff } },
      } as SectionSchedule;
    }

    for (const periodId of changedPeriodsOff.alternatePeriodIds) {
      if (!isSameAssignmentList(serverSchedule.alternatePeriodsOff[periodId], baseSchedule.alternatePeriodsOff[periodId])) {
        throw new ScheduleConflictError();
      }
      mergedSchedule = {
        ...mergedSchedule,
        alternatePeriodsOff: { ...mergedSchedule.alternatePeriodsOff, [periodId]: sectionSchedule.alternatePeriodsOff[periodId] },
      };
      // Written as one map since period IDs could contain characters that aren't allowed in a field path
      updates.alternatePeriodsOff = mergedSchedule.alternatePeriodsOff;
    }

    if (Object.keys(updates).length > 0) {
      await updateSectionScheduleDoc(sessionId, sectionId, updates as unknown as UpdateData<SectionScheduleDoc>, transaction);
    }
    return mergedSchedule;
  });
}

export async function saveSectionSchedule({ sectionSchedule, baseSchedule, overwriteBaseline }: SaveSectionScheduleRequest): Promise<SectionSchedule> {
  return baseSchedule
    ? saveScheduleEdits(sectionSchedule, baseSchedule)
    : overwriteSectionSchedule(sectionSchedule, overwriteBaseline);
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
