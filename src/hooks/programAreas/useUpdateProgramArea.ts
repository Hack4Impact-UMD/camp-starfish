import { db } from "@/config/firebase";
import { getProgramAreaDoc, updateProgramAreaDoc } from "@/data/firestore/programAreas";
import useNotifications from "@/features/notifications/useNotifications";
import { ProgramAreaFormData, UpdateProgramAreaSchema } from "@/features/programAreas/programAreaSchemas";
import { getRequiredProgramArea } from "@/features/programAreas/requiredProgramAreas";
import { ProgramArea } from "@/types/scheduling/schedulingTypes";
import { AgeGroup } from "@/types/sessions/sessionTypes";
import { useMutation } from "@tanstack/react-query";
import { deleteField, runTransaction, Transaction } from "firebase/firestore";
import { refreshCollectionQueries } from "@/hooks/utils";

interface UpdateProgramAreaRequest extends ProgramAreaFormData {
  /** The area as it was when the form opened. Only fields that differ from it are saved, to keep other admins' changes. */
  original: ProgramArea;
}

function isSameAgeGroups(a: AgeGroup[] | undefined, b: AgeGroup[]): boolean {
  return a?.length === b.length && b.every((ageGroup) => a.includes(ageGroup));
}

async function updateProgramArea(req: UpdateProgramAreaRequest) {
  const { original } = req;
  const { id, name, description, ageGroups } = UpdateProgramAreaSchema.parse(req);
  await runTransaction(db, async (transaction: Transaction) => {
    const programArea = await getProgramAreaDoc(id, transaction);
    if (programArea.isDeleted) {
      throw new Error("This program area has been deleted.");
    }
    await updateProgramAreaDoc(id, {
      // Saved values are trimmed like the form's, or stray spaces would count as an edit
      name: name !== original.name.trim() ? name : undefined,
      description: description !== (original.description ?? "").trim() ? description || deleteField() : undefined,
      ageGroups: getRequiredProgramArea(id)?.ageGroups ?? (isSameAgeGroups(original.ageGroups, ageGroups) ? undefined : ageGroups),
      // Pickers only list areas where this is false, so fill it in for documents that lack it
      isDeleted: false,
    }, transaction);
  });
}

export default function useUpdateProgramArea() {
  const { success, error } = useNotifications();
  return useMutation({
    mutationFn: (req: UpdateProgramAreaRequest) => updateProgramArea(req),
    onSuccess: (_data, _vars, _result, { client }) => {
      success("Program area updated.");
      return refreshCollectionQueries(client, "programAreas");
    },
    onError: (err: Error) => {
      error(err.message);
    },
  });
}
