import { FirestoreQueryOptions } from "@/data/firestore/types/queries";
import { SessionDoc } from "@/data/firestore/types/documents";
import { skipToken, useInfiniteQuery } from "@tanstack/react-query";
import { TanstackQueryFirestorePageParam } from "../types/tanstackQueryTypes";
import { listSessionDocs } from "@/data/firestore/sessions";
import { Session } from "@/types/sessions/sessionTypes";
import { flattenFirestoreInfiniteData } from "../utils";

export default function useSessionList(queryOptions?: FirestoreQueryOptions<SessionDoc>, enabled: boolean = true) {
  return useInfiniteQuery({
    queryKey: ['sessions', queryOptions],
    queryFn: enabled ? (async ({ pageParam, client }) => {
      const updatedQueryOptions = queryOptions ? { ...queryOptions } : {};
      if (pageParam) {
        if (pageParam.direction === 'next') {
          updatedQueryOptions.startAfter = pageParam.snapshot;
          updatedQueryOptions.startAt = undefined;
        } else {
          updatedQueryOptions.endBefore = pageParam.snapshot;
          updatedQueryOptions.endAt = undefined;
        }
      }
      const sessionsPage = await listSessionDocs(updatedQueryOptions);
      sessionsPage.docs.forEach((session: Session) => client.setQueryData(['sessions', session.id], session))
      return sessionsPage;
    }) : skipToken,
    initialPageParam: undefined as TanstackQueryFirestorePageParam<SessionDoc> | undefined,
    getPreviousPageParam: (firstPage) => firstPage.firstSnapshot ? ({ direction: 'previous' as const, snapshot: firstPage.firstSnapshot }) : undefined,
    getNextPageParam: (lastPage) => lastPage.lastSnapshot ? ({ direction: 'next' as const, snapshot: lastPage.lastSnapshot }) : undefined,
    select: flattenFirestoreInfiniteData
  });
}