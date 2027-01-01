import { db } from "@/config/firebase";
import { setFreeplayDoc } from "@/data/firestore/freeplays";
import { getSessionDoc } from "@/data/firestore/sessions";
import { uuidv4 } from "@/types/utils/idTypes";
import { isDayInRange, MomentSchema } from "@/utils/timeUtils";
import { useMutation } from "@tanstack/react-query";
import { runTransaction, Timestamp, Transaction } from "firebase/firestore";
import z from "zod";

function createFreeplayRequestSchemaFactory(tx: Transaction) {
  return z.object({
    sessionId: z.uuidv4(),
    date: MomentSchema,
  }).refine(async (val) => {
    const session = await getSessionDoc(val.sessionId, tx);
    return isDayInRange(val.date, [session.startDate, session.endDate]);
  }, {
    error: "Date must be within the session's date range.",
    path: ['date']
  });
}
type CreateFreeplayRequest = z.infer<ReturnType<typeof createFreeplayRequestSchemaFactory>>;

async function createFreeplay(req: CreateFreeplayRequest) {
  const freeplayId = uuidv4();
  return await runTransaction(db, async (tx) => {
    const CreateFreeplayRequestSchema = createFreeplayRequestSchemaFactory(tx);
    const data = await CreateFreeplayRequestSchema.parseAsync(req);
    const { sessionId, date } = data;
    await setFreeplayDoc(sessionId, freeplayId, {
      date: Timestamp.fromDate(date.toDate()),
      buddies: {},
      posts: {}
    }, tx);
  });
}

export default function useCreateFreeplay() {
  return useMutation({
    mutationKey: ['create-freeplay'],
    mutationFn: createFreeplay
  })
}