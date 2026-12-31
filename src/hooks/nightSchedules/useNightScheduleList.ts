import { listNightScheduleDocs } from "@/data/firestore/nightSchedules";
import { NightScheduleDoc } from "@/data/firestore/types/documents";
import { FirestoreQueryOptions } from "@/data/firestore/types/queries";
import { NightSchedule } from "@/types/sessions/sessionTypes";
import { queryOptions, useQuery } from "@tanstack/react-query";

/** All of the session's saved nights in date order, unless the query options limit them. */
export function nightScheduleListQueryOptions(sessionId: string, firestoreQueryOptions: FirestoreQueryOptions<NightScheduleDoc> = {}) {
  return queryOptions({
    queryKey: ['sessions', sessionId, 'nightSchedules', firestoreQueryOptions],
    queryFn: async (): Promise<NightSchedule[]> => (await listNightScheduleDocs(sessionId, firestoreQueryOptions)).docs,
  });
}

export default function useNightScheduleList(sessionId: string, firestoreQueryOptions: FirestoreQueryOptions<NightScheduleDoc> = {}) {
  return useQuery(nightScheduleListQueryOptions(sessionId, firestoreQueryOptions));
}
