import { db } from "@/config/firebase";
import { getProgramAreaDoc, updateProgramAreaDoc } from "@/data/firestore/programAreas";
import useNotifications from "@/features/notifications/useNotifications";
import { ProgramAreaFormData, UpdateProgramAreaSchema } from "@/features/programAreas/programAreaSchemas";
import { getRequiredProgramArea } from "@/features/programAreas/requiredProgramAreas";
import { useMutation } from "@tanstack/react-query";
import { deleteField, runTransaction, Transaction } from "firebase/firestore";
import { refreshCollectionQueries } from "../utils";

async function updateProgramArea(req: ProgramAreaFormData) {
  const { id, name, description, ageGroups } = UpdateProgramAreaSchema.parse(req);
  await runTransaction(db, async (transaction: Transaction) => {
    const programArea = await getProgramAreaDoc(id, transaction);
    if (programArea.isDeleted) {
      throw new Error("This program area has been deleted.");
    }
    await updateProgramAreaDoc(id, {
      name,
      description: description || deleteField(),
      ageGroups: getRequiredProgramArea(id)?.ageGroups ?? ageGroups,
      // Pickers only list areas where this is false, so fill it in for documents that lack it
      isDeleted: false,
    }, transaction);
  });
}

export default function useUpdateProgramArea() {
  const { success, error } = useNotifications();
  return useMutation({
    mutationFn: (req: ProgramAreaFormData) => updateProgramArea(req),
    onSuccess: (_data, _vars, _result, { client }) => {
      success("Program area updated.");
      return refreshCollectionQueries(client, "programAreas");
    },
    onError: (err: Error) => {
      error(err.message);
    },
  });
}
