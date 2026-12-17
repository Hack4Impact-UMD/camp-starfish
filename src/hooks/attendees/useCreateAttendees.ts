import { functions } from "@/config/firebase";
import { useMutation } from "@tanstack/react-query";
import { httpsCallable } from "firebase/functions";
import { CreateAttendeesRequest } from "./types";

export async function createAttendees(req: CreateAttendeesRequest) {
  await httpsCallable(functions, "createAttendees")(req);
}

export default function useCreateAttendees() {
  return useMutation({
    mutationFn: async (req: CreateAttendeesRequest) => createAttendees(req),
    // Refetch the session (its attendee IDs) and everything under it: attendees, bunks, preferences, days off
    onSuccess: (_data, { sessionId }, _result, { client }) =>
      client.invalidateQueries({ queryKey: ['sessions', sessionId] }),
  })
}
