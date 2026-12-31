import { getBunkDoc } from "@/data/firestore/bunks";
import { UUIDV4 } from "@/types/utils/idTypes";
import { queryOptions } from "@tanstack/react-query";

export default function bunkQueryOptions(sessionId: string, bunkId: UUIDV4) {
  return queryOptions({
    queryKey: ['sessions', sessionId, 'bunks', bunkId],
    queryFn: () => getBunkDoc(sessionId, bunkId)
  })
}