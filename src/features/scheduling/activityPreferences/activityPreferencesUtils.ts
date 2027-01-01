// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-nocheck - disabling since there's a bunch of issues in this file, will address later

import { isBundleSectionSchedule, isBunkJamboreeSectionSchedule } from "@/types/scheduling/schedulingTypeGuards";
import { ActivityPreferences, AssigneeActivityPreferences, BlockActivityPreferences, SectionSchedule } from "@/types/scheduling/schedulingTypes";
import { getActivityName, getBlockIndexFromNum, getBlocksInOrder } from "@/types/scheduling/schedulingUtils";
import { AGE_GROUPS, AgeGroup, Attendee, Bunk, CamperAttendee } from "@/types/sessions/sessionTypes";
import { UUIDV4 } from "@/types/utils/idTypes";
import { toRecord } from "@/utils/data/toRecord";

/** Stored for activities that haven't been ranked, so they sort after every ranked one. Shown as a blank field. */
export const UNRANKED = Infinity;

export interface PreferenceOption {
  /** Program area ID in bundle sections, activity name in jamboree sections */
  key: string;
  label: string;
}

export interface PreferenceOwner {
  /** Camper ID, or bunk number in bunk jamboree sections */
  id: UUIDV4 | number;
  name: string;
  bunkId: UUIDV4;
}

/** Everyone who ranks the same activities: a whole block, or one age group of a block in bundle sections. */
export interface PreferenceGroup {
  id: string;
  blockId: UUIDV4;
  /** e.g. "Block A 9:00 AM - 10:00 AM" */
  blockLabel: string;
  ageGroup?: AgeGroup;
  options: PreferenceOption[];
  owners: PreferenceOwner[];
}

/** Text typed into the rank fields (or read from a CSV), by block, owner and option. Only holds edited fields. */
export type PreferenceEdits = Record<string, Record<number, Record<string, string>>>;

/** Ranks to save, by block, owner and option. null clears a rank. */
export type PreferenceChanges = Record<string, Record<number, Record<string, number | null>>>;

function toOwners(campers: CamperAttendee[], bunksById: Record<UUIDV4, Bunk>): PreferenceOwner[] {
  return campers
    .map(({ attendeeId, bunkId, snapshot: { name } }) => ({
      id: attendeeId,
      name: `${name.lastName}, ${name.firstName}`,
      bunkId,
    }))
    .sort((a, b) => bunksById[a.bunkId].bunkNum - bunksById[b.bunkId].bunkNum || a.name.localeCompare(b.name) || a.id - b.id);
}

function toOptions(options: PreferenceOption[]): PreferenceOption[] {
  return Array.from(new Map(options.map(option => [option.key, option])).values());
}

/** Blocks without activities are left out, since there's nothing to rank in them. */
export function getPreferenceGroups(schedule: SectionSchedule, attendees: Attendee[], bunks: Bunk[]): PreferenceGroup[] {
  const campers = attendees.filter(attendee => attendee.role === "CAMPER");
  const bunksById = toRecord(bunks, bunk => bunk.bunkId);

  return getBlocksInOrder(schedule.blocks).flatMap(([blockId], index): PreferenceGroup[] => {
    const { startTime, endTime } = schedule.blocks[blockId];
    const blockLabel = `Block ${getBlockIndexFromNum(index)} ${startTime.format("h:mm A")} - ${endTime.format("h:mm A")}`;

    if (isBundleSectionSchedule(schedule)) {
      const activities = Object.values(schedule.blocks[blockId].activities);
      return AGE_GROUPS.map(ageGroup => ({
        id: `${blockId}-${ageGroup}`,
        blockId,
        blockLabel,
        ageGroup,
        options: toOptions(activities
          .filter(activity => activity.ageGroup === ageGroup)
          .map(activity => ({ key: activity.programAreaId, label: getActivityName(activity) }))),
        owners: toOwners(campers.filter(camper => camper.ageGroup === ageGroup), bunksById),
      })).filter(group => group.options.length > 0);
    }

    const options = toOptions(Object.values(schedule.blocks[blockId].activities)
      .map(activity => ({ key: activity.name, label: activity.name })));
    if (options.length === 0) return [];
    const owners = isBunkJamboreeSectionSchedule(schedule)
      ? bunks
        .sort((a, b) => a.bunkNum - b.bunkNum)
        .map(({ bunkNum, bunkId }) => ({ id: bunkId, name: `Bunk ${bunkNum}`, bunkId }))
      : toOwners(campers, bunksById);
    return [{ id: blockId, blockId, blockLabel, options, owners }];
  });
}

