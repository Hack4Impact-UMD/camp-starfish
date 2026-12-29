import { functions } from "@/config/firebase";
import useNotifications from "@/features/notifications/useNotifications";
import { useMutation, useMutationState } from "@tanstack/react-query";
import { httpsCallable } from "firebase/functions";
import { getCallableErrorMessage } from "./getCallableErrorMessage";
import { RemoveAttendeeRequest } from "./types";

async function removeAttendee(req: RemoveAttendeeRequest) {
  await httpsCallable(functions, "removeAttendee")(req);
}

const REMOVE_ATTENDEE_MUTATION_KEY = ['remove-attendee'];

/** Read from the mutation cache, since table rows lose their own mutation state when the table is sorted or refetched. */
export function useIsRemovingAttendee(sessionId: string, attendeeId: number): boolean {
  const pendingRequests = useMutationState({
    filters: { mutationKey: REMOVE_ATTENDEE_MUTATION_KEY, status: "pending" },
    select: (mutation) => mutation.state.variables as RemoveAttendeeRequest,
  });
  return pendingRequests.some((req) => req.sessionId === sessionId && req.attendeeId === attendeeId);
}

export default function useRemoveAttendee() {
  const { success, error } = useNotifications();
  return useMutation({
    mutationKey: REMOVE_ATTENDEE_MUTATION_KEY,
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
