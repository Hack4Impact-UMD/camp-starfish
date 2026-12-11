import { useMutation } from "@tanstack/react-query";
import { httpsCallable } from "firebase/functions";
import { functions } from "@/config/firebase";

interface DeleteSessionRequest {
  sessionId: string;
}

/** Deleting the session doc alone would leave its subcollections behind, so a Cloud Function deletes everything under it. */
async function deleteSession(req: DeleteSessionRequest) {
  await httpsCallable(functions, "deleteSession")({ sessionId: req.sessionId });
}

export function useDeleteSession() {
  return useMutation({
    mutationFn: (req: DeleteSessionRequest) => deleteSession(req),
    onSuccess: (_data, _vars, _result, { client }) => {
      client.invalidateQueries({ queryKey: ["sessions"] });
    }
  });
}
