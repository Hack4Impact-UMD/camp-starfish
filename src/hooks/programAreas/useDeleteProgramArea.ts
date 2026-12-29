import { updateProgramAreaDoc } from "@/data/firestore/programAreas";
import useNotifications from "@/features/notifications/useNotifications";
import { getRequiredProgramArea } from "@/features/programAreas/requiredProgramAreas";
import { useMutation } from "@tanstack/react-query";
import { refreshCollectionQueries } from "@/hooks/utils";

interface DeleteProgramAreaRequest {
  id: string;
}

/** Marks the area as deleted. The document is kept because existing activities and program counselors refer to it. */
async function deleteProgramArea(req: DeleteProgramAreaRequest) {
  const { id } = req;
  if (getRequiredProgramArea(id)) {
    throw new Error(`${id} is required to generate schedules and can't be deleted.`);
  }
  await updateProgramAreaDoc(id, { isDeleted: true });
}

export default function useDeleteProgramArea() {
  const { success, error } = useNotifications();
  return useMutation({
    mutationFn: (req: DeleteProgramAreaRequest) => deleteProgramArea(req),
    onSuccess: (_data, _vars, _result, { client }) => {
      success("Program area deleted.");
      return refreshCollectionQueries(client, "programAreas");
    },
    onError: (err: Error) => {
      error(err.message);
    },
  });
}
