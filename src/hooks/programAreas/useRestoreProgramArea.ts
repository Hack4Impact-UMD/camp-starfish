import { updateProgramAreaDoc } from "@/data/firestore/programAreas";
import useNotifications from "@/features/notifications/useNotifications";
import { getRequiredProgramArea } from "@/features/programAreas/requiredProgramAreas";
import { useMutation } from "@tanstack/react-query";
import { refreshCollectionQueries } from "@/hooks/utils";

interface RestoreProgramAreaRequest {
  id: string;
}

async function restoreProgramArea(req: RestoreProgramAreaRequest) {
  await updateProgramAreaDoc(req.id, {
    // Schedule generation relies on the age groups of required areas, and older documents may have others
    ageGroups: getRequiredProgramArea(req.id)?.ageGroups,
    isDeleted: false,
  });
}

export default function useRestoreProgramArea() {
  const { success, error } = useNotifications();
  return useMutation({
    mutationFn: (req: RestoreProgramAreaRequest) => restoreProgramArea(req),
    onSuccess: (_data, _vars, _result, { client }) => {
      success("Program area restored.");
      return refreshCollectionQueries(client, "programAreas");
    },
    onError: (err: Error) => {
      error(err.message);
    },
  });
}
