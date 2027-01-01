/**
 * One-off migration for sessions created before #311, which the app can no longer load. It changes:
 *  - bunks/{bunkNum} to bunks/{UUID} with a bunkNum field
 *  - attendees' bunk (a number) to bunkId
 *  - night schedules from bunk number keys to bunk ID keys
 *  - bunk jamboree schedules (working and published) from bunkNums to bunkIds
 *  - activity preferences from program area ID or activity name keys to activity ID keys, and from bunk number keys to
 *    bunk ID keys in bunk jamborees. Adds their type, and creates the document if a section has none.
 *
 * It only prints what it would do unless --write is given, and needs --real-project to use anything but an emulator:
 *
 *   FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 npx tsx scripts/migrate-bunk-uuids.ts --project camp-starfish [--write]
 *   npx tsx scripts/migrate-bunk-uuids.ts --project <id> --real-project <id> [--write]
 *
 * Run it while nobody is using the app. Documents changed while it runs aren't overwritten: that session fails and can be
 * run again. Data that is already converted is left alone, so it's safe to run any number of times. A new bunk ID is
 * derived from the session ID and bunk number, so a rerun after a failure finds the same bunks again. If either copy of
 * a bunk was changed in between, the session is skipped until the outdated copy is deleted by hand.
 *
 * A session with ranks or assignments that can't be converted is reported and skipped. --drop-unmapped converts it
 * without them. Other options: --session <id> for a single session.
 */
import { createHash } from "node:crypto";
import { isDeepStrictEqual, parseArgs } from "node:util";
import { initializeApp } from "firebase-admin/app";
import { DocumentData, DocumentReference, DocumentSnapshot, FieldValue, Firestore, getFirestore, UpdateData } from "firebase-admin/firestore";
import { v4 } from "uuid";
import { RootLevelCollection, SectionsSubcollection, SessionsSubcollection } from "@/data/firestore/types/collections";
import { isSchedulingSectionType } from "@/types/sessions/sessionTypeGuards";
import { UUIDV4Schema } from "@/types/utils/idTypes";

/** Firestore allows 500 writes per batch */
const MAX_BATCH_WRITES = 400;

interface SessionPlan {
  creates: { ref: DocumentReference; data: DocumentData }[];
  updates: { snapshot: DocumentSnapshot; data: UpdateData<DocumentData> }[];
  /** Old bunk documents, deleted last because the bunk numbers come from them */
  deletes: DocumentSnapshot[];
  /** Things worth knowing that don't lose any data */
  notes: string[];
  /** Ranks and assignments that would be lost. Only converted with --drop-unmapped. */
  unmapped: string[];
  /** Problems that have to be fixed by hand first */
  blockers: string[];
}

type Ranks = Record<string, number>;

const isUUID = (id: string) => UUIDV4Schema.safeParse(id).success;
const isRanked = (ranks: Ranks) => Object.values(ranks).some(Number.isFinite);

function getNewBunkId(sessionId: string, bunkNum: number): string {
  return v4({ random: createHash("sha256").update(`${sessionId}/bunks/${bunkNum}`).digest().subarray(0, 16) });
}

function getPlanSize(plan: SessionPlan): number {
  return plan.creates.length + plan.updates.length + plan.deletes.length;
}

