import { collection, CollectionReference, doc, DocumentReference, DocumentSnapshot, QueryDocumentSnapshot, Transaction, UpdateData, WithFieldValue, WriteBatch } from "firebase/firestore";
import { BunkDoc } from "./types/documents";
import { Bunk } from "@/types/sessions/sessionTypes";
import { db } from "@/config/firebase";
import { RootLevelCollection, SessionsSubcollection } from "./types/collections";
import { FirestoreQueryOptions, PaginatedQueryResponse } from "./types/queries";
import { deleteDoc, executeQuery, getDoc, mapSnapshotsToPaginatedQueryResult, setDoc, updateDoc } from "./firestoreClientOperations";
import { asUUID, UUIDV4 } from "@/types/utils/idTypes";

function fromFirestore(snapshot: DocumentSnapshot<BunkDoc, BunkDoc> | QueryDocumentSnapshot<BunkDoc, BunkDoc>): Bunk {
  if (!snapshot.exists()) { throw Error("Document not found"); }
  const bunkDoc = snapshot.data();
  return {
    bunkId: asUUID(snapshot.ref.id),
    sessionId: snapshot.ref.parent.parent!.id,
    ...bunkDoc
  }
}

function getBunkDocRef(sessionId: string, bunkId: UUIDV4) {
  return doc(db, RootLevelCollection.SESSIONS, sessionId, SessionsSubcollection.BUNKS, bunkId) as DocumentReference<BunkDoc, BunkDoc>;
}

function getBunkCollectionRef(sessionId: string) {
  return collection(db, RootLevelCollection.SESSIONS, sessionId, SessionsSubcollection.BUNKS) as CollectionReference<BunkDoc, BunkDoc>;
}

export async function getBunkDoc(sessionId: string, bunkId: UUIDV4, transaction?: Transaction): Promise<Bunk> {
  const snapshot = await getDoc<BunkDoc>(getBunkDocRef(sessionId, bunkId), transaction);
  return fromFirestore(snapshot);
}

export async function listBunkDocs(sessionId: string, queryOptions?: FirestoreQueryOptions<BunkDoc>): Promise<PaginatedQueryResponse<Bunk, BunkDoc>> {
  const snapshots = await executeQuery<BunkDoc>(getBunkCollectionRef(sessionId), queryOptions);
  return mapSnapshotsToPaginatedQueryResult(snapshots, fromFirestore);
}

export async function createBunkDoc(sessionId: string, bunkId: UUIDV4, bunk: WithFieldValue<BunkDoc>, instance?: Transaction | WriteBatch): Promise<void> {
  await setDoc(getBunkDocRef(sessionId, bunkId), bunk, { instance });
}

export async function updateBunkDoc(sessionId: string, bunkId: UUIDV4, updates: UpdateData<BunkDoc>, instance?: Transaction | WriteBatch): Promise<void> {
  await updateDoc<BunkDoc>(getBunkDocRef(sessionId, bunkId), updates, instance);
}

export async function deleteBunkDoc(sessionId: string, bunkId: UUIDV4, instance?: Transaction | WriteBatch): Promise<void> {
  await deleteDoc<BunkDoc>(getBunkDocRef(sessionId, bunkId), instance);
}