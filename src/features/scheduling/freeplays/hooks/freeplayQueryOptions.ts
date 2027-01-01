import { getFreeplayDoc } from "@/data/firestore/freeplays";
import { queryOptions } from "@tanstack/react-query";
import { UUIDV4 } from "@/types/utils/idTypes";

export default function freeplayQueryOptions(sessionId: string, freeplayId: UUIDV4) {
  return queryOptions({
    queryKey: ['sessions', sessionId, 'freeplays', freeplayId],
    queryFn: async () => getFreeplayDoc(sessionId, freeplayId)
  });
}