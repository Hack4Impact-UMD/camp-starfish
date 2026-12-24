import { db } from "@/config/firebase";
import { isNotFoundError } from "@/data/firestore/firestoreClientOperations";
import { createProgramAreaDoc, getProgramAreaDoc } from "@/data/firestore/programAreas";
import useNotifications from "@/features/notifications/useNotifications";
import { CreateProgramAreaSchema, ProgramAreaFormData } from "@/features/programAreas/programAreaSchemas";
import { getRequiredProgramArea } from "@/features/programAreas/requiredProgramAreas";
import { ProgramArea } from "@/types/scheduling/schedulingTypes";
import { useMutation } from "@tanstack/react-query";
import { runTransaction, Transaction } from "firebase/firestore";
import { refreshCollectionQueries } from "@/hooks/utils";

export async function getProgramAreaIfExists(id: string, transaction: Transaction): Promise<ProgramArea | null> {
  try {
    return await getProgramAreaDoc(id, transaction);
  } catch (error) {
    if (isNotFoundError(error)) return null;
    throw error;
  }
}

async function createProgramArea(req: ProgramAreaFormData) {
  const { id, name, description, ageGroups } = CreateProgramAreaSchema.parse(req);
  await runTransaction(db, async (transaction: Transaction) => {
    const existingArea = await getProgramAreaIfExists(id, transaction);
    if (existingArea) {
      throw new Error(existingArea.isDeleted
        ? `A deleted program area already uses the code ${id}. Restore it instead.`
        : `A program area with the code ${id} already exists.`);
    }
    await createProgramAreaDoc(id, {
      name,
      ...(description && { description }),
      ageGroups: getRequiredProgramArea(id)?.ageGroups ?? ageGroups,
      isDeleted: false,
    }, transaction);
  });
}

export default function useCreateProgramArea() {
  const { success, error } = useNotifications();
  return useMutation({
    mutationFn: (req: ProgramAreaFormData) => createProgramArea(req),
    onSuccess: (_data, _vars, _result, { client }) => {
      success("Program area created.");
      return refreshCollectionQueries(client, "programAreas");
    },
    onError: (err: Error) => {
      error(err.message);
    },
  });
}
