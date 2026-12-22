import { memo } from "react";
import { Input, Table, Text } from "@mantine/core";
import { ActivityPreferences } from "@/types/scheduling/schedulingTypes";
import {
  formatRank,
  getOwn,
  getRankError,
  hasSameRanks,
  PreferenceGroup,
  PreferenceOwner,
  PreferencesDraft,
} from "@/features/scheduling/preferences/preferenceGroups";

type RankChangeHandler = (
  blockId: string,
  ownerId: number,
  optionKey: string,
  value: string,
) => void;

interface PreferencesTableProps {
  group: PreferenceGroup;
  ownerType: "CAMPER" | "BUNK";
  preferences: ActivityPreferences;
  draft: PreferencesDraft;
  onRankChange: RankChangeHandler;
}

export default function PreferencesTable(props: PreferencesTableProps) {
  const { group, ownerType, preferences, draft, onRankChange } = props;

  if (group.owners.length === 0) {
    return (
      <Text className="p-md italic">
        {ownerType === "BUNK"
          ? "This session has no bunks yet."
          : `This session has no ${group.ageGroup ? `${group.ageGroup} ` : ""}campers yet.`}
      </Text>
    );
  }

  return (
    <Table.ScrollContainer minWidth={600}>
      <Table>
        <Table.Thead>
          <Table.Tr>
            {ownerType === "CAMPER" && <Table.Th>Camper</Table.Th>}
            <Table.Th>Bunk</Table.Th>
            {group.options.map((option) => (
              <Table.Th key={option.key}>{option.label}</Table.Th>
            ))}
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {group.owners.map((owner) => (
            <PreferencesRow
              key={owner.id}
              group={group}
              owner={owner}
              ownerType={ownerType}
              savedRanks={preferences.blocks[group.blockId]?.[owner.id]}
              ownerEdits={draft.edits[group.blockId]?.[owner.id]}
              originalRanks={draft.original[group.blockId]?.[owner.id]}
              onRankChange={onRankChange}
            />
          ))}
        </Table.Tbody>
      </Table>
    </Table.ScrollContainer>
  );
}

interface PreferencesRowProps {
  group: PreferenceGroup;
  owner: PreferenceOwner;
  ownerType: "CAMPER" | "BUNK";
  savedRanks: Record<string, number> | undefined;
  ownerEdits: Record<string, string> | undefined;
  /** What was saved when this row was first edited */
  originalRanks: Record<string, number> | undefined;
  onRankChange: RankChangeHandler;
}

// Memoized so typing in one row doesn't re-render every other camper's fields
const PreferencesRow = memo(function PreferencesRow(
  props: PreferencesRowProps,
) {
  const {
    group,
    owner,
    ownerType,
    savedRanks,
    ownerEdits,
    originalRanks,
    onRankChange,
  } = props;

  const ranks = Object.fromEntries(
    group.options.map(({ key }) => [
      key,
      getOwn(ownerEdits, key) ?? formatRank(getOwn(savedRanks, key)),
    ]),
  );
  // Checked even without edits, so that duplicate ranks already saved are visible
  const error = getRankError(group.options, ranks);
  // The fields show the unsaved edits, so what someone else saved has to be shown separately
  const isChangedByOthers =
    originalRanks !== undefined &&
    !hasSameRanks(originalRanks, savedRanks) &&
    group.options.some(
      ({ key }) => ranks[key].trim() !== formatRank(getOwn(savedRanks, key)),
    );

  return (
    <>
      <Table.Tr>
        {ownerType === "CAMPER" && <Table.Td>{owner.name}</Table.Td>}
        <Table.Td>{owner.bunkNum}</Table.Td>
        {group.options.map((option) => (
          <Table.Td key={option.key}>
            <Input
              className="w-16"
              inputMode="numeric"
              value={ranks[option.key]}
              error={error !== null}
              aria-label={`${owner.name}: rank for ${option.label}`}
              onChange={(event) =>
                onRankChange(
                  group.blockId,
                  owner.id,
                  option.key,
                  event.currentTarget.value,
                )
              }
            />
          </Table.Td>
        ))}
      </Table.Tr>
      {isChangedByOthers && (
        <Table.Tr>
          <Table.Td colSpan={group.options.length + 2}>
            <Text className="text-warning text-sm" role="status">
              {`Someone else changed these ranks. Saved now: ${group.options.map(({ key, label }) => `${label} ${formatRank(getOwn(savedRanks, key)) || "blank"}`).join(", ")}. Saving replaces them with the ranks above.`}
            </Text>
          </Table.Td>
        </Table.Tr>
      )}
      {error && (
        <Table.Tr>
          <Table.Td colSpan={group.options.length + 2}>
            <Text className="text-error text-sm" role="alert">
              {error}
            </Text>
          </Table.Td>
        </Table.Tr>
      )}
    </>
  );
});
