import { functions } from "@/config/firebase";
import useNotifications from "@/features/notifications/useNotifications";
import { useMutation } from "@tanstack/react-query";
import { httpsCallable } from "firebase/functions";
import { getCallableErrorMessage } from "./getCallableErrorMessage";
import { RemoveAttendeeRequest } from "./types";

async function removeAttendee(req: RemoveAttendeeRequest) {
  await httpsCallable(functions, "removeAttendee")(req);
}

export default function useRemoveAttendee() {
  const { success, error } = useNotifications();
  return useMutation({
    mutationFn: (req: RemoveAttendeeRequest) => removeAttendee(req),
    onSuccess: (_data, { sessionId, attendeeId }, _result, { client }) => {
      client.removeQueries({ queryKey: ['sessions', sessionId, 'attendees', attendeeId], exact: true });
      success("Attendee removed from the session.");
    },
    onError: (err: Error) => {
      error(getCallableErrorMessage(err), "Failed to remove attendee");
    },
    // Refetch the session (its attendee IDs) and everything under it, even after an error, since the request may still have gone through
    onSettled: (_data, _error, { sessionId }, _result, { client }) =>
      client.invalidateQueries({ queryKey: ['sessions', sessionId] }),
  });
}
