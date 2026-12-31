import { CreateBunkRequest, CreateBunkRequestSchema } from "@/hooks/bunks/types";
import { UUIDV4, uuidv4 } from "@/types/utils/idTypes";
import { HttpsError, onCall } from "firebase-functions/https";
import { Transaction } from "firebase-admin/firestore";
import { adminDb } from "../../../config/firebaseAdminConfig";
import { listBunkDocs, setBunkDoc } from "../../../data/firestore/bunks";
import { getSessionDocIfExists } from "../../../data/firestore/sessions";

/**
 * Bunk jamboree preferences aren't written here: a bunk without any counts as unranked, and its ranks are added when
 * they're entered or when it gets its first member.
 */
async function createBunk(req: CreateBunkRequest): Promise<UUIDV4> {
  const { sessionId, bunkNum } = req;
  const bunkId = uuidv4();
  await adminDb.runTransaction(async (tx: Transaction) => {
    const [session, bunks] = await Promise.all([
      getSessionDocIfExists(sessionId, tx),
      listBunkDocs(sessionId, {}, tx),
    ]);
    if (!session) throw new HttpsError("not-found", "This session no longer exists.");
    if (bunks.docs.some(bunk => bunk.bunkNum === bunkNum)) {
      throw new HttpsError("already-exists", `Bunk ${bunkNum} is already in this session.`);
    }
    // 0 means the bunk has no lead counselor yet
    await setBunkDoc(sessionId, bunkId, { bunkNum, leadCounselorId: 0, counselorIds: [], camperIds: [] }, tx);
  });
  return bunkId;
}

const createBunkCloudFunction = onCall(async (req) => {
  if (!req.auth || !req.auth.token.role) {
    throw new HttpsError("unauthenticated", "You are not signed in.");
  } else if (req.auth.token.role !== "ADMIN") {
    throw new HttpsError("permission-denied", "You do not have permission to perform this action.");
  }

  const valResult = CreateBunkRequestSchema.safeParse(req.data);
  if (!valResult.success) {
    throw new HttpsError("invalid-argument", "Invalid input");
  }
  return await createBunk(valResult.data);
});

export default createBunkCloudFunction;
