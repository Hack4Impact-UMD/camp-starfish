import { BunkDoc } from "@/data/firestore/types/documents";
import { RootLevelCollection, SessionsSubcollection } from "@/data/firestore/types/collections";
import { CollectionReference, DocumentReference, Transaction, WithFieldValue, WriteBatch } from "firebase-admin/firestore";
import { adminDb } from "../../config/firebaseAdminConfig";
import { setDoc } from "./firestoreAdminOperations";

export function getBunkDocRef(sessionId: string, bunkNum: number) {
  return adminDb.collection(RootLevelCollection.SESSIONS).doc(sessionId).collection(SessionsSubcollection.BUNKS).doc(String(bunkNum)) as DocumentReference<BunkDoc, BunkDoc>;
}

/** Reads every bunk of a session, by bunk number. */
export async function getBunkDocsByNum(sessionId: string, transaction: Transaction): Promise<Map<number, BunkDoc>> {
  const snapshot = await transaction.get(adminDb.collection(RootLevelCollection.SESSIONS).doc(sessionId).collection(SessionsSubcollection.BUNKS) as CollectionReference<BunkDoc, BunkDoc>);
  return new Map(snapshot.docs.map(doc => [Number(doc.id), doc.data()]));
}

/** Reads several bunks at once; bunks that don't exist yet are undefined. */
export async function batchGetBunkDocsIfExist(sessionId: string, bunkNums: number[], transaction: Transaction): Promise<(BunkDoc | undefined)[]> {
  if (bunkNums.length === 0) return [];
  const snapshots = await transaction.getAll(...bunkNums.map(bunkNum => getBunkDocRef(sessionId, bunkNum)));
  return snapshots.map(snapshot => snapshot.exists ? snapshot.data() as BunkDoc : undefined);
}

export async function setBunkDoc(sessionId: string, bunkNum: number, bunk: WithFieldValue<BunkDoc>, instance?: Transaction | WriteBatch): Promise<void> {
  await setDoc<BunkDoc>(getBunkDocRef(sessionId, bunkNum), bunk, { instance });
}
