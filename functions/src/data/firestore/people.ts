import { Counselor, Person } from "@/types/people/personTypes";
import { isCamper } from "@/types/people/personTypeGuards";
import { COUNSELOR_ROLES, isSameEmail } from "@/types/people/personUtils";
import { PersonDoc } from "@/data/firestore/types/documents";
import {
  Transaction,
  WriteBatch,
  QueryDocumentSnapshot,
  DocumentReference,
  CollectionReference,
  DocumentSnapshot,
  UpdateData,
  WithFieldValue,
} from "firebase-admin/firestore";
import { createDoc, getDoc, updateDoc, deleteDoc, executeQuery, batchGetDocs } from "./firestoreAdminOperations";
import { RootLevelCollection } from "@/data/firestore/types/collections";
import { adminDb } from "../../config/firebaseAdminConfig";
import moment from "moment";

function fromFirestore(snapshot: DocumentSnapshot<PersonDoc, PersonDoc> | QueryDocumentSnapshot<PersonDoc, PersonDoc>): Person {
  if (!snapshot.exists) { throw Error("Document not found"); };
  const personDoc = snapshot.data() as PersonDoc;
  return {
    id: Number(snapshot.ref.id),
    ...personDoc,
    dateOfBirth: moment(personDoc.dateOfBirth.toDate()),
    ...{ uidLinkedAt: personDoc.uidLinkedAt && moment(personDoc.uidLinkedAt.toDate()) }
  }
}

export async function getPersonDocById(id: number, transaction?: Transaction): Promise<Person> {
  const snapshot = await getDoc<PersonDoc>(adminDb.collection(RootLevelCollection.PEOPLE).doc(String(id)) as DocumentReference<PersonDoc, PersonDoc>, transaction);
  return fromFirestore(snapshot);
};

export async function batchGetPersonDocs(ids: number[], transaction?: Transaction): Promise<Person[]> {
  const snapshots = await batchGetDocs<PersonDoc>(adminDb.collection(RootLevelCollection.PEOPLE) as CollectionReference<PersonDoc, PersonDoc>, ids.map(id => String(id)), transaction);
  return snapshots.map(fromFirestore);
}

export async function getPersonDocIfExists(id: number, transaction: Transaction): Promise<Person | undefined> {
  return (await batchGetPersonDocs([id], transaction))[0];
}

/**
 * Finds the counselors with an email, ignoring case. Firestore can't query that way and older documents may hold
 * mixed-case emails, so this reads every counselor (campers have no email).
 */
export async function listCounselorDocsByEmail(email: string, transaction?: Transaction): Promise<Counselor[]> {
  const snapshots = await executeQuery<PersonDoc>(adminDb.collection(RootLevelCollection.PEOPLE) as CollectionReference<PersonDoc, PersonDoc>, {
    transaction,
    queryOptions: { where: [{ fieldPath: 'role', operation: 'in', value: COUNSELOR_ROLES }] },
  });
  // Matches before mapping, so an incomplete document of someone else can't make every lookup fail
  return snapshots.filter(snapshot => isSameEmail(snapshot.data().email ?? "", email)).map(fromFirestore).filter(person => !isCamper(person));
}

export async function createPersonDoc(id: number, person: WithFieldValue<PersonDoc>, instance?: Transaction | WriteBatch): Promise<void> {
  await createDoc<PersonDoc>(adminDb.collection(RootLevelCollection.PEOPLE).doc(String(id)) as DocumentReference<PersonDoc, PersonDoc>, person, instance);
}

export async function updatePersonDoc(id: number, updates: UpdateData<PersonDoc>, instance?: Transaction | WriteBatch): Promise<void> {
  await updateDoc<PersonDoc>(adminDb.collection(RootLevelCollection.PEOPLE).doc(String(id)) as DocumentReference<PersonDoc, PersonDoc>, updates, instance);
}

export async function deletePersonDoc(id: number, instance?: Transaction | WriteBatch): Promise<void> {
  await deleteDoc<PersonDoc>(adminDb.collection(RootLevelCollection.PEOPLE).doc(String(id)) as DocumentReference<PersonDoc, PersonDoc>, instance);
}