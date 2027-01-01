import { deleteFreeplayDoc } from "@/data/firestore/freeplays";
import { UUIDV4Schema } from "@/types/utils/idTypes";
import { useMutation } from "@tanstack/react-query";
import z from "zod";

const DeleteFreeplayRequestSchema = z.object({
  sessionId: z.uuidv4(),
  freeplayId: UUIDV4Schema,
});
type DeleteFreeplayRequest = z.infer<typeof DeleteFreeplayRequestSchema>;

async function deleteFreeplay(req: DeleteFreeplayRequest) {
  const data = DeleteFreeplayRequestSchema.parse(req);
  const { sessionId, freeplayId } = data;
  await deleteFreeplayDoc(sessionId, freeplayId);
}

export default function useDeleteFreeplay() {
  return useMutation({
    mutationKey: ['delete-freeplay'],
    mutationFn: deleteFreeplay
  });
}