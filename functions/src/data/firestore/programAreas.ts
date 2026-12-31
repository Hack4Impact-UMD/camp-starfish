import { ProgramArea } from "@/types/scheduling/schedulingTypes";
import { ProgramAreaDoc } from "@/data/firestore/types/documents";
import { setDoc, getDoc, updateDoc, deleteDoc, batchGetDocs, executeQuery, mapSnapshotsToPaginatedQueryResult, FirestoreQueryOptions, PaginatedQueryResponse } from "./firestoreAdminOperations";
import { RootLevelCollection } from "@/data/firestore/types/collections";
import { adminDb } from "../../config/firebaseAdminConfig";
import { CollectionReference, DocumentReference, DocumentSnapshot, QueryDocumentSnapshot, Transaction, UpdateData, WithFieldValue, WriteBatch } from "firebase-admin/firestore";

function fromFirestore(snapshot: DocumentSnapshot<ProgramAreaDoc, ProgramAreaDoc> | QueryDocumentSnapshot<ProgramAreaDoc, ProgramAreaDoc>): ProgramArea {
  if (!snapshot.exists) { throw Error("Document not found"); }
  const programAreaDoc = snapshot.data() as ProgramAreaDoc;
  return {
    id: snapshot.ref.id,
    ...programAreaDoc
  }
}

function programAreaDocRef(programAreaId: string) {
  return adminDb.collection(RootLevelCollection.PROGRAM_AREAS).doc(programAreaId) as DocumentReference<ProgramAreaDoc, ProgramAreaDoc>;
}

function programAreaCollectionRef() {
  return adminDb.collection(RootLevelCollection.PROGRAM_AREAS) as CollectionReference<ProgramAreaDoc, ProgramAreaDoc>;
}

export async function getProgramAreaDoc(id: string, transaction?: Transaction): Promise<ProgramArea> {
  const snapshot = await getDoc<ProgramAreaDoc>(programAreaDocRef(id), transaction);
  return fromFirestore(snapshot);
};

export async function batchGetProgramAreaDocs(ids: string[], transaction?: Transaction): Promise<ProgramArea[]> {
  const snapshots = await batchGetDocs<ProgramAreaDoc>(programAreaCollectionRef(), ids, transaction);
  return snapshots.map(fromFirestore);
}

export async function listProgramAreaDocs(queryOptions: FirestoreQueryOptions<ProgramAreaDoc> = {}, transaction?: Transaction): Promise<PaginatedQueryResponse<ProgramArea, ProgramAreaDoc>> {
  const snapshots = await executeQuery<ProgramAreaDoc>(programAreaCollectionRef(), { queryOptions, transaction });
  return mapSnapshotsToPaginatedQueryResult(snapshots, fromFirestore);
}

export async function setProgramAreaDoc(id: string, programArea: WithFieldValue<ProgramAreaDoc>, instance?: Transaction | WriteBatch): Promise<void> {
  await setDoc<ProgramAreaDoc>(programAreaDocRef(id), programArea, { instance });
}

export async function updateProgramAreaDoc(id: string, updates: UpdateData<ProgramAreaDoc>, instance?: Transaction | WriteBatch): Promise<void> {
  await updateDoc<ProgramAreaDoc>(programAreaDocRef(id), updates, instance);
}

export async function deleteProgramAreaDoc(id: string, instance?: Transaction | WriteBatch): Promise<void> {
  await deleteDoc<ProgramAreaDoc>(programAreaDocRef(id), instance);
}