async function planSession(session: DocumentSnapshot): Promise<SessionPlan> {
  const plan: SessionPlan = { creates: [], updates: [], deletes: [], notes: [], unmapped: [], blockers: [] };
  const [bunks, attendees, nightSchedules, sections] = await Promise.all(
    [SessionsSubcollection.BUNKS, SessionsSubcollection.ATTENDEES, SessionsSubcollection.NIGHT_SCHEDULES, SessionsSubcollection.SECTIONS]
      .map(async (name) => (await session.ref.collection(name).get()).docs)
  );

  const bunkIdByNum = planBunks(session.ref, bunks, attendees, plan);
  for (const attendee of attendees) planAttendee(attendee, bunkIdByNum, plan);
  for (const nightSchedule of nightSchedules) planNightSchedule(nightSchedule, bunkIdByNum, plan);
  for (const section of sections) {
    if (!isSchedulingSectionType(section.get("type"))) continue;
    const [schedule, publishedSchedule, preferences] = await session.ref.firestore.getAll(
      ...[SectionsSubcollection.SCHEDULE, SectionsSubcollection.PUBLISHED_SCHEDULE, SectionsSubcollection.ACTIVITY_PREFERENCES]
        .map((name) => section.ref.collection(name).doc(name))
    );
    if (!schedule.exists) plan.notes.push(`section ${section.id} has no schedule`);
    planSchedule(schedule, section, bunkIdByNum, plan);
    planSchedule(publishedSchedule, section, bunkIdByNum, plan);
    planPreferences(preferences, section, schedule, bunkIdByNum, plan);
  }
  return plan;
}

function planBunks(sessionRef: DocumentReference, bunks: DocumentSnapshot[], attendees: DocumentSnapshot[], plan: SessionPlan): Map<number, string> {
  const bunksRef = sessionRef.collection(SessionsSubcollection.BUNKS);
  const bunkIdByNum = new Map<number, string>();
  for (const bunk of bunks.filter(({ id }) => isUUID(id))) {
    bunkIdByNum.set(bunk.get("bunkNum"), bunk.id);
  }

  for (const bunk of bunks.filter(({ id }) => !isUUID(id))) {
    if (!/^[1-9]\d*$/.test(bunk.id)) {
      plan.blockers.push(`bunk "${bunk.id}" is neither a bunk number nor a UUID`);
      continue;
    }
    const bunkNum = Number(bunk.id);
    const bunkId = getNewBunkId(sessionRef.id, bunkNum);
    const existingId = bunkIdByNum.get(bunkNum);
    if (existingId !== undefined && existingId !== bunkId) {
      plan.blockers.push(`bunk ${bunkNum} exists twice: as ${bunk.ref.path} and as ${existingId}`);
      continue;
    }
    const newData = { ...bunk.data(), bunkNum };
    // It exists already if an earlier run stopped partway
    const existingData = bunks.find(({ id }) => id === existingId)?.data();
    if (existingData === undefined) {
      plan.creates.push({ ref: bunksRef.doc(bunkId), data: newData });
    } else if (!isDeepStrictEqual(existingData, newData)) {
      plan.blockers.push(`bunk ${bunkNum} was changed after an earlier run copied it. Delete the outdated copy and run this again:\n`
        + `    old: ${bunk.ref.path} ${JSON.stringify(newData)}\n    new: ${bunksRef.doc(bunkId).path} ${JSON.stringify(existingData)}`);
      continue;
    }
    bunkIdByNum.set(bunkNum, bunkId);
    plan.deletes.push(bunk);
  }

  // Attendees could be in a bunk without a document, which the app now needs
  const missingBunkNums = new Set(attendees.filter(needsBunkId).map((attendee) => attendee.get("bunk")).filter((bunkNum) => isBunkNum(bunkNum) && !bunkIdByNum.has(bunkNum)));
  for (const bunkNum of missingBunkNums) {
    const members = attendees.filter((attendee) => needsBunkId(attendee) && attendee.get("bunk") === bunkNum);
    const staff = members.filter((member) => member.get("role") === "STAFF");
    const lead = staff.find((member) => member.get("isLeadBunkCounselor"));
    const bunkId = getNewBunkId(sessionRef.id, bunkNum);
    plan.creates.push({
      ref: bunksRef.doc(bunkId),
      data: {
        bunkNum,
        leadCounselorId: lead ? Number(lead.id) : 0,
        counselorIds: staff.map((member) => Number(member.id)),
        camperIds: members.filter((member) => member.get("role") === "CAMPER").map((member) => Number(member.id)),
      },
    });
    bunkIdByNum.set(bunkNum, bunkId);
    plan.notes.push(`bunk ${bunkNum} has no document, so it's created from its ${members.length} attendee(s)`);
  }
  return bunkIdByNum;
}

