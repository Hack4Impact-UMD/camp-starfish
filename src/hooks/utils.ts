import { PaginatedQueryResponse } from "@/data/firestore/types/queries"
import { InfiniteData, QueryClient } from "@tanstack/react-query"
import { TanstackQueryFirestorePageParam } from "./types/tanstackQueryTypes"
import { DocumentData } from "firebase/firestore"

export function flattenFirestoreInfiniteData<AppModelType, DbModelType extends DocumentData>(data: InfiniteData<PaginatedQueryResponse<AppModelType, DbModelType>, TanstackQueryFirestorePageParam<DbModelType> | undefined>): AppModelType[] {
  return data.pages.flatMap(page => page.docs);
}

/**
 * Refreshes every query of a root collection after a write. Queries that aren't on screen are dropped instead of
 * marked stale, because schedule generation and batch queries reuse cached data without checking whether it's stale.
 */
export async function refreshCollectionQueries(client: QueryClient, collectionKey: "programAreas" | "posts"): Promise<void> {
  client.removeQueries({ queryKey: [collectionKey], type: 'inactive' });
  // Invalidating a query that's still on its first load would keep that request, which may have started before the write
  await client.cancelQueries({ queryKey: [collectionKey] });
  await client.invalidateQueries({ queryKey: [collectionKey] });
}
