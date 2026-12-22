import { db } from "@/config/firebase";
import { getActivityPreferencesDoc, setActivityPreferencesDoc, updateActivityPreferencesDoc } from "@/data/firestore/activityPreferences";
import { isNotFoundError } from "@/data/firestore/firestoreClientOperations";
import { getSectionScheduleDoc } from "@/data/firestore/sectionSchedules";
import { ActivityPreferencesDoc } from "@/data/firestore/types/documents";
import { UNRANKED } from "@/features/scheduling/preferences/preferenceGroups";
import { ActivityPreferences, BlockActivityPreferences } from "@/types/scheduling/schedulingTypes";
import { getEmptyActivityPreferencesDoc } from "@/types/scheduling/schedulingUtils";
import { UUIDV4Schema } from "@/types/utils/idTypes";
import { objectEntries } from "@/utils/types/typeUtils";
import { useMutation } from "@tanstack/react-query";
import { runTransaction, Transaction, UpdateData } from "firebase/firestore";
import z from "zod";
import { getUseActivityPreferencesOptions } from "./useActivityPreferences";

const RankSchema = z.int().min(1).nullable();
const SaveActivityPreferencesRequestSchema = z.object({
  sessionId: z.string(),
  sectionId: z.string(),
  /** Only the changed ranks, by block, then camper ID (or bunk number), then program area ID (or activity name). null clears a rank. */
  changes: z.record(z.string(), z.record(z.string(), z.record(z.string(), RankSchema))),
});
type SaveActivityPreferencesRequest = z.input<typeof SaveActivityPreferencesRequestSchema>;

/** Only touches the changed ranks, so it keeps anything saved by someone else in the meantime. */
async function saveActivityPreferences(req: SaveActivityPreferencesRequest): Promise<ActivityPreferences> {
  const { sessionId, sectionId, changes } = SaveActivityPreferencesRequestSchema.parse(req);
  return runTransaction(db, async (tx: Transaction) => {
    const schedule = await getSectionScheduleDoc(sessionId, sectionId, tx);
    // Sections created before preferences existed don't have a document yet
    const current = await getActivityPreferencesDoc(sessionId, sectionId, tx).catch((error) => {
      if (isNotFoundError(error)) return null;
      throw error;
    });

    const blocks: ActivityPreferences["blocks"] = { ...current?.blocks };
    const updates: Record<string, Record<string, number>> = {};
    for (const [id, owners] of Object.entries(changes)) {
      const blockId = UUIDV4Schema.parse(id);
      if (!(blockId in schedule.blocks)) {
        throw new Error("A block you edited was deleted. Reload the page to see the latest blocks.");
      }
      const block: BlockActivityPreferences = { ...blocks[blockId] };
      for (const [ownerId, ranks] of objectEntries(owners)) {
        const row = { ...block[Number(ownerId)] };
        for (const [key, rank] of Object.entries(ranks)) row[key] = rank ?? UNRANKED;
        block[Number(ownerId)] = row;
        // Written as one map per camper or bunk so activity names containing "." stay literal keys instead of nested field paths
        updates[`blocks.${blockId}.${ownerId}`] = row;
      }
      blocks[blockId] = block;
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
  });
}
