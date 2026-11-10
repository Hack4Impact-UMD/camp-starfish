import { queryOptions, useQuery } from "@tanstack/react-query";
import { getSessionDoc } from "@/data/firestore/sessions";

export function sessionQueryOptions(sessionId: string) {
  return queryOptions({
    queryKey: ["sessions", sessionId],
    queryFn: async () => getSessionDoc(sessionId),
  });
}

export default function useSession(sessionId: string) {
  return useQuery(sessionQueryOptions(sessionId));
}