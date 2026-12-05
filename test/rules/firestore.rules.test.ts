/**
 * Tests for the session/schedule rules in firestore.rules.
 * Run with `npm run test:rules` (starts the Firestore emulator, runs these tests, then stops it).
 */
import { after, before, beforeEach, describe, test } from "node:test";
import { readFileSync } from "node:fs";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  RulesTestContext,
  RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  setLogLevel,
  Timestamp,
  updateDoc,
  where,
} from "firebase/firestore";

const SESSION_ID = "session-1";
const OTHER_SESSION_ID = "session-2";
const PUBLISHED_SECTION_ID = "published-section";
const UNPUBLISHED_SECTION_ID = "unpublished-section";

const ADMIN_ID = 1;
const SESSION_STAFF_ID = 2;
const OTHER_STAFF_ID = 3;
const CAMPER_ID = 4;

// Subcollections of a session that follow the same rules as the session itself
const SESSION_SUBCOLLECTIONS = ["attendees", "bunks", "nightSchedules", "freeplays", "daysOffSchedule"];

let testEnv: RulesTestEnvironment;

const admin = () => testEnv.authenticatedContext("admin", { role: "ADMIN", campminderId: ADMIN_ID, isSuperAdmin: false });
const sessionStaff = () => testEnv.authenticatedContext("session-staff", { role: "STAFF", campminderId: SESSION_STAFF_ID });
const otherStaff = () => testEnv.authenticatedContext("other-staff", { role: "STAFF", campminderId: OTHER_STAFF_ID });
const camper = () => testEnv.authenticatedContext("camper", { role: "CAMPER", campminderId: CAMPER_ID });
const unauthenticated = () => testEnv.unauthenticatedContext();

const sessionPath = (sessionId = SESSION_ID) => `sessions/${sessionId}`;
const sectionPath = (sectionId: string) => `${sessionPath()}/sections/${sectionId}`;
const schedulePath = (sectionId: string) => `${sectionPath(sectionId)}/schedule/schedule`;
const preferencesPath = (sectionId: string) => `${sectionPath(sectionId)}/activityPreferences/activityPreferences`;

const read = (context: RulesTestContext, path: string) => getDoc(doc(context.firestore(), path));
const write = (context: RulesTestContext, path: string) => setDoc(doc(context.firestore(), path), { test: true });

before(async () => {
  // The SDK logs every denied request as an error; those are expected here
  setLogLevel("silent");
  testEnv = await initializeTestEnvironment({
    projectId: "camp-starfish-rules-test",
    firestore: { rules: readFileSync("firestore.rules", "utf8") },
  });
});

after(async () => {
  await testEnv.cleanup();
});

beforeEach(async () => {
  await testEnv.clearFirestore();
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    const session = (staff: number[]) => ({
      name: "Session",
      startDate: Timestamp.now(),
      endDate: Timestamp.now(),
      attendeeIds: { admins: [ADMIN_ID], staff, campers: { NAV: [CAMPER_ID], OCP: [] } },
    });
    await setDoc(doc(db, sessionPath()), session([SESSION_STAFF_ID]));
    await setDoc(doc(db, sessionPath(OTHER_SESSION_ID)), session([OTHER_STAFF_ID]));
    await setDoc(doc(db, sectionPath(PUBLISHED_SECTION_ID)), { name: "Published", publishedAt: Timestamp.now() });
    await setDoc(doc(db, sectionPath(UNPUBLISHED_SECTION_ID)), { name: "Unpublished", publishedAt: null });
    for (const sectionId of [PUBLISHED_SECTION_ID, UNPUBLISHED_SECTION_ID]) {
      await setDoc(doc(db, schedulePath(sectionId)), { blocks: {} });
      await setDoc(doc(db, preferencesPath(sectionId)), { blocks: {} });
    }
    for (const subcollection of SESSION_SUBCOLLECTIONS) {
      await setDoc(doc(db, `${sessionPath()}/${subcollection}/doc`), { test: true });
    }
  });
});

describe("ADMIN", () => {
  test("can read and write sessions", async () => {
    await assertSucceeds(read(admin(), sessionPath()));
    await assertSucceeds(read(admin(), sessionPath(OTHER_SESSION_ID)));
    await assertSucceeds(getDocs(collection(admin().firestore(), "sessions")));
    await assertSucceeds(updateDoc(doc(admin().firestore(), sessionPath()), { name: "Renamed" }));
    await assertSucceeds(write(admin(), sessionPath("new-session")));
    await assertSucceeds(deleteDoc(doc(admin().firestore(), sessionPath(OTHER_SESSION_ID))));
  });

  test("can read and write sections, including unpublished schedules", async () => {
    await assertSucceeds(read(admin(), sectionPath(UNPUBLISHED_SECTION_ID)));
    await assertSucceeds(write(admin(), sectionPath("new-section")));
    await assertSucceeds(read(admin(), schedulePath(UNPUBLISHED_SECTION_ID)));
    await assertSucceeds(write(admin(), schedulePath(UNPUBLISHED_SECTION_ID)));
  });

  test("can read and write activity preferences", async () => {
    await assertSucceeds(read(admin(), preferencesPath(PUBLISHED_SECTION_ID)));
    await assertSucceeds(write(admin(), preferencesPath(PUBLISHED_SECTION_ID)));
  });

  test("can read and write other session data", async () => {
    for (const subcollection of SESSION_SUBCOLLECTIONS) {
      await assertSucceeds(read(admin(), `${sessionPath()}/${subcollection}/doc`));
      await assertSucceeds(write(admin(), `${sessionPath()}/${subcollection}/doc`));
    }
  });
});