/** Activities can be named after built-in properties such as "constructor", so only the object's own keys count. */
export function getOwn<T>(record: Record<string, T> | undefined, key: string): T | undefined {
  return record && Object.hasOwn(record, key) ? record[key] : undefined;
}

/** Sorts higher choices first. Activities without a stored rank sort the same as ones stored as unranked. */
export function compareRanks(ranks: AssigneeActivityPreferences, activityIdA: UUIDV4, activityIdB: UUIDV4): number {
  const rankA = ranks[activityIdA] ?? UNRANKED;
  const rankB = ranks[activityIdB] ?? UNRANKED;
  return rankA === rankB ? 0 : rankA - rankB;
}

/** Unranked activities are stored as Infinity or not at all; both show as blank. */
export function formatRank(rank: number | undefined): string {
  return rank !== undefined && Number.isFinite(rank) ? String(rank) : "";
}

/** Whether two saved rows show the same ranks. Activities that are only unranked in one of them don't count. */
export function hasSameRanks(a: Record<string, number> = {}, b: Record<string, number> = {}): boolean {
  return [...Object.keys(a), ...Object.keys(b)].every(key => formatRank(getOwn(a, key)) === formatRank(getOwn(b, key)));
}

export function getSavedRanks(preferences: ActivityPreferences, group: PreferenceGroup, ownerId: UUIDV4 | number): Record<string, string> {
  // @ts-expect-error - TypeScript issue
  const ranks = preferences.blocks[group.blockId]?.[ownerId];
  return Object.fromEntries(group.options.map(({ key }) => [key, formatRank(getOwn(ranks, key))]));
}

/** Checks one owner's ranks. Returns what's wrong with them, or null if they can be saved. Blanks are allowed. */
export function getRankError(options: PreferenceOption[], ranks: Record<string, string>): string | null {
  const optionByRank = new Map<number, string>();
  for (const { key, label } of options) {
    const text = (ranks[key] ?? "").trim();
    if (text === "") continue;
    const rank = /^\d+$/.test(text) ? Number(text) : NaN;
    if (!(rank >= 1 && rank <= options.length)) {
      return `"${text}" for ${label} must be a whole number from 1 to ${options.length}`;
    }
    const other = optionByRank.get(rank);
    if (other !== undefined) return `${other} and ${label} are both ranked ${rank}`;
    optionByRank.set(rank, label);
  }
  return null;
}

/**
 * Compares the draft's edits to the saved ranks. Edits that match what's saved, or are for blocks, activities or
 * people that are no longer in the section, are ignored.
 */
export function reviewEdits(groups: PreferenceGroup[], preferences: ActivityPreferences, draft: PreferencesDraft) {
  const changes: PreferenceChanges = {};
  const invalidOwnersByGroupId: Record<string, PreferenceOwner[]> = {};
  /** Owners whose saved ranks were changed by someone else since they were first edited here */
  const conflictingOwnersByGroupId: Record<string, PreferenceOwner[]> = {};
  for (const group of groups) {
    for (const owner of group.owners) {
      const ownerEdits = draft.edits[group.blockId]?.[owner.id];
      if (!ownerEdits) continue;
      const saved = getSavedRanks(preferences, group, owner.id);
      const changedKeys = group.options.map(({ key }) => key)
        .filter(key => {
          const edit = getOwn(ownerEdits, key);
          return edit !== undefined && edit.trim() !== saved[key];
        });
      if (changedKeys.length === 0) continue;
      if (getRankError(group.options, { ...saved, ...ownerEdits })) {
        (invalidOwnersByGroupId[group.id] ??= []).push(owner);
      }
      const original = draft.original[group.blockId]?.[owner.id];
      if (original && !hasSameRanks(original, preferences.blocks[group.blockId]?.[owner.id])) {
        (conflictingOwnersByGroupId[group.id] ??= []).push(owner);
      }
      (changes[group.blockId] ??= {})[owner.id] = Object.fromEntries(changedKeys.map(key => {
        const text = ownerEdits[key].trim();
        return [key, text === "" ? null : Number(text)];
      }));
    }
  }
  return { changes, invalidOwnersByGroupId, conflictingOwnersByGroupId, hasChanges: Object.keys(changes).length > 0 };
}

