import { CsvError, Info, parse } from "csv-parse/sync";
import { z } from "zod";
import { ActivityPreferences } from "@/types/scheduling/schedulingTypes";
import { getRankError, getSavedRanks, PreferenceEdits, PreferenceGroup, PreferenceOption, PreferenceOwner } from "@/features/scheduling/preferences/preferenceGroups";

type OwnerType = "CAMPER" | "BUNK";

const ID_COLUMN: Record<OwnerType, string> = { CAMPER: "Camper ID", BUNK: "Bunk" };
// Only there to make the file readable; ignored when importing
const INFO_COLUMNS: Record<OwnerType, string[]> = { CAMPER: ["Name", "Camper Bunk"], BUNK: [] };

export interface PreferencesCsvError {
  /** Line in the file, counting the header as line 1 */
  line: number;
  message: string;
}

export interface ParsedPreferencesCsv {
  edits: PreferenceEdits;
  /** Number of campers or bunks with at least one rank in the file */
  ownerCount: number;
  errors: PreferencesCsvError[];
}

// Has the block's times so that a file made before blocks were added or moved is rejected instead of landing in the wrong block
function getColumns(group: PreferenceGroup): { option: PreferenceOption; column: string }[] {
  const used = new Set<string>();
  return group.options.map(option => {
    // Reading a CSV trims its columns, so activities saved with names that differ only in surrounding spaces are numbered
    const name = `${group.blockLabel}: ${option.key.trim()}`.trim();
    let column = name;
    for (let i = 2; used.has(column); i++) column = `${name} (${i})`;
    used.add(column);
    return { option, column };
  });
}

function getColumnNames(groups: PreferenceGroup[]) {
  return Array.from(new Set(groups.flatMap(group => getColumns(group).map(({ column }) => column))));
}

function getOwners(groups: PreferenceGroup[]) {
  return new Map<number, PreferenceOwner>(groups.flatMap(group => group.owners.map(owner => [owner.id, owner] as const)));
}

/** Spreadsheets run text starting with these characters as a formula; a leading apostrophe keeps it as text. */
function escapeFormula(value: string) {
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}

