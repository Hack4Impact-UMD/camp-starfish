import { isCounselorOffOnDate } from "@/features/scheduling/validation/validationUtils";
import { Bunk, DaysOffSchedule, NightSchedule, NightSchedulePosition } from "@/types/sessions/sessionTypes";
import { isEmptyBunk } from "@/types/sessions/sessionUtils";
import { UUIDV4 } from "@/types/utils/idTypes";
import { objectKeys, StrictExtract } from "@/utils/types/typeUtils";

/** The positions ADMINs fill. Everyone else who isn't off is a rover. */
export type NightDuty = StrictExtract<NightSchedulePosition, "COUNSELOR-ON-DUTY" | "NIGHT-BUNK-DUTY">;

interface NightScheduleContext {
  bunks: Bunk[];
  daysOffSchedule: DaysOffSchedule;
}

export function getPeopleInNightSchedule(nightSchedule: NightSchedule): number[] {
  return Object.values(nightSchedule.bunks).flatMap(assignments => Object.values(assignments).flat());
}

function updateAssignments(nightSchedule: NightSchedule, update: (ids: number[], bunkId: UUIDV4, position: NightSchedulePosition) => number[]): NightSchedule {
  return {
    ...nightSchedule,
    bunks: Object.fromEntries(objectKeys(nightSchedule.bunks).map(bunkId => {
      const assignments = nightSchedule.bunks[bunkId];
      return [bunkId, {
        "COUNSELOR-ON-DUTY": update(assignments["COUNSELOR-ON-DUTY"], bunkId, "COUNSELOR-ON-DUTY"),
        "NIGHT-BUNK-DUTY": update(assignments["NIGHT-BUNK-DUTY"], bunkId, "NIGHT-BUNK-DUTY"),
        "ROVER": update(assignments["ROVER"], bunkId, "ROVER"),
      }];
    })),
  };
}

/**
 * As in generation, a bunk's rovers are its counselors who aren't off or on duty in any bunk that night.
 * Rovers who aren't a counselor of any bunk (e.g. people removed from the session) stay until they're removed explicitly.
 */
function updateRovers(nightSchedule: NightSchedule, context: NightScheduleContext): NightSchedule {
  const { bunks, daysOffSchedule } = context;
  const onDutyIds = new Set(Object.values(nightSchedule.bunks).flatMap(assignments => [...assignments["COUNSELOR-ON-DUTY"], ...assignments["NIGHT-BUNK-DUTY"]]));
  const bunkCounselorIds = new Set(bunks.flatMap(bunk => bunk.counselorIds));

  const updatedBunks: NightSchedule["bunks"] = {};
  for (const bunkId of new Set([...bunks.map(bunk => bunk.bunkId), ...objectKeys(nightSchedule.bunks)])) {
    const bunk = bunks.find(bunk => bunk.bunkId === bunkId);
    const assignments = nightSchedule.bunks[bunkId] ?? { "COUNSELOR-ON-DUTY": [], "NIGHT-BUNK-DUTY": [], "ROVER": [] };
    const updated = {
      ...assignments,
      "ROVER": [
        ...(bunk?.counselorIds ?? []).filter(id => !onDutyIds.has(id) && !isCounselorOffOnDate(id, nightSchedule.date, daysOffSchedule)),
        ...assignments["ROVER"].filter(id => !onDutyIds.has(id) && !bunkCounselorIds.has(id)),
      ],
    };
    // Bunks nobody is in anymore don't need a schedule once nobody is assigned to them
    if ((bunk && !isEmptyBunk(bunk)) || Object.values(updated).some(ids => ids.length > 0)) updatedBunks[bunkId] = updated;
  }
  return { ...nightSchedule, bunks: updatedBunks };
}

/** Sets who has a duty in a bunk. Whoever had another duty that night is moved, since nobody can have two. */
export function setNightDuty(nightSchedule: NightSchedule, bunkId: UUIDV4, duty: NightDuty, counselorIds: number[], context: NightScheduleContext): NightSchedule {
  const withBunk = {
    ...nightSchedule,
    bunks: { [bunkId]: { "COUNSELOR-ON-DUTY": [], "NIGHT-BUNK-DUTY": [], "ROVER": [] }, ...nightSchedule.bunks },
  };
  return updateRovers(updateAssignments(withBunk, (ids, otherBunkId, position) =>
    otherBunkId === bunkId && position === duty ? counselorIds : ids.filter(id => !counselorIds.includes(id))
  ), context);
}

export function removePeopleFromNightSchedule(nightSchedule: NightSchedule, personIds: number[], context: NightScheduleContext): NightSchedule {
  // The loaded bunks can still list them, which would make them rovers again
  const bunks = context.bunks.map(bunk => ({ ...bunk, counselorIds: bunk.counselorIds.filter(id => !personIds.includes(id)) }));
  return updateRovers(updateAssignments(nightSchedule, ids => ids.filter(id => !personIds.includes(id))), { ...context, bunks });
}
