import { HttpsError, onCall } from "firebase-functions/https";
import { z } from "zod";
import { adminDb } from "../../config/firebaseAdminConfig";
import { RootLevelCollection } from "@/data/firestore/types/collections";

const DeleteSessionRequestSchema = z.object({ sessionId: z.string().min(1) });

/** Deletes a session with everything under it (sections, schedules, attendees, bunks, ...), which a plain delete would leave behind. */
export const deleteSession = onCall(async (req) => {
  if (!req.auth || !req.auth.token.role) {
    throw new HttpsError("unauthenticated", "You are not signed in.");
  } else if (req.auth.token.role !== "ADMIN") {
    throw new HttpsError("permission-denied", "You do not have permission to perform this action.");
  }

  const result = DeleteSessionRequestSchema.safeParse(req.data);
  if (!result.success) {
    throw new HttpsError("invalid-argument", "Invalid Request");
  }

  try {
    const sessionRef = adminDb.collection(RootLevelCollection.SESSIONS).doc(result.data.sessionId);
    // Deleting the session together with its data would remove it even if some of its data couldn't be deleted.
    // Deleted last, it stays in the list until everything else is gone, so deleting it can be tried again.
    const subcollections = await sessionRef.listCollections();
    await Promise.all(subcollections.map((subcollection) => adminDb.recursiveDelete(subcollection)));
    await sessionRef.delete();
  } catch {
    throw new HttpsError("internal", "Failed to delete the session.");
  }
});
