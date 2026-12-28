import { db } from "@/config/firebase";
import { isNotFoundError } from "@/data/firestore/firestoreClientOperations";
import { createNightScheduleDoc, deleteNightScheduleDoc, getNightScheduleDoc } from "@/data/firestore/nightSchedules";
import { getSessionDoc } from "@/data/firestore/sessions";
import { getSessionNights } from "@/features/scheduling/generation/generateNightSchedules";
import { nightScheduleListQueryOptions } from "@/hooks/nightSchedules/useNightScheduleList";
import { NIGHT_SCHEDULE_POSITIONS } from "@/types/sessions/nightScheduleUtils";
import { NightSchedule } from "@/types/sessions/sessionTypes";
import { objectEntriesWithNumberKeys } from "@/utils/stringUtils";
import { formatCalendarDay } from "@/utils/timeUtils";
import { QueryClient, useMutation } from "@tanstack/react-query";
import { runTransaction } from "firebase/firestore";
import { Moment } from "moment";

export interface NightScheduleChange {
  date: Moment;
  /** The night's new schedule, or null to delete the saved one. */
  schedule: NightSchedule | null;
  /** The saved schedule the change was based on, if any. Saving fails if someone else has changed it since. */
  base: NightSchedule | undefined;
}

interface SaveNightSchedulesRequest {
  sessionId: string;
  changes: NightScheduleChange[];
}

/** Thrown when the saved schedules of changed nights were changed elsewhere since editing started, so nothing was saved. */
export class NightSchedulesChangedError extends Error {
  /**
   * @param currentChanges The same changes, based on what's saved now. Saving these overwrites the other person's changes.
   * @param conflictingDates The nights that were changed elsewhere.
   */
  constructor(public currentChanges: NightScheduleChange[], public conflictingDates: Moment[]) {
    super("The saved night schedules have changed.");
    this.name = "NightSchedulesChangedError";
  }
}

/** Thrown when the session's dates no longer match the changes, so nothing was saved. */
export class SessionDatesChangedError extends Error {
  constructor() {
    super("The session's dates have changed.");
    this.name = "SessionDatesChangedError";
  }
}

function hasSameAssignments(a: NightSchedule | undefined, b: NightSchedule | undefined): boolean {
  const assignments = (nightSchedule: NightSchedule | undefined) => objectEntriesWithNumberKeys(nightSchedule?.bunks ?? {})
    .flatMap(([bunkNum, bunk]) => NIGHT_SCHEDULE_POSITIONS.flatMap(position => bunk[position].map(id => `${bunkNum}:${position}:${id}`)))
    .sort()
    .join();
  return assignments(a) === assignments(b);
}

/** Saves all changed nights or none of them. Nights that weren't changed are left alone. */
async function saveNightSchedules(req: SaveNightSchedulesRequest): Promise<void> {
  const { sessionId, changes } = req;

  await runTransaction(db, async (transaction) => {
    // Fails if the session was deleted, so its night schedules aren't created again
    const session = await getSessionDoc(sessionId, transaction);
    // Only nights in the session are saved, and only nights outside it are deleted. Session dates loaded earlier may be old.
    const sessionNights = getSessionNights(session).map(formatCalendarDay);
    if (changes.some(({ date, schedule }) => sessionNights.includes(formatCalendarDay(date)) !== (schedule !== null))) {
      throw new SessionDatesChangedError();
    }
    const currentChanges = await Promise.all(changes.map(async (change): Promise<NightScheduleChange> => {
      try {
        return { ...change, base: await getNightScheduleDoc(change.date, sessionId, transaction) };
      } catch (error) {
        if (isNotFoundError(error)) return { ...change, base: undefined };
        throw error;
      }
    }));
    const conflicts = changes.filter((change, i) => !hasSameAssignments(change.base, currentChanges[i].base));
    if (conflicts.length > 0) throw new NightSchedulesChangedError(currentChanges, conflicts.map(({ date }) => date));

    await Promise.all(changes.map(({ date, schedule }) => schedule
      ? createNightScheduleDoc(sessionId, date, { bunks: schedule.bunks }, transaction)
      : deleteNightScheduleDoc(date, sessionId, transaction)
    ));
  });
}

/**
 * Shows what's now known to be saved for these nights right away, then refetches everything in the session, so people who
 * were removed from it or given the day off meanwhile are noticed.
 */
async function updateCachedNightSchedules(client: QueryClient, sessionId: string, nights: { date: Moment; saved: NightSchedule | null | undefined }[]) {
  const { queryKey } = nightScheduleListQueryOptions(sessionId);
  await client.cancelQueries({ queryKey });
  client.setQueryData(queryKey, cached => cached && [
    ...cached.filter(({ date }) => !nights.some(night => night.date.isSame(date, "day"))),
    ...nights.flatMap(({ saved }) => saved ?? [])
  ].sort((a, b) => a.date.diff(b.date)));
  void client.invalidateQueries({ queryKey: ["sessions", sessionId] });
}

export default function useSaveNightSchedules() {
  return useMutation({
    mutationFn: (req: SaveNightSchedulesRequest) => saveNightSchedules(req),
    onSuccess: (_data, { sessionId, changes }, _onMutateResult, { client }) =>
      updateCachedNightSchedules(client, sessionId, changes.map(({ date, schedule }) => ({ date, saved: schedule }))),
    onError: async (error, { sessionId }, _onMutateResult, { client }) => {
      if (!(error instanceof NightSchedulesChangedError)) return;
      // Discarding the changes should show what's saved now, not the schedules they were based on
      await updateCachedNightSchedules(client, sessionId, error.currentChanges.map(({ date, base }) => ({ date, saved: base })));
    },
  });
}
