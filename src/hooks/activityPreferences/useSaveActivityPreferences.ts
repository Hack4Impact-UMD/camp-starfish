import { db } from "@/config/firebase";
import { getAttendeeDoc } from "@/data/firestore/attendees";
import { getActivityPreferencesDocIfExists, setActivityPreferencesDoc, updateActivityPreferencesDoc } from "@/data/firestore/activityPreferences";
import { isNotFoundError } from "@/data/firestore/firestoreClientOperations";
import { getSectionScheduleDoc } from "@/data/firestore/sectionSchedules";
import { ActivityPreferencesDoc } from "@/data/firestore/types/documents";
import { getPreferenceGroups, getRankError, getSavedRanks, hasSameRanks, SavedPreferences, UNRANKED } from "@/features/scheduling/preferences/preferenceGroups";
import { sectionScheduleQueryOptions } from "@/hooks/schedules/useSectionSchedule";
import { ActivityPreferences, BlockActivityPreferences } from "@/types/scheduling/schedulingTypes";
import { AgeGroup } from "@/types/sessions/sessionTypes";
import { getEmptyActivityPreferencesDoc } from "@/types/scheduling/schedulingUtils";
import { UUIDV4Schema } from "@/types/utils/idTypes";
import { objectEntries } from "@/utils/types/typeUtils";
import { useMutation } from "@tanstack/react-query";
import { runTransaction, Transaction, UpdateData } from "firebase/firestore";
import z from "zod";
import { getUseActivityPreferencesOptions } from "@/hooks/activityPreferences/useActivityPreferences";

const RankSchema = z.int().min(1).nullable();
const SaveActivityPreferencesRequestSchema = z.object({
  sessionId: z.string(),
  sectionId: z.string(),
  /** Only the changed ranks, by block, then camper ID (or bunk number), then program area ID (or activity name). null clears a rank. */
  changes: z.record(z.string(), z.record(z.string(), z.record(z.string(), RankSchema))),
});
type SaveActivityPreferencesRequest = z.input<typeof SaveActivityPreferencesRequestSchema> & {
  /** The saved ranks the changes were made to, for every changed camper or bunk */
  base: SavedPreferences;
};

/** Thrown when someone else changed the ranks of a camper or bunk in the meantime. Nothing is saved. */
export class PreferencesChangedError extends Error {
  constructor(message: string, readonly current: ActivityPreferences) {
    super(message);
  }
}

/** Undefined for someone who was removed from the session in the meantime. */
async function getCamperAgeGroup(sessionId: string, camperId: number, tx: Transaction): Promise<AgeGroup | undefined> {
  try {
    const attendee = await getAttendeeDoc(camperId, sessionId, tx);
    return attendee.role === "CAMPER" ? attendee.ageGroup : undefined;
  } catch (error) {
    if (isNotFoundError(error)) return undefined;
    throw error;
  }
}

/**
 * Only touches the changed campers or bunks, so it keeps anything saved for others in the meantime. Fails if one of
 * the changed ones was also changed by someone else, since the combined ranks could have duplicates.
 */
