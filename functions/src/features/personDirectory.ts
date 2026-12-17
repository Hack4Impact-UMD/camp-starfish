import { RootLevelCollection } from "@/data/firestore/types/collections";
import { onDocumentCreated, onDocumentDeleted, onDocumentUpdated } from "firebase-functions/firestore";
import { adminDb } from "../config/firebaseAdminConfig";
import { aggregatePersonDirectoryDocs, createPersonDirectoryDoc, executePersonDirectoryQuery, getPersonDirectoryDoc, updatePersonDirectoryDoc } from "../data/firestore/personDirectory";
import { FieldValue, Transaction } from "firebase-admin/firestore";
import { batchGetPersonDocs } from "../data/firestore/people";
import { PersonDirectoryItem } from "@/types/sessions/sessionTypes";

/**
 * Directory pages are capped by entry count so a page never reaches Firestore's per-document limits.
 * (Inside a transaction an oversized write only fails at commit, so it can't be caught and retried on a new page.)
 * The binding limit is 40,000 index entries per document, not the 1 MiB size: every field of an entry
 * (the entry map, name map, firstName, lastName, preferredName, middleName, role) gets ascending and descending
 * single-field index entries, up to 14 per person. 1000 entries is at most ~14,000 index entries.
 */
const MAX_ENTRIES_PER_PAGE = 1000;

// Firestore can deliver these events more than once and out of order, so instead of applying the event's data,
// every handler makes the directory match the person's current document.
const onPersonCreated = onDocumentCreated(`/${RootLevelCollection.PEOPLE}/{personId}`, (event) => syncPersonDirectoryEntry(event.params.personId));
const onPersonUpdated = onDocumentUpdated(`/${RootLevelCollection.PEOPLE}/{personId}`, (event) => syncPersonDirectoryEntry(event.params.personId));
const onPersonDeleted = onDocumentDeleted(`/${RootLevelCollection.PEOPLE}/{personId}`, (event) => syncPersonDirectoryEntry(event.params.personId));

async function syncPersonDirectoryEntry(personId: string) {
  await adminDb.runTransaction(async (transaction) => {
    const [person] = await batchGetPersonDocs([Number(personId)], transaction);
    const page = await findPersonDirectoryPage(personId, transaction);
    if (!person) {
      if (page !== null) await updatePersonDirectoryDoc(page, { [personId]: FieldValue.delete() }, transaction);
      return;
    }
    const directoryItem: PersonDirectoryItem = { name: person.name, role: person.role };
    if (page !== null) {
      await updatePersonDirectoryDoc(page, { [personId]: directoryItem }, transaction);
      return;
    }
    await appendPersonDirectoryItem(personId, directoryItem, transaction);
  });
}

/** The page that lists the person, or null if none does. */
async function findPersonDirectoryPage(personId: string, transaction: Transaction): Promise<number | null> {
  const docs = await executePersonDirectoryQuery({
    transaction,
    queryOptions: {
      // Ordering by a field only returns documents that have it
      // @ts-expect-error - TypeScript can't handle dynamic keys
      orderBy: [{ fieldPath: personId, direction: 'asc' }],
      limit: 1
    }
  });
  return docs.length === 0 ? null : docs[0].page;
}

async function appendPersonDirectoryItem(personId: string, directoryItem: PersonDirectoryItem, transaction: Transaction) {
  const directoryData = { [personId]: directoryItem };
  const { docCount } = await aggregatePersonDirectoryDocs({
    transaction,
    aggregationQueryOptions: { aggregations: [{ aggregateFieldName: 'docCount', operation: 'count' }] }
  }) as { docCount: number };
  if (docCount === 0) {
    await createPersonDirectoryDoc(0, directoryData, transaction);
    return;
  }

  const lastPage = await getPersonDirectoryDoc(docCount - 1, transaction);
  const numEntries = Object.keys(lastPage).filter(key => key !== 'page').length;
  if (numEntries < MAX_ENTRIES_PER_PAGE) {
    await updatePersonDirectoryDoc(docCount - 1, directoryData, transaction);
  } else {
    await createPersonDirectoryDoc(docCount, directoryData, transaction);
  }
}

export const personDirectoryCloudFunctions = {
  onPersonCreated,
  onPersonUpdated,
  onPersonDeleted
}
