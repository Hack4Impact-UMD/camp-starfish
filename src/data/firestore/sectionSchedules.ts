import { SectionSchedule } from "@/types/scheduling/schedulingTypes";
import { SectionScheduleDoc } from "./types/documents";
import { collection, CollectionReference, doc, DocumentReference, DocumentSnapshot, QueryDocumentSnapshot, Transaction, UpdateData, WithFieldValue, WriteBatch } from "firebase/firestore";
import { deleteDoc, executeQuery, getDoc, isNotFoundError, setDoc, updateDoc } from "./firestoreClientOperations";
import { db } from "@/config/firebase";
import { RootLevelCollection, SectionsSubcollection, SessionsSubcollection } from "./types/collections";
import { FirestoreQueryOptions } from "./types/queries";
import { objectEntries } from "@/utils/types/typeUtils";
import moment from "moment";

function fromFirestore(snapshot: DocumentSnapshot<SectionScheduleDoc, SectionScheduleDoc> | QueryDocumentSnapshot<SectionScheduleDoc, SectionScheduleDoc>): SectionSchedule {
  if (!snapshot.exists()) { throw Error("Document not found"); };
  const doc = snapshot.data();
  return {
    sectionId: snapshot.ref.parent.parent!.id,
    sessionId: snapshot.ref.parent.parent!.parent.parent!.id,
    ...doc,
    blocks: objectEntries(doc.blocks).reduce((blocks, [blockId, block]) => ({
      ...blocks,
      [blockId]: {
        ...block,
        startTime: moment(block.startTime.toDate()),
        endTime: moment(block.endTime.toDate())
      }
    }), {})
  }
}

function getSectionScheduleDocRef(sessionId: string, sectionId: string): DocumentReference<SectionScheduleDoc, SectionScheduleDoc> {
  return doc(db, RootLevelCollection.SESSIONS, sessionId, SessionsSubcollection.SECTIONS, sectionId, SectionsSubcollection.SCHEDULE, SectionsSubcollection.SCHEDULE) as DocumentReference<SectionScheduleDoc, SectionScheduleDoc>;
}

function getSectionScheduleCollectionRef(sessionId: string, sectionId: string): CollectionReference<SectionScheduleDoc, SectionScheduleDoc> {
  return collection(db, RootLevelCollection.SESSIONS, sessionId, SessionsSubcollection.SECTIONS, sectionId, SectionsSubcollection.SCHEDULE) as CollectionReference<SectionScheduleDoc, SectionScheduleDoc>;
}

export async function getSectionScheduleDoc(sessionId: string, sectionId: string, transaction?: Transaction): Promise<SectionSchedule> {
  const snapshot = await getDoc<SectionScheduleDoc>(getSectionScheduleDocRef(sessionId, sectionId), transaction);
  return fromFirestore(snapshot);
}

export async function listSectionScheduleDocs(sessionId: string, sectionId: string, firestoreQueryOptions: FirestoreQueryOptions<SectionScheduleDoc> = {}): Promise<SectionSchedule[]> {
  const snapshots = await executeQuery<SectionScheduleDoc>(getSectionScheduleCollectionRef(sessionId, sectionId), firestoreQueryOptions);
  return snapshots.map(fromFirestore);
}

export async function setSectionScheduleDoc(sessionId: string, sectionId: string, sectionSchedule: WithFieldValue<SectionScheduleDoc>, instance?: Transaction | WriteBatch): Promise<void> {
  await setDoc<SectionScheduleDoc>(getSectionScheduleDocRef(sessionId, sectionId), sectionSchedule, { instance });
}

export async function updateSectionScheduleDoc(sessionId: string, sectionId: string, updates: UpdateData<SectionScheduleDoc>, instance?: Transaction | WriteBatch): Promise<void> {
  await updateDoc<SectionScheduleDoc>(getSectionScheduleDocRef(sessionId, sectionId), updates, instance);
}

export async function deleteSectionScheduleDoc(sessionId: string, sectionId: string, instance?: Transaction | WriteBatch): Promise<void> {
  await deleteDoc<SectionScheduleDoc>(getSectionScheduleDocRef(sessionId, sectionId), instance);
}

/*
 * Published schedule: a copy of the schedule taken when an ADMIN publishes the section. STAFF only ever read this copy,
 * so the working schedule above can be edited and saved without STAFF seeing the changes until it's published again.
 */

function getPublishedSectionScheduleDocRef(sessionId: string, sectionId: string): DocumentReference<SectionScheduleDoc, SectionScheduleDoc> {
  return doc(db, RootLevelCollection.SESSIONS, sessionId, SessionsSubcollection.SECTIONS, sectionId, SectionsSubcollection.PUBLISHED_SCHEDULE, SectionsSubcollection.PUBLISHED_SCHEDULE) as DocumentReference<SectionScheduleDoc, SectionScheduleDoc>;
}

/**
 * Returns null if there is no published copy, e.g. for sections published before published copies existed,
 * so callers can ask for the schedule to be published again instead of showing a load error.
 */
export async function getPublishedSectionScheduleDoc(sessionId: string, sectionId: string, transaction?: Transaction): Promise<SectionSchedule | null> {
  try {
    const snapshot = await getDoc<SectionScheduleDoc>(getPublishedSectionScheduleDocRef(sessionId, sectionId), transaction);
    return fromFirestore(snapshot);
  } catch (error) {
    if (isNotFoundError(error)) return null;
    throw error;
  }
}

/** Copies the saved schedule, as stored, into the published schedule. */
export async function copySectionScheduleToPublished(sessionId: string, sectionId: string, transaction: Transaction): Promise<void> {
  const snapshot = await getDoc<SectionScheduleDoc>(getSectionScheduleDocRef(sessionId, sectionId), transaction);
  transaction.set(getPublishedSectionScheduleDocRef(sessionId, sectionId), snapshot.data()!);
}

export async function deletePublishedSectionScheduleDoc(sessionId: string, sectionId: string, instance?: Transaction | WriteBatch): Promise<void> {
  await deleteDoc<SectionScheduleDoc>(getPublishedSectionScheduleDocRef(sessionId, sectionId), instance);
}