async function saveActivityPreferences(req: SaveActivityPreferencesRequest): Promise<ActivityPreferences> {
  const { base, ...rest } = req;
  const { sessionId, sectionId, changes } = SaveActivityPreferencesRequestSchema.parse(rest);
  return runTransaction(db, async (tx: Transaction) => {
    const schedule = await getSectionScheduleDoc(sessionId, sectionId, tx);
    const current = await getActivityPreferencesDocIfExists(sessionId, sectionId, tx);

    const blocks: ActivityPreferences["blocks"] = { ...current?.blocks };
    const updates: Record<string, Record<string, number>> = {};
    const conflictingOwnerIds = new Set<number>();
    for (const [id, owners] of Object.entries(changes)) {
      const blockId = UUIDV4Schema.parse(id);
      if (!(blockId in schedule.blocks)) {
        throw new Error("A block you edited was deleted. Reload the page to see the latest blocks.");
      }
      const block: BlockActivityPreferences = { ...blocks[blockId] };
      for (const [ownerId, ranks] of objectEntries(owners)) {
        const saved = block[Number(ownerId)];
        const savedBefore = base[blockId]?.[Number(ownerId)];
        const newRanks = Object.fromEntries(Object.entries(ranks).map(([key, rank]) => [key, rank ?? UNRANKED]));
        const row = { ...saved, ...newRanks };
        // Already having the intended ranks isn't a conflict: Firestore can rerun this after its own write went through.
        // Compared with the whole intended row, since ranks someone else added to it aren't in the changes.
        if (!hasSameRanks(saved, savedBefore) && !hasSameRanks(saved, { ...savedBefore, ...newRanks })) {
          conflictingOwnerIds.add(Number(ownerId));
        }
        block[Number(ownerId)] = row;
        // Written as one map per camper or bunk so activity names containing "." stay literal keys instead of nested field paths
        updates[`blocks.${blockId}.${ownerId}`] = row;
      }
      blocks[blockId] = block;
    }

    if (conflictingOwnerIds.size > 0) {
      const owners = schedule.type === "BUNK-JAMBO" ? "bunk(s)" : "camper(s)";
      throw new PreferencesChangedError(
        `Someone else changed the ranks of ${conflictingOwnerIds.size} ${owners} you edited. Check the marked rows, then save again to replace them`,
        { sessionId, sectionId, blocks: current?.blocks ?? {} },
      );
    }

    // The page checks this too, but someone else may have changed the activities since it loaded them
    const rankErrors = getPreferenceGroups(schedule, [], []).flatMap(group =>
      Object.keys(changes[group.blockId] ?? {}).map(Number).flatMap(ownerId => {
        const message = getRankError(group.options, getSavedRanks({ sessionId, sectionId, blocks }, group, ownerId));
        return message ? [{ ownerId, ageGroup: group.ageGroup, message }] : [];
      })
    );
    // Campers who were removed from the session don't block saving. A bundle's groups are split by age group, and ranks
    // for the other age group's activities don't matter.
    const camperIds = schedule.type === "BUNK-JAMBO" ? [] : [...new Set(rankErrors.map(({ ownerId }) => ownerId))];
    const ageGroups = new Map(await Promise.all(camperIds.map(async id => [id, await getCamperAgeGroup(sessionId, id, tx)] as const)));
    const rankError = rankErrors.find(({ ownerId, ageGroup }) => {
      if (schedule.type === "BUNK-JAMBO") return true;
      const camperAgeGroup = ageGroups.get(ownerId);
      return camperAgeGroup !== undefined && (!ageGroup || camperAgeGroup === ageGroup);
    });
    if (rankError) {
      throw new Error(`Someone else changed the activities: ${rankError.message}. Fix the marked rows, then save again`);
    }

    if (current) {
      await updateActivityPreferencesDoc(sessionId, sectionId, updates as unknown as UpdateData<ActivityPreferencesDoc>, tx);
    } else {
      await setActivityPreferencesDoc(sessionId, sectionId, { ...getEmptyActivityPreferencesDoc(), blocks }, tx);
    }
    return { sessionId, sectionId, blocks };
  });
}

export default function useSaveActivityPreferences() {
  return useMutation({
    mutationFn: (req: SaveActivityPreferencesRequest) => saveActivityPreferences(req),
    onSuccess: async (data, { sessionId, sectionId }, _onMutateResult, { client }) => {
      const { queryKey } = getUseActivityPreferencesOptions({ sessionId, sectionId });
      // Written to the cache instead of only invalidated, because schedule generation reads whatever is cached
      await client.cancelQueries({ queryKey });
      client.setQueryData(queryKey, data);
    },
    onError: async (error, { sessionId, sectionId }, _onMutateResult, { client }) => {
      const { queryKey } = getUseActivityPreferencesOptions({ sessionId, sectionId });
      // The activities may have changed too. Awaited so they're in the table by the time the message is shown.
      await client.invalidateQueries({ queryKey: sectionScheduleQueryOptions(sessionId, sectionId).queryKey });
      if (error instanceof PreferencesChangedError) {
        // Shows exactly what the changes conflicted with
        await client.cancelQueries({ queryKey });
        client.setQueryData(queryKey, error.current);
      } else {
        void client.invalidateQueries({ queryKey });
      }
    },
  });
}