const isBunkNum = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value >= 1;
const needsBunkId = (attendee: DocumentSnapshot) => ["CAMPER", "STAFF"].includes(attendee.get("role")) && attendee.get("bunkId") === undefined;

function planAttendee(attendee: DocumentSnapshot, bunkIdByNum: Map<number, string>, plan: SessionPlan) {
  if (!needsBunkId(attendee)) return;
  const bunkId = bunkIdByNum.get(attendee.get("bunk"));
  if (bunkId === undefined) {
    plan.blockers.push(`attendee ${attendee.id} has no usable bunk (${JSON.stringify(attendee.get("bunk"))})`);
    return;
  }
  plan.updates.push({ snapshot: attendee, data: { bunkId, bunk: FieldValue.delete() } });
}

function planNightSchedule(nightSchedule: DocumentSnapshot, bunkIdByNum: Map<number, string>, plan: SessionPlan) {
  const bunks: Record<string, Record<string, number[]>> = nightSchedule.get("bunks") ?? {};
  if (Object.keys(bunks).every(isUUID)) return;
  const newBunks = Object.fromEntries(Object.entries(bunks).filter(([key]) => isUUID(key)));
  for (const [key, positions] of Object.entries(bunks).filter(([key]) => !isUUID(key))) {
    const bunkId = bunkIdByNum.get(Number(key));
    const isEmpty = Object.values(positions).every((ids) => ids.length === 0);
    if (bunkId !== undefined && !(bunkId in newBunks)) {
      newBunks[bunkId] = positions;
    } else if (!isEmpty) {
      plan.unmapped.push(`night schedule ${nightSchedule.id}: bunk ${key} ${bunkId === undefined ? "doesn't exist" : "is also saved under its ID"}: ${JSON.stringify(positions)}`);
    } else {
      plan.notes.push(`night schedule ${nightSchedule.id}: left out bunk ${key}, which had nobody assigned`);
    }
  }
  plan.updates.push({ snapshot: nightSchedule, data: { bunks: newBunks } });
}

function planSchedule(schedule: DocumentSnapshot, section: DocumentSnapshot, bunkIdByNum: Map<number, string>, plan: SessionPlan) {
  const blocks: Record<string, DocumentData> = schedule.get("blocks") ?? {};
  let hasChanges = false;
  const newBlocks = Object.fromEntries(Object.entries(blocks).map(([blockId, block]) => [blockId, {
    ...block,
    activities: Object.fromEntries(Object.entries<DocumentData>(block.activities).map(([activityId, activity]) => {
      if (!("bunkNums" in activity)) return [activityId, activity];
      hasChanges = true;
      const { bunkNums, ...rest } = activity;
      const bunkIds: string[] = [...(activity.bunkIds ?? [])];
      for (const bunkNum of bunkNums) {
        const bunkId = bunkIdByNum.get(bunkNum);
        if (bunkId === undefined) {
          plan.unmapped.push(`section ${section.id} ${schedule.id}: bunk ${bunkNum} in ${activity.name} doesn't exist`);
        } else {
          bunkIds.push(bunkId);
        }
      }
      return [activityId, { ...rest, bunkIds }];
    })),
  }]));
  if (hasChanges) plan.updates.push({ snapshot: schedule, data: { blocks: newBlocks } });
}

