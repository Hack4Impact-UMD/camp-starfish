import { getFreeplayDoc } from "@/data/firestore/freeplays";
import { isNotFoundError } from "@/data/firestore/firestoreClientOperations";
import { Freeplay } from "@/types/sessions/sessionTypes";
import { useQuery, skipToken } from "@tanstack/react-query";
import { Moment } from "moment";

export default function useFreeplay(sessionId: string | undefined, freeplayDate: Moment | undefined) {
  const freeplayDateStr = freeplayDate?.format("YYYY-MM-DD");
  return useQuery({
    queryKey: ["sessions", sessionId, "freeplays", freeplayDateStr],
    // null when no freeplay has been made for that day yet
    queryFn: sessionId && freeplayDate ? (async (): Promise<Freeplay | null> => {
      try {
        return await getFreeplayDoc(sessionId, freeplayDate);
      } catch (error) {
        if (isNotFoundError(error)) return null;
        throw error;
      }
    }) : skipToken,
  })
}