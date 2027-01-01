import { functions } from "@/config/firebase";
import useNotifications from "@/features/notifications/useNotifications";
import { getCallableErrorMessage } from "@/hooks/attendees/getCallableErrorMessage";
import { useMutation } from "@tanstack/react-query";
import { httpsCallable } from "firebase/functions";
import { CreateBunkRequest } from "./types";

async function createBunk(req: CreateBunkRequest) {
  await httpsCallable(functions, "createBunk")(req);
}

export default function useCreateBunk() {
  const { success, error } = useNotifications();
  return useMutation({
    mutationFn: (req: CreateBunkRequest) => createBunk(req),
    onSuccess: (_data, { bunkNum }) => {
      success(`Bunk ${bunkNum} added.`);
    },
    onError: (err: Error) => {
      error(getCallableErrorMessage(err), "Failed to add bunk");
    },
    // Also after a failure, since the number may have been taken by a bunk that isn't in the list yet
    onSettled: (_data, _error, { sessionId }, _result, { client }) =>
      client.invalidateQueries({ queryKey: ['sessions', sessionId, 'bunks'] }),
  });
}
