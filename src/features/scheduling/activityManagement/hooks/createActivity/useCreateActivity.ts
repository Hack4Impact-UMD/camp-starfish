import { functions } from "@/config/firebase";
import { useMutation } from "@tanstack/react-query";
import { CreateActivityRequest, CreateActivityRequestSchema } from "./createActivityValidators";
import { httpsCallable } from "firebase/functions";

async function createActivity(req: CreateActivityRequest) {
  const valResult = CreateActivityRequestSchema.safeParse(req);
  if (!valResult.success) { throw new Error("Invalid input"); }
  return await httpsCallable(functions, "createActivity")(valResult.data);
}

export default function useCreateActivity() {
  return useMutation({
    mutationFn: (req: CreateActivityRequest) => createActivity(req),
    onSuccess: (_data, { sessionId, sectionId }, _result, { client }) => {
      client.invalidateQueries({ queryKey: ['sessions', sessionId, 'sections', sectionId, 'schedule'] });
    }
  })
}