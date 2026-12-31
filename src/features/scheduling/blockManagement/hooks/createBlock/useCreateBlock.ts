import { functions } from "@/config/firebase";
import { useMutation } from "@tanstack/react-query";
import { httpsCallable } from "firebase/functions";
import { CreateBlockRequest, CreateBlockRequestSchema } from "./createBlockValidators";

async function createBlock(req: CreateBlockRequest) {
  const valResult = CreateBlockRequestSchema.safeParse(req);
  if (!valResult.success) { throw new Error("Invalid input"); }
  return await httpsCallable(functions, "createBlock")(JSON.stringify(valResult.data));
}

export default function useCreateBlock() {
  return useMutation({
    mutationKey: ['create-block'],
    mutationFn: createBlock,
    onSuccess: (_data, variables, _onMutateResult, { client }) => {
      const { sessionId, sectionId } = variables;
      client.invalidateQueries({
        predicate: (query) => query.queryHash === JSON.stringify(['sessions', sessionId, 'sections', sectionId, 'schedule']) ||
          query.queryHash === JSON.stringify(['sessions', sessionId, 'sections', sectionId, 'activityPreferences'])
      })
    },
  })
}