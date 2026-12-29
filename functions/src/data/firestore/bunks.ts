import { BunkDoc } from "@/data/firestore/types/documents";
import { Bunk } from "@/types/sessions/sessionTypes";
import { RootLevelCollection, SessionsSubcollection } from "@/data/firestore/types/collections";
import { asUUID, UUIDV4 } from "@/types/utils/idTypes";
import { deleteDoc, executeQuery, getDoc, mapSnapshotsToPaginatedQueryResult, setDoc, updateDoc, FirestoreQueryOptions, PaginatedQueryResponse, batchGetDocs } from "./firestoreAdminOperations";
import { adminDb } from "../../config/firebaseAdminConfig";
import { CollectionReference, DocumentReference, DocumentSnapshot, QueryDocumentSnapshot, Transaction, WithFieldValue, WriteBatch, UpdateData } from "firebase-admin/firestore";

function fromFirestore(snapshot: DocumentSnapshot<BunkDoc, BunkDoc> | QueryDocumentSnapshot<BunkDoc, BunkDoc>): Bunk {
  if (!snapshot.exists) { throw Error("Document not found"); }
  const bunkDoc = snapshot.data() as BunkDoc;
  return {
    bunkId: asUUID(snapshot.ref.id),
    sessionId: snapshot.ref.parent.parent!.id,
    ...bunkDoc
  }
}

function bunkDocRef(sessionId: string, bunkId: UUIDV4) {
  return adminDb.collection(RootLevelCollection.SESSIONS).doc(sessionId).collection(SessionsSubcollection.BUNKS).doc(bunkId) as DocumentReference<BunkDoc, BunkDoc>;
}

function bunkCollectionRef(sessionId: string) {
  return adminDb.collection(RootLevelCollection.SESSIONS).doc(sessionId).collection(SessionsSubcollection.BUNKS) as CollectionReference<BunkDoc, BunkDoc>;
}

export async function getBunkDoc(sessionId: string, bunkId: UUIDV4, transaction?: Transaction): Promise<Bunk> {
  const snapshot = await getDoc<BunkDoc>(bunkDocRef(sessionId, bunkId), transaction);
  return fromFirestore(snapshot);
}

export async function batchGetBunkDocs(sessionId: string, ids: UUIDV4[], transaction?: Transaction): Promise<Bunk[]> {
  const snapshots = await batchGetDocs<BunkDoc>(bunkCollectionRef(sessionId), ids, transaction);
  return snapshots.map(fromFirestore);
}

export async function listBunkDocs(sessionId: string, queryOptions?: FirestoreQueryOptions<BunkDoc>, transaction?: Transaction): Promise<PaginatedQueryResponse<Bunk, BunkDoc>> {
  const snapshots = await executeQuery<BunkDoc>(bunkCollectionRef(sessionId), { queryOptions, transaction });
  return mapSnapshotsToPaginatedQueryResult(snapshots, fromFirestore);
}

export async function setBunkDoc(sessionId: string, bunkId: UUIDV4, bunk: WithFieldValue<BunkDoc>, instance?: Transaction | WriteBatch): Promise<void> {
  await setDoc(bunkDocRef(sessionId, bunkId), bunk, { instance });
}

export async function updateBunkDoc(sessionId: string, bunkId: UUIDV4, updates: UpdateData<BunkDoc>, instance?: Transaction | WriteBatch): Promise<void> {
  await updateDoc<BunkDoc>(bunkDocRef(sessionId, bunkId), updates, instance);
}

export async function deleteBunkDoc(sessionId: string, bunkId: UUIDV4, instance?: Transaction | WriteBatch): Promise<void> {
  await deleteDoc<BunkDoc>(bunkDocRef(sessionId, bunkId), instance);
}
