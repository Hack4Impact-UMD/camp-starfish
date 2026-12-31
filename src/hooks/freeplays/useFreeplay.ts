import { getFreeplayDoc } from "@/data/firestore/freeplays";
import { isNotFoundError } from "@/data/firestore/firestoreClientOperations";
import { Freeplay } from "@/types/sessions/sessionTypes";
import { useQuery, skipToken } from "@tanstack/react-query";
import { UUIDV4 } from "@/types/utils/idTypes";

export default function useFreeplay(sessionId: string | undefined, freeplayId: UUIDV4 | undefined) {
  return useQuery({
    queryKey: ["sessions", sessionId, "freeplays", freeplayId],
    // null when no freeplay has been made for that day yet
    queryFn: sessionId && freeplayId ? (async (): Promise<Freeplay | null> => {
      try {
        return await getFreeplayDoc(sessionId, freeplayId);
      } catch (error) {
        if (isNotFoundError(error)) return null;
        throw error;
      }
    }) : skipToken,
  })
}