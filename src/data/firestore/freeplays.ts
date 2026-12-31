import { db } from "@/config/firebase";
import { Freeplay } from "@/types/sessions/sessionTypes";
import { FreeplayDoc } from "./types/documents";
import { doc, Transaction, WriteBatch, QueryDocumentSnapshot, DocumentReference, DocumentSnapshot, WithFieldValue, UpdateData, CollectionReference, collection } from "firebase/firestore";
import { setDoc, deleteDoc, getDoc, updateDoc, executeQuery, mapSnapshotsToPaginatedQueryResult } from "./firestoreClientOperations";
import { RootLevelCollection, SessionsSubcollection } from "./types/collections";
import moment from "moment";
import { FirestoreQueryOptions, PaginatedQueryResponse } from "./types/queries";
import { UUIDV4 } from "@/types/utils/idTypes";

function fromFirestore(snapshot: DocumentSnapshot<FreeplayDoc, FreeplayDoc> | QueryDocumentSnapshot<FreeplayDoc, FreeplayDoc>): Freeplay {
  if (!snapshot.exists()) { throw Error("Document not found"); }
  const freeplayDoc = snapshot.data();
  return {
    ...freeplayDoc,
    date: moment(freeplayDoc.date.toDate()),
    sessionId: snapshot.ref.parent.parent!.id,
    freeplayId: snapshot.ref.id as UUIDV4
  };
}

function freeplayDocRef(sessionId: string, freeplayId: UUIDV4): DocumentReference<FreeplayDoc, FreeplayDoc> {
  return doc(db, RootLevelCollection.SESSIONS, sessionId, SessionsSubcollection.FREEPLAYS, freeplayId) as DocumentReference<FreeplayDoc, FreeplayDoc>;
}

function freeplayCollectionRef(sessionId: string): CollectionReference<FreeplayDoc, FreeplayDoc> {
  return collection(db, RootLevelCollection.SESSIONS, sessionId, SessionsSubcollection.FREEPLAYS) as CollectionReference<FreeplayDoc, FreeplayDoc>;
}

export async function getFreeplayDoc(sessionId: string, freeplayId: UUIDV4, transaction?: Transaction): Promise<Freeplay> {
  const snapshot = await getDoc<FreeplayDoc>(freeplayDocRef(sessionId, freeplayId), transaction);
  return fromFirestore(snapshot);
};

export async function listFreeplayDocs(sessionId: string, firestoreQueryOptions: FirestoreQueryOptions<FreeplayDoc> = {}): Promise<PaginatedQueryResponse<Freeplay, FreeplayDoc>> {
  const snapshots = await executeQuery<FreeplayDoc>(freeplayCollectionRef(sessionId), firestoreQueryOptions);
  return mapSnapshotsToPaginatedQueryResult(snapshots, fromFirestore);
}

export async function setFreeplayDoc(sessionId: string, freeplayId: UUIDV4, freeplay: WithFieldValue<FreeplayDoc>, instance?: Transaction | WriteBatch): Promise<void> {
  await setDoc<FreeplayDoc>(freeplayDocRef(sessionId, freeplayId), freeplay, { instance });
};

export async function updateFreeplayDoc(sessionId: string, freeplayId: UUIDV4, updates: UpdateData<FreeplayDoc>, instance?: Transaction | WriteBatch): Promise<void> {
  await updateDoc<FreeplayDoc>(freeplayDocRef(sessionId, freeplayId), updates, instance);
};

export async function deleteFreeplayDoc(sessionId: string, freeplayId: UUIDV4, instance?: Transaction | WriteBatch): Promise<void> {
  await deleteDoc<FreeplayDoc>(freeplayDocRef(sessionId, freeplayId), instance);
};
