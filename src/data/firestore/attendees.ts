import { db } from "@/config/firebase";
import { AdminAttendee, Attendee, CamperAttendee, StaffAttendee } from "@/types/sessions/sessionTypes";
import { AttendeeDoc } from "./types/documents";
import {
  doc,
  Transaction,
  WriteBatch,
  QueryDocumentSnapshot,
  DocumentReference,
  collection,
  CollectionReference,
  DocumentSnapshot,
  WithFieldValue,
  UpdateData
} from "firebase/firestore";
import { setDoc, getDoc, updateDoc, executeQuery, deleteDoc, mapSnapshotsToPaginatedQueryResult } from "./firestoreClientOperations";
import { RootLevelCollection, SessionsSubcollection } from "./types/collections";
import { FirestoreQueryOptions, PaginatedQueryResponse } from "./types/queries";
import moment from "moment";

function fromFirestore(snapshot: DocumentSnapshot<AttendeeDoc, AttendeeDoc> | QueryDocumentSnapshot<AttendeeDoc, AttendeeDoc>): Attendee {
  if (!snapshot.exists()) { throw Error("Document not found"); }
  const attendeeDoc = snapshot.data();
  switch (attendeeDoc.role) {
    case "ADMIN":
      return {
        attendeeId: Number(snapshot.ref.id),
        sessionId: snapshot.ref.parent.parent!.id,
        role: "ADMIN",
        snapshot: {
          dateOfBirth: moment(attendeeDoc.snapshot.dateOfBirth.toDate()),
          gender: attendeeDoc.snapshot.gender,
          name: attendeeDoc.snapshot.name,
          nonoList: attendeeDoc.snapshot.nonoList,
          yesyesList: attendeeDoc.snapshot.yesyesList
        }
      } satisfies AdminAttendee;
    case "STAFF":
      return {
        attendeeId: Number(snapshot.ref.id),
        sessionId: snapshot.ref.parent.parent!.id,
        role: "STAFF",
        snapshot: {
          dateOfBirth: moment(attendeeDoc.snapshot.dateOfBirth.toDate()),
          gender: attendeeDoc.snapshot.gender,
          name: attendeeDoc.snapshot.name,
          nonoList: attendeeDoc.snapshot.nonoList,
          yesyesList: attendeeDoc.snapshot.yesyesList
        },
        bunkId: attendeeDoc.bunkId,
        isLeadBunkCounselor: attendeeDoc.isLeadBunkCounselor,
        programCounselorFor: attendeeDoc.programCounselorFor
      } satisfies StaffAttendee;
    case "CAMPER":
      return {
        attendeeId: Number(snapshot.ref.id),
        sessionId: snapshot.ref.parent.parent!.id,
        role: "CAMPER",
        snapshot: {
          dateOfBirth: moment(attendeeDoc.snapshot.dateOfBirth.toDate()),
          gender: attendeeDoc.snapshot.gender,
          name: attendeeDoc.snapshot.name,
          nonoList: attendeeDoc.snapshot.nonoList,
        },
        ageGroup: attendeeDoc.ageGroup,
        bunkId: attendeeDoc.bunkId,
        isOptedOutFromSwim: attendeeDoc.isOptedOutFromSwim,
        level: attendeeDoc.level
      } satisfies CamperAttendee;
    default: throw Error("Unknown attendee role");
  }
}

export async function getAttendeeDoc(campminderId: number, sessionId: string, transaction?: Transaction): Promise<Attendee> {
  const snapshot = await getDoc<AttendeeDoc>(doc(db, RootLevelCollection.SESSIONS, sessionId, SessionsSubcollection.ATTENDEES, String(campminderId)) as DocumentReference<AttendeeDoc, AttendeeDoc>, transaction);
  return fromFirestore(snapshot);
};

export async function listAttendeeDocs(sessionId: string, firestoreQueryOptions: FirestoreQueryOptions<AttendeeDoc> = {}): Promise<PaginatedQueryResponse<Attendee, AttendeeDoc>> {
  const snapshots = await executeQuery<AttendeeDoc>(collection(db, RootLevelCollection.SESSIONS, sessionId, SessionsSubcollection.ATTENDEES) as CollectionReference<AttendeeDoc, AttendeeDoc>, firestoreQueryOptions);
  return mapSnapshotsToPaginatedQueryResult(snapshots, fromFirestore);
}

export async function createAttendeeDoc(campminderId: number, sessionId: string, attendee: WithFieldValue<AttendeeDoc>, instance?: Transaction | WriteBatch): Promise<number> {
  const attendeeId = campminderId;
  await setDoc<AttendeeDoc>(doc(db, RootLevelCollection.SESSIONS, sessionId, SessionsSubcollection.ATTENDEES, String(campminderId)) as DocumentReference<AttendeeDoc, AttendeeDoc>, attendee, { instance });
  return attendeeId;
}

export async function updateAttendeeDoc(campminderId: number, sessionId: string, updates: UpdateData<AttendeeDoc>, instance?: Transaction | WriteBatch): Promise<void> {
  await updateDoc<AttendeeDoc>(doc(db, RootLevelCollection.SESSIONS, sessionId, SessionsSubcollection.ATTENDEES, String(campminderId)) as DocumentReference<AttendeeDoc, AttendeeDoc>, updates, instance);
}

export async function deleteAttendeeDoc(campminderId: number, sessionId: string, instance?: Transaction | WriteBatch): Promise<void> {
  await deleteDoc<AttendeeDoc>(doc(db, RootLevelCollection.SESSIONS, sessionId, SessionsSubcollection.ATTENDEES, String(campminderId)) as DocumentReference<AttendeeDoc, AttendeeDoc>, instance);
}