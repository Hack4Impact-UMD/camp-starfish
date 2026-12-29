import { functions } from "@/config/firebase";
import useNotifications from "@/features/notifications/useNotifications";
import { useMutation } from "@tanstack/react-query";
import { httpsCallable } from "firebase/functions";
import { getCallableErrorMessage } from "./getCallableErrorMessage";
import { UpdateAttendeeRequest } from "./types";

async function updateAttendee(req: UpdateAttendeeRequest) {
  await httpsCallable(functions, "updateAttendee")(req);
}

export default function useUpdateAttendee() {
  const { success, error } = useNotifications();
  return useMutation({
    mutationFn: (req: UpdateAttendeeRequest) => updateAttendee(req),
    onSuccess: () => {
      success("Attendee updated.");
    },
    onError: (err: Error) => {
      error(getCallableErrorMessage(err), "Failed to update attendee");
    },
    // Refetch the session (its attendee IDs) and everything under it: attendees, bunks, preferences
    onSettled: (_data, _error, { sessionId }, _result, { client }) =>
      client.invalidateQueries({ queryKey: ['sessions', sessionId] }),
  });
}