function toCsvField(value: string) {
  return /[",\r\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value;
}

/** One row per camper (or bunk) and one column per activity, filled in with the saved ranks. */
export function createPreferencesCsv(groups: PreferenceGroup[], ownerType: OwnerType, preferences: ActivityPreferences): string {
  const columns = getColumnNames(groups);
  const rows = Array.from(getOwners(groups).values(), owner => {
    const ranks: Record<string, string> = {};
    for (const group of groups) {
      if (!group.owners.some(({ id }) => id === owner.id)) continue;
      const saved = getSavedRanks(preferences, group, owner.id);
      getColumns(group).forEach(({ option, column }) => { ranks[column] = saved[option.key]; });
    }
    const info = ownerType === "CAMPER" ? [escapeFormula(owner.name), String(owner.bunkNum)] : [];
    return [String(owner.id), ...info, ...columns.map(column => ranks[column] ?? "")];
  });
  return [[ID_COLUMN[ownerType], ...INFO_COLUMNS[ownerType], ...columns], ...rows]
    .map(row => row.map(toCsvField).join(",") + "\r\n")
    .join("");
}

function getHeaderErrors(header: string[], groups: PreferenceGroup[], ownerType: OwnerType): string[] {
  const idColumn = ID_COLUMN[ownerType];
  const errors: string[] = [];
  if (!header.includes(idColumn)) errors.push(`Missing column: ${idColumn}`);

  const duplicates = new Set(header.filter((column, i) => column !== "" && header.indexOf(column) !== i));
  duplicates.forEach(column => errors.push(`Column appears more than once: ${column}`));

  const known = new Set([idColumn, ...INFO_COLUMNS[ownerType], ...getColumnNames(groups)]);
  header.filter(column => column !== "" && !known.has(column))
    .forEach(column => errors.push(`Column doesn't match an activity in this section: ${column}`));

  // Whole blocks can be left out, but with only part of a block it's unclear whether the rest is unranked
  const missing = new Set(groups.flatMap(group => {
    const columns = getColumns(group).map(({ column }) => column);
    const absent = columns.filter(column => !header.includes(column));
    return absent.length < columns.length ? absent : [];
  }));
  missing.forEach(column => errors.push(`Missing column: ${column}`));
  return errors;
}

/**
 * Reads a filled-in template. Where a camper (or bunk) has any rank in a block, the file replaces all of their
 * ranks for that block; where they have none, their existing ranks are left alone.
 */
export function parsePreferencesCsv(text: string, groups: PreferenceGroup[], ownerType: OwnerType): ParsedPreferencesCsv {
  const result: ParsedPreferencesCsv = { edits: {}, ownerCount: 0, errors: [] };
  const addError = (line: number, message: string) => result.errors.push({ line, message });

  let rows: { record: string[]; info: Info }[];
  try {
    // Row lengths are checked below, so that every bad row is reported instead of only the first
    rows = parse(text, { bom: true, info: true, trim: true, skip_empty_lines: true, relax_column_count: true }) as unknown as typeof rows;
  } catch (error) {
    addError(error instanceof CsvError && typeof error.lines === "number" ? error.lines : 1, "This line isn't valid CSV. Check for unmatched quotes.");
    return result;
  }
  if (rows.length === 0) {
    addError(1, "The file is empty");
    return result;
  }

  const header = rows[0].record;
  getHeaderErrors(header, groups, ownerType).forEach(message => addError(1, message));
  if (result.errors.length > 0) return result;

  const idColumn = ID_COLUMN[ownerType];
  const IdSchema = z.string()
    .regex(/^\d+$/, `${idColumn} must be a number`)
    .transform(Number);
  const infoColumns = new Set([idColumn, ...INFO_COLUMNS[ownerType]]);
  // Some programs leave out empty cells at the end of a row, but a row has to at least say who it's for
  const minColumns = header.indexOf(idColumn) + 1;
  const owners = getOwners(groups);
  const lineByOwnerId = new Map<number, number>();

  for (const { record, info: { lines: line } } of rows.slice(1)) {
    if (record.every(value => value === "")) continue;
    if (record.length < minColumns || record.slice(header.length).some(value => value !== "")) {
      addError(line, `Expected ${header.length} columns but found ${record.length}`);
      continue;
    }

    const values = Object.fromEntries(header.map((column, i) => [column, record[i] ?? ""]));
    const idResult = IdSchema.safeParse(values[idColumn]);
    if (!idResult.success) {
      addError(line, idResult.error.issues[0].message);
      continue;
    }
    const ownerId = idResult.data;
    const owner = owners.get(ownerId);
    if (!owner) {
      addError(line, `${idColumn} ${ownerId} isn't in this section`);
      continue;
    }
    const previousLine = lineByOwnerId.get(ownerId);
    if (previousLine !== undefined) {
      addError(line, `${idColumn} ${ownerId} is already on line ${previousLine}`);
      continue;
    }
    lineByOwnerId.set(ownerId, line);

    const ownerGroups = groups.filter(group => group.owners.some(({ id }) => id === ownerId));
    const ownColumns = new Set(getColumnNames(ownerGroups));
    header.filter(column => values[column] !== "" && column !== "" && !infoColumns.has(column) && !ownColumns.has(column))
      .forEach(column => addError(line, `${owner.name} can't rank "${column}" because it's for the other age group`));

    let hasRanks = false;
    for (const group of ownerGroups) {
      const ranks = Object.fromEntries(getColumns(group).map(({ option, column }) => [option.key, values[column] ?? ""]));
      if (Object.values(ranks).every(rank => rank === "")) continue;
      hasRanks = true;
      const error = getRankError(group.options, ranks);
      if (error) addError(line, `${owner.name}, ${group.blockLabel}: ${error}`);
      (result.edits[group.blockId] ??= {})[ownerId] = ranks;
    }
    if (hasRanks) result.ownerCount++;
  }

  if (result.errors.length === 0 && result.ownerCount === 0) addError(1, "The file has no ranks in it");
  return result;
}
