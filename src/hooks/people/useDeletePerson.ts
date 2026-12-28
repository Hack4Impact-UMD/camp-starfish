import { useMutation, useMutationState } from "@tanstack/react-query";
import { httpsCallable } from "firebase/functions";
import { functions } from "@/config/firebase";
import useNotifications from "@/features/notifications/useNotifications";
import { getCallableErrorMessage } from "@/hooks/attendees/getCallableErrorMessage";
import { invalidatePeopleQueries } from "./invalidatePeopleQueries";
import { getUsePersonOptions } from "./usePerson";

interface DeletePersonRequest {
  personId: number;
}

async function deletePerson(req: DeletePersonRequest) {
  const { personId } = req;
  await httpsCallable(functions, "deletePerson")({ personId });
}

const DELETE_PERSON_MUTATION_KEY = ["delete-person"];

/** Read from the mutation cache, since table rows lose their own mutation state when the table is sorted or refetched. */
export function useIsDeletingPerson(personId: number): boolean {
  const pendingRequests = useMutationState({
    filters: { mutationKey: DELETE_PERSON_MUTATION_KEY, status: "pending" },
    select: (mutation) => mutation.state.variables as DeletePersonRequest,
  });
  return pendingRequests.some((req) => req.personId === personId);
}

export default function useDeletePerson() {
  const { success, error } = useNotifications();
  return useMutation({
    mutationKey: DELETE_PERSON_MUTATION_KEY,
    mutationFn: (req: DeletePersonRequest) => deletePerson(req),
    onSuccess: (_data, { personId }, _result, { client }) => {
      client.removeQueries({ queryKey: getUsePersonOptions(personId).queryKey, exact: true });
      success("Person deleted.");
    },
    onError: (err: Error) => {
      error(getCallableErrorMessage(err), "Failed to delete person");
    },
    // Even after an error, since some of the person's data may already be deleted. Sessions list their attendees.
    onSettled: async (_data, _error, _vars, _result, { client }) => {
      void client.invalidateQueries({ queryKey: ["sessions"] });
      await invalidatePeopleQueries(client);
    },
  });
}
