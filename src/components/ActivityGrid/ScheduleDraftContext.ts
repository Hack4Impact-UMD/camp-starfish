"use client";

import { createContext, useContext } from "react";
import { SectionSchedule } from "@/types/scheduling/schedulingTypes";
import { ScheduleVersion } from "@/hooks/schedules/useSectionSchedule";

export const STRUCTURE_LOCKED_MESSAGE = "Save or discard your changes first";

interface ScheduleDraft {
  /** Unsaved schedule to show instead of the one saved in Firestore. null = show the saved schedule. */
  draftSchedule: SectionSchedule | null;
  /**
   * Adding activities and creating/editing/deleting blocks write straight to Firestore, so while there's an
   * unsaved draft they'd be invisible (or reappear) and then conflict with the draft when it's saved.
   * Block them until the draft is saved or discarded.
   */
  isStructureLocked: boolean;
  /** The user can only view the schedule (e.g. STAFF): hide editing controls and turn off drag and drop. */
  isReadOnly: boolean;
  /** Which saved schedule the grid shows: the draft ADMINs edit, or the published copy STAFF see. */
  scheduleVersion: ScheduleVersion;
}

export const ScheduleDraftContext = createContext<ScheduleDraft>({
  draftSchedule: null,
  isStructureLocked: false,
  isReadOnly: false,
  scheduleVersion: "draft",
});

export function useScheduleDraft(): ScheduleDraft {
  return useContext(ScheduleDraftContext);
}
