import { db } from "@/config/firebase";
import { createProgramAreaDoc, updateProgramAreaDoc } from "@/data/firestore/programAreas";
import useNotifications from "@/features/notifications/useNotifications";
import { REQUIRED_PROGRAM_AREAS } from "@/features/programAreas/requiredProgramAreas";
import { useMutation } from "@tanstack/react-query";
import { runTransaction, Transaction } from "firebase/firestore";
import { refreshCollectionQueries } from "@/hooks/utils";
import { getProgramAreaIfExists } from "@/hooks/programAreas/useCreateProgramArea";

/** Creates the required program areas that don't exist and restores those not marked as active (pickers only list areas where isDeleted is false). */
async function addRequiredProgramAreas() {
  await runTransaction(db, async (transaction: Transaction) => {
    const existingAreas = await Promise.all(REQUIRED_PROGRAM_AREAS.map((area) => getProgramAreaIfExists(area.id, transaction)));
    await Promise.all(REQUIRED_PROGRAM_AREAS.map(async ({ id, defaultName, ageGroups }, i) => {
      const existingArea = existingAreas[i];
      if (!existingArea) {
        await createProgramAreaDoc(id, { name: defaultName, ageGroups, isDeleted: false }, transaction);
      } else if (existingArea.isDeleted !== false) {
        await updateProgramAreaDoc(id, { ageGroups, isDeleted: false }, transaction);
      }
    }));
  });
}

export default function useAddRequiredProgramAreas() {
  const { success, error } = useNotifications();
  return useMutation({
    mutationFn: () => addRequiredProgramAreas(),
    onSuccess: (_data, _vars, _result, { client }) => {
      success("Required program areas added.");
      return refreshCollectionQueries(client, "programAreas");
    },
    onError: (err: Error) => {
      error(err.message);
    },
  });
}