function planPreferences(preferences: DocumentSnapshot, section: DocumentSnapshot, schedule: DocumentSnapshot, bunkIdByNum: Map<number, string>, plan: SessionPlan) {
  const type = section.get("type");
  if (!preferences.exists) {
    plan.creates.push({ ref: preferences.ref, data: { type, blocks: {} } });
    return;
  }

  const blocks: Record<string, Record<string, Ranks>> = preferences.get("blocks") ?? {};
  let hasChanges = preferences.get("type") === undefined || preferences.get("blocks") === undefined;
  let numUnrankedLeftOut = 0;
  const newBlocks: typeof blocks = {};
  for (const [blockId, owners] of Object.entries(blocks)) {
    const label = `section ${section.id} preferences, block ${blockId}`;
    const activities: Record<string, DocumentData> | undefined = schedule.get("blocks")?.[blockId]?.activities;
    if (!activities) {
      hasChanges = true;
      if (Object.values(owners).some(isRanked)) plan.unmapped.push(`${label}: the block doesn't exist, but has ranks: ${JSON.stringify(owners)}`);
      else plan.notes.push(`${label}: left out, because the block doesn't exist and nothing is ranked in it`);
      continue;
    }

    newBlocks[blockId] = {};
    for (const [ownerKey, ranks] of Object.entries(owners)) {
      const owner = `${type === "BUNK-JAMBO" ? "bunk" : "camper"} ${ownerKey}`;
      const newRanks: Ranks = {};
      // hasOwn, since an activity can be named after a built-in property such as "constructor"
      for (const key of Object.keys(ranks).filter((key) => Object.hasOwn(activities, key))) newRanks[key] = ranks[key];
      for (const key of Object.keys(ranks).filter((key) => !Object.hasOwn(activities, key))) {
        hasChanges = true;
        // More than one activity can match in older data. The rank applied to all of them, so it still does.
        const activityIds = Object.keys(activities).filter((id) => activities[id][type === "BUNDLE" ? "programAreaId" : "name"] === key);
        if (activityIds.length === 0) {
          if (Number.isFinite(ranks[key])) plan.unmapped.push(`${label}: ${owner} ranked "${key}" ${ranks[key]}, which isn't an activity in the block`);
          else numUnrankedLeftOut++;
        }
        for (const activityId of activityIds) {
          if (!Number.isFinite(newRanks[activityId])) {
            newRanks[activityId] = ranks[key];
          } else if (Number.isFinite(ranks[key]) && ranks[key] !== newRanks[activityId]) {
            plan.unmapped.push(`${label}: ${owner} ranked "${key}" ${ranks[key]}, but also ${newRanks[activityId]} under its ID`);
          }
        }
      }

      const newOwnerKey = type !== "BUNK-JAMBO" || isUUID(ownerKey) ? ownerKey : bunkIdByNum.get(Number(ownerKey));
      if (newOwnerKey !== ownerKey) hasChanges = true;
      if (newOwnerKey !== undefined && !(newOwnerKey !== ownerKey && newOwnerKey in owners)) {
        newBlocks[blockId][newOwnerKey] = newRanks;
      } else if (isRanked(ranks)) {
        plan.unmapped.push(`${label}: ${owner} ${newOwnerKey === undefined ? "doesn't exist" : "is also saved under its ID"}, but has ranks: ${JSON.stringify(ranks)}`);
      } else {
        numUnrankedLeftOut++;
      }
    }
  }
  if (numUnrankedLeftOut > 0) {
    plan.notes.push(`section ${section.id} preferences: left out ${numUnrankedLeftOut} entries without ranks for bunks or activities that don't exist`);
  }
  if (hasChanges) plan.updates.push({ snapshot: preferences, data: { type: preferences.get("type") ?? type, blocks: newBlocks } });
}

/** Bunks are created first and deleted last, so a run that stops partway can be repeated. */
async function applyPlan(db: Firestore, plan: SessionPlan) {
  const writes = [
    ...plan.creates.map(({ ref, data }) => (batch: FirebaseFirestore.WriteBatch) => batch.create(ref, data)),
    ...plan.updates.map(({ snapshot, data }) => (batch: FirebaseFirestore.WriteBatch) => batch.update(snapshot.ref, data, { lastUpdateTime: snapshot.updateTime })),
    ...plan.deletes.map((snapshot) => (batch: FirebaseFirestore.WriteBatch) => batch.delete(snapshot.ref, { lastUpdateTime: snapshot.updateTime })),
  ];
  for (let i = 0; i < writes.length; i += MAX_BATCH_WRITES) {
    const batch = db.batch();
    writes.slice(i, i + MAX_BATCH_WRITES).forEach((write) => write(batch));
    await batch.commit();
    console.log(`  saved ${Math.min(i + MAX_BATCH_WRITES, writes.length)} of ${writes.length} writes`);
  }
}

