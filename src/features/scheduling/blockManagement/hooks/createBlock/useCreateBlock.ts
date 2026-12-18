import { db, functions } from "@/config/firebase";
import { updateActivityPreferencesDoc } from "@/data/firestore/activityPreferences";
import { updateSectionScheduleDoc } from "@/data/firestore/sectionSchedules";
import { BlockDoc, SectionScheduleDoc } from "@/data/firestore/types/documents";
import { uuidv4 } from "@/types/utils/idTypes";
import { TimeOnlyMomentSchema } from "@/utils/timeUtils";
import { useMutation } from "@tanstack/react-query";
import { runTransaction, Timestamp, Transaction, UpdateData } from "firebase/firestore";
import z from "zod";
import * as SessionUtils from "@/types/sessions/sessionUtils";
import { getSessionDoc } from "@/data/firestore/sessions";
import { httpsCallable } from "firebase/functions";
import { CreateBlockRequest, CreateBlockRequestSchema } from "./createBlockValidators";

async function createBlock(req: CreateBlockRequest) {
  const valResult = CreateBlockRequestSchema.safeParse(req);
  if (!valResult.success) { throw new Error("Invalid input"); }
  return await httpsCallable(functions, "createBlock")(valResult.data);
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