describe("STAFF attending the session", () => {
  test("can read the session", async () => {
    await assertSucceeds(read(sessionStaff(), sessionPath()));
  });

  test("can list their own sessions with an array-contains query", async () => {
    const sessions = collection(sessionStaff().firestore(), "sessions");
    await assertSucceeds(getDocs(query(sessions, where("attendeeIds.staff", "array-contains", SESSION_STAFF_ID))));
  });

  test("can't list all sessions", async () => {
    await assertFails(getDocs(collection(sessionStaff().firestore(), "sessions")));
  });

  test("can read sections, and list them", async () => {
    await assertSucceeds(read(sessionStaff(), sectionPath(PUBLISHED_SECTION_ID)));
    await assertSucceeds(read(sessionStaff(), sectionPath(UNPUBLISHED_SECTION_ID)));
    await assertSucceeds(getDocs(collection(sessionStaff().firestore(), `${sessionPath()}/sections`)));
  });

  test("can read a schedule only once its section is published", async () => {
    await assertSucceeds(read(sessionStaff(), schedulePath(PUBLISHED_SECTION_ID)));
    await assertFails(read(sessionStaff(), schedulePath(UNPUBLISHED_SECTION_ID)));
  });

  test("can read other session data", async () => {
    for (const subcollection of SESSION_SUBCOLLECTIONS) {
      await assertSucceeds(read(sessionStaff(), `${sessionPath()}/${subcollection}/doc`));
      await assertSucceeds(getDocs(collection(sessionStaff().firestore(), `${sessionPath()}/${subcollection}`)));
    }
  });

  test("can't read activity preferences", async () => {
    await assertFails(read(sessionStaff(), preferencesPath(PUBLISHED_SECTION_ID)));
  });

  test("can't write anything", async () => {
    await assertFails(updateDoc(doc(sessionStaff().firestore(), sessionPath()), { name: "Renamed" }));
    await assertFails(write(sessionStaff(), sessionPath("new-session")));
    await assertFails(write(sessionStaff(), sectionPath(PUBLISHED_SECTION_ID)));
    await assertFails(updateDoc(doc(sessionStaff().firestore(), sectionPath(UNPUBLISHED_SECTION_ID)), { publishedAt: Timestamp.now() }));
    await assertFails(write(sessionStaff(), schedulePath(PUBLISHED_SECTION_ID)));
    await assertFails(write(sessionStaff(), preferencesPath(PUBLISHED_SECTION_ID)));
    for (const subcollection of SESSION_SUBCOLLECTIONS) {
      await assertFails(write(sessionStaff(), `${sessionPath()}/${subcollection}/doc`));
    }
  });
});

describe("STAFF not attending the session", () => {
  test("can't read the session, its sections, schedules or other data", async () => {
    await assertFails(read(otherStaff(), sessionPath()));
    await assertFails(read(otherStaff(), sectionPath(PUBLISHED_SECTION_ID)));
    await assertFails(read(otherStaff(), schedulePath(PUBLISHED_SECTION_ID)));
    for (const subcollection of SESSION_SUBCOLLECTIONS) {
      await assertFails(read(otherStaff(), `${sessionPath()}/${subcollection}/doc`));
    }
  });

  test("only gets their own sessions when listing", async () => {
    const sessions = collection(otherStaff().firestore(), "sessions");
    await assertFails(getDocs(query(sessions, where("attendeeIds.staff", "array-contains", SESSION_STAFF_ID))));
    await assertSucceeds(getDocs(query(sessions, where("attendeeIds.staff", "array-contains", OTHER_STAFF_ID))));
  });
});

describe("Other users", () => {
  for (const [name, context] of [["CAMPER", camper], ["unauthenticated", unauthenticated]] as const) {
    test(`${name} can't read or write session data`, async () => {
      await assertFails(read(context(), sessionPath()));
      await assertFails(getDocs(collection(context().firestore(), "sessions")));
      await assertFails(read(context(), sectionPath(PUBLISHED_SECTION_ID)));
      await assertFails(read(context(), schedulePath(PUBLISHED_SECTION_ID)));
      await assertFails(read(context(), `${sessionPath()}/attendees/doc`));
      await assertFails(write(context(), sessionPath("new-session")));
    });
  }
});
