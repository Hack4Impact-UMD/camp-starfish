import { useMutation } from "@tanstack/react-query";
import { httpsCallable } from "firebase/functions";
import { functions } from "@/config/firebase";
import useNotifications from "@/features/notifications/useNotifications";

interface DeleteSessionRequest {
  sessionId: string;
}

/** Deleting the session doc alone would leave its subcollections behind, so a Cloud Function deletes everything under it. */
async function deleteSession(req: DeleteSessionRequest) {
  await httpsCallable(functions, "deleteSession")({ sessionId: req.sessionId });
}

export function useDeleteSession() {
  const { error } = useNotifications();
  return useMutation({
    mutationFn: (req: DeleteSessionRequest) => deleteSession(req),
    onSuccess: async (_data, { sessionId }, _result, { client }) => {
      // Skip the deleted session's own queries, since refetching them would only fail
      await client.invalidateQueries({
        queryKey: ["sessions"],
        predicate: (query) => query.queryKey[1] !== sessionId,
      });
      client.removeQueries({ queryKey: ["sessions", sessionId] });
    },
    onError: (err) => error(`Failed to delete session: ${err.message}. Some of its data may already be deleted, so please try deleting it again.`),
  });
}