function describePlan(plan: SessionPlan): string {
  const counts: Record<string, number> = {};
  const count = (label: string) => counts[label] = (counts[label] ?? 0) + 1;
  plan.creates.forEach(({ ref }) => count(`new ${ref.parent.id}`));
  plan.updates.forEach(({ snapshot }) => count(snapshot.ref.parent.id));
  plan.deletes.forEach(({ ref }) => count(`old ${ref.parent.id} to delete`));
  return Object.entries(counts).map(([label, n]) => `${n} ${label}`).join(", ");
}

async function main() {
  const { values: args } = parseArgs({
    options: {
      project: { type: "string" },
      "real-project": { type: "string" },
      session: { type: "string" },
      write: { type: "boolean", default: false },
      "drop-unmapped": { type: "boolean", default: false },
    },
  });
  const projectId = args.project;
  const emulatorHost = process.env.FIRESTORE_EMULATOR_HOST;
  if (!projectId) throw new Error("--project <id> is required");
  if (!emulatorHost && args["real-project"] !== projectId) {
    throw new Error(`FIRESTORE_EMULATOR_HOST isn't set, so this would use the real project "${projectId}". Add --real-project ${projectId} if that's what you want.`);
  }
  if (emulatorHost && args["real-project"]) {
    throw new Error("--real-project was given, but FIRESTORE_EMULATOR_HOST is set, so this would use the emulator. Unset one of them.");
  }

  console.log(`Project: ${projectId} (${emulatorHost ? `emulator at ${emulatorHost}` : "REAL PROJECT"})`);
  console.log(args.write ? "Mode: WRITE" : "Mode: dry run, nothing is written. Add --write to migrate.");

  const db = getFirestore(initializeApp({ projectId }));
  const sessionsRef = db.collection(RootLevelCollection.SESSIONS);
  const sessions = args.session ? [await sessionsRef.doc(args.session).get()] : (await sessionsRef.get()).docs;
  if (sessions.some((session) => !session.exists)) throw new Error(`Session ${args.session} doesn't exist`);

  const totals = { migrated: 0, unchanged: 0, skipped: 0, failed: 0 };
  for (const session of sessions) {
    console.log(`\nSession "${session.get("name")}" (${session.id})`);
    try {
      const plan = await planSession(session);
      plan.notes.forEach((note) => console.log(`  note: ${note}`));
      plan.unmapped.forEach((message) => console.log(`  ${args["drop-unmapped"] ? "DROPPED" : "CAN'T CONVERT"}: ${message}`));
      plan.blockers.forEach((message) => console.log(`  FIX BY HAND: ${message}`));

      if (plan.blockers.length > 0 || (plan.unmapped.length > 0 && !args["drop-unmapped"])) {
        console.log("  skipped, nothing is changed in this session");
        totals.skipped++;
      } else if (getPlanSize(plan) === 0) {
        console.log("  already up to date");
        totals.unchanged++;
      } else {
        console.log(`  ${args.write ? "migrating" : "would migrate"}: ${describePlan(plan)}`);
        if (args.write) {
          await applyPlan(db, plan);
          if (getPlanSize(await planSession(session)) > 0) throw new Error("some data still has the old shape");
        }
        totals.migrated++;
      }
    } catch (error: unknown) {
      console.log(`  FAILED: ${error instanceof Error ? error.message : error}\n  Nothing is lost: run this again to finish the session.`);
      totals.failed++;
    }
  }
  console.log(`\n${sessions.length} session(s): ${totals.migrated} ${args.write ? "migrated" : "to migrate"}, ${totals.unchanged} already up to date, ${totals.skipped} skipped, ${totals.failed} failed`);
  if (totals.skipped > 0 || totals.failed > 0) process.exitCode = 1;
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