/** Later edits win; fields only in the earlier ones are kept. */
export function mergeEdits(current: PreferenceEdits, next: PreferenceEdits): PreferenceEdits {
  const merged = { ...current };
  for (const [blockId, owners] of Object.entries(next)) {
    merged[blockId] = { ...merged[blockId] };
    for (const [ownerId, ranks] of Object.entries(owners)) {
      merged[blockId][Number(ownerId)] = { ...merged[blockId][Number(ownerId)], ...ranks };
    }
  }
  return merged;
}

/** Saved ranks by block and owner */
export type SavedPreferences = Record<string, BlockActivityPreferences>;

/** Edits that haven't been saved yet, and the saved ranks they were made to. */
export interface PreferencesDraft {
  edits: PreferenceEdits;
  /** What was saved when each owner was first edited, to show when someone else has changed it since */
  original: SavedPreferences;
  /** What saving compares with. Same as original, until a conflict has been reported for the owner. */
  base: SavedPreferences;
}

export const EMPTY_DRAFT: PreferencesDraft = { edits: {}, original: {}, base: {} };

/** Copies the saved ranks of every owner in the edits. Existing entries are kept unless overwrite is set. */
function copySavedRanks(current: SavedPreferences, edits: Record<string, Record<number, unknown>>, saved: SavedPreferences, overwrite = false): SavedPreferences {
  const updated = { ...current };
  for (const [blockId, owners] of Object.entries(edits)) {
    updated[blockId] = { ...updated[blockId] };
    for (const ownerId of Object.keys(owners).map(Number)) {
      if (overwrite || !updated[blockId][ownerId]) updated[blockId][ownerId] = saved[blockId]?.[ownerId] ?? {};
    }
  }
  return updated;
}

export function addEdits(draft: PreferencesDraft, edits: PreferenceEdits, saved: SavedPreferences): PreferencesDraft {
  const updated: PreferencesDraft = {
    edits: mergeEdits(draft.edits, edits),
    original: copySavedRanks(draft.original, edits, saved),
    base: copySavedRanks(draft.base, edits, saved),
  };
  // Forget owners whose edits all match what's saved, or they'd show up as unsaved changes once someone else changes them.
  // Otherwise every edit is kept, so blank cells in an import still count as intended when saving.
  // Earlier edits are checked too, since someone else may have saved the same ranks in the meantime.
  for (const [blockId, owners] of Object.entries(updated.edits)) {
    // Copied, so this doesn't change the current draft
    updated.edits[blockId] = { ...owners };
    updated.original[blockId] = { ...updated.original[blockId] };
    updated.base[blockId] = { ...updated.base[blockId] };
    for (const ownerId of Object.keys(owners).map(Number)) {
      const savedRanks = saved[blockId]?.[ownerId];
      const isSaved = Object.entries(updated.edits[blockId][ownerId])
        .every(([key, text]) => text.trim() === formatRank(getOwn(savedRanks, key)));
      if (!isSaved) continue;
      delete updated.edits[blockId][ownerId];
      delete updated.original[blockId][ownerId];
      delete updated.base[blockId][ownerId];
    }
  }
  return updated;
}

/** After a conflict was reported, saving the same changes again replaces what's saved now. */
export function acceptConflict(draft: PreferencesDraft, changes: PreferenceChanges, saved: SavedPreferences): PreferencesDraft {
  return { ...draft, base: copySavedRanks(draft.base, changes, saved, true) };
}

/** Adds an activity as unranked for each owner, keeping every rank that's already there. */
export function addUnrankedOption(blockPreferences: BlockActivityPreferences | undefined, ownerIds: number[], optionKey: string): BlockActivityPreferences {
  const updated: BlockActivityPreferences = { ...blockPreferences };
  for (const ownerId of ownerIds) {
    updated[ownerId] = { [optionKey]: UNRANKED, ...updated[ownerId] };
  }
  return updated;
}
