import { db } from "@/config/firebase";
import { getActivityPreferencesDocIfExists, setActivityPreferencesDoc, updateActivityPreferencesDoc } from "@/data/firestore/activityPreferences";
import { getSectionScheduleDoc } from "@/data/firestore/sectionSchedules";
import { ActivityPreferencesDoc } from "@/data/firestore/types/documents";
import { hasSameRanks, SavedPreferences, UNRANKED } from "@/features/scheduling/preferences/preferenceGroups";
import { ActivityPreferences, BlockActivityPreferences } from "@/types/scheduling/schedulingTypes";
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
        const row = { ...saved };
        for (const [key, rank] of Object.entries(ranks)) row[key] = rank ?? UNRANKED;
        // Already having the new ranks isn't a conflict: Firestore can rerun this after its own write went through
        if (!hasSameRanks(saved, base[blockId]?.[Number(ownerId)]) && !hasSameRanks(saved, row)) {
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
