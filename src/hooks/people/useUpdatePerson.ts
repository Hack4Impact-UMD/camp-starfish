import { functions } from "@/config/firebase";
import useNotifications from "@/features/notifications/useNotifications";
import { getCallableErrorMessage } from "@/hooks/attendees/getCallableErrorMessage";
import { useMutation } from "@tanstack/react-query";
import { httpsCallable } from "firebase/functions";
import { invalidatePeopleQueries } from "./invalidatePeopleQueries";
import { UpdatePersonRequest } from "./types";

async function updatePerson(req: UpdatePersonRequest) {
  await httpsCallable(functions, "updatePerson")(req);
}

export default function useUpdatePerson() {
  const { success, error } = useNotifications();
  return useMutation({
    mutationFn: (req: UpdatePersonRequest) => updatePerson(req),
    onSuccess: () => {
      success("Person updated.");
    },
    onError: (err: Error) => {
      error(getCallableErrorMessage(err), "Failed to update person");
    },
    // Even after an error, since some of the changes may have been saved
    onSettled: async (_data, _error, { role }, _result, { client }) => {
      // Making an admin staff moves them within their sessions' attendee IDs
      if (role) void client.invalidateQueries({ queryKey: ["sessions"] });
      await invalidatePeopleQueries(client);
    },
  });
}
