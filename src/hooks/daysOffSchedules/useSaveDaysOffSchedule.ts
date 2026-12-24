import { db } from "@/config/firebase";
import { createDaysOffScheduleDoc, getDaysOffScheduleDoc } from "@/data/firestore/daysOffSchedules";
import { isNotFoundError } from "@/data/firestore/firestoreClientOperations";
import { getSessionDoc } from "@/data/firestore/sessions";
import { getSessionDays } from "@/features/scheduling/generation/generateDaysOffSchedule";
import { sessionQueryOptions } from "@/hooks/sessions/useSession";
import { DaysOffSchedule } from "@/types/sessions/sessionTypes";
import { formatCalendarDay } from "@/utils/timeUtils";
import { objectEntries } from "@/utils/types/typeUtils";
import { useMutation } from "@tanstack/react-query";
import { runTransaction } from "firebase/firestore";
import { getUseDaysOffScheduleOptions } from "@/hooks/daysOffSchedules/useDaysOffSchedule";

interface SaveDaysOffScheduleRequest {
  daysOffSchedule: DaysOffSchedule;
  /** The saved schedule the changes were based on. Saving fails if someone else has changed it since. */
  baseSchedule: DaysOffSchedule;
}

/** Thrown when the saved days off were changed elsewhere since editing started. */
export class DaysOffScheduleChangedError extends Error {
  constructor(public currentSchedule: DaysOffSchedule) {
    super("The saved days off have changed.");
    this.name = "DaysOffScheduleChangedError";
  }
}

/** Whether two schedules assign the same days. Counselors without days off are ignored, since adding attendees adds empty entries. */
export function hasSameDaysOff(a: DaysOffSchedule, b: DaysOffSchedule): boolean {
  const assignments = (schedule: DaysOffSchedule) => objectEntries(schedule.daysOffByCounselorId)
    .flatMap(([counselorId, days]) => days.map(day => `${counselorId}:${formatCalendarDay(day)}`))
    .sort()
    .join();
  return assignments(a) === assignments(b);
}

/**
 * Only replaces the days off that could be edited: those of the schedule's counselors, on its days. The session's dates
 * or attendees may have changed since they were loaded, so days off that weren't shown but belong to the session are kept.
 */
async function saveDaysOffSchedule(req: SaveDaysOffScheduleRequest): Promise<DaysOffSchedule> {
  const { daysOffSchedule, baseSchedule } = req;
  const { sessionId } = daysOffSchedule;

  return runTransaction(db, async (transaction) => {
    const session = await getSessionDoc(sessionId, transaction);
    let current: DaysOffSchedule = { sessionId, daysOffInSession: [], daysOffByCounselorId: {} };
    try {
      current = await getDaysOffScheduleDoc(sessionId, transaction);
    } catch (error) {
      if (!isNotFoundError(error)) throw error;
    }
    if (!hasSameDaysOff(current, baseSchedule)) throw new DaysOffScheduleChangedError(current);

    const sessionDays = getSessionDays(session);
    const sessionDates = new Set(sessionDays.map(formatCalendarDay));
    const editableDates = new Set(daysOffSchedule.daysOffInSession.map(formatCalendarDay));
    const sessionCounselorIds = new Set([...session.attendeeIds.admins, ...session.attendeeIds.staff]);
    const counselorIds = [...Object.keys(current.daysOffByCounselorId), ...Object.keys(daysOffSchedule.daysOffByCounselorId)].map(Number);
    const daysOffByCounselorId: DaysOffSchedule["daysOffByCounselorId"] = {};
    for (const counselorId of counselorIds) {
      const edited = daysOffSchedule.daysOffByCounselorId[counselorId];
      const notShown = (current.daysOffByCounselorId[counselorId] ?? [])
        .filter(day => edited ? !editableDates.has(formatCalendarDay(day)) : sessionCounselorIds.has(counselorId));
      daysOffByCounselorId[counselorId] = [...(edited ?? []), ...notShown]
        .filter(day => sessionDates.has(formatCalendarDay(day)))
        .sort((a, b) => a.diff(b));
    }

    await createDaysOffScheduleDoc(sessionId, {
      daysOffInSession: sessionDays.map(formatCalendarDay),
      daysOffByCounselorId: Object.fromEntries(Object.entries(daysOffByCounselorId).map(([counselorId, days]) => [counselorId, days.map(formatCalendarDay)])),
    }, transaction);
    return { sessionId, daysOffInSession: sessionDays, daysOffByCounselorId };
  });
}

export default function useSaveDaysOffSchedule() {
  return useMutation({
    mutationFn: (req: SaveDaysOffScheduleRequest) => saveDaysOffSchedule(req),
    onSuccess: async (savedSchedule, _vars, _onMutateResult, { client }) => {
      const { queryKey } = getUseDaysOffScheduleOptions(savedSchedule.sessionId);
      // Schedule generation uses the cached days off even if they're stale, so invalidating alone isn't enough
      await client.cancelQueries({ queryKey });
      client.setQueryData(queryKey, savedSchedule);
      void client.invalidateQueries({ queryKey });
      // Saving can keep days off that weren't shown, because the session or its attendees had changed
      void client.invalidateQueries({ queryKey: sessionQueryOptions(savedSchedule.sessionId).queryKey, exact: true });
      void client.invalidateQueries({ queryKey: ["sessions", savedSchedule.sessionId, "attendees"] });
    },
    onError: async (error, { daysOffSchedule }, _onMutateResult, { client }) => {
      if (!(error instanceof DaysOffScheduleChangedError)) return;
      // Discarding the changes should show what's saved now, not the schedule they were based on
      const { queryKey } = getUseDaysOffScheduleOptions(daysOffSchedule.sessionId);
      await client.cancelQueries({ queryKey });
      client.setQueryData(queryKey, error.currentSchedule);
      // Someone who just joined the session can already have days off in it. Awaited so they're in the table before
      // editing goes on, or the next save would remove their days off.
      await Promise.all([
        client.invalidateQueries({ queryKey: sessionQueryOptions(daysOffSchedule.sessionId).queryKey, exact: true }),
        client.invalidateQueries({ queryKey: ["sessions", daysOffSchedule.sessionId, "attendees"] }),
      ]);
    },
  });
}
