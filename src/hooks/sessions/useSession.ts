import { queryOptions, useQuery } from "@tanstack/react-query";
import { getSessionDoc } from "@/data/firestore/sessions";
import { Transaction } from "firebase/firestore";

export function sessionQueryOptions(sessionId: string, tx?: Transaction) {
  return queryOptions({
    queryKey: ["sessions", sessionId],
    queryFn: async () => getSessionDoc(sessionId, tx),
  });
}

export default function useSession(sessionId: string) {
  return useQuery(sessionQueryOptions(sessionId));
}