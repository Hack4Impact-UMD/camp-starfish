import { CallableRequest, HttpsError, onCall } from "firebase-functions/https";
import { beforeUserCreated } from "firebase-functions/v2/identity";
import { z } from "zod";
import { adminAuth } from "../config/firebaseAdminConfig";
import { batchGetPersonDocs, getPersonDocByEmail, getPersonDocById, deletePersonDoc, updatePersonDoc } from "../data/firestore/people";
import { CustomClaims } from "@/features/auth/types/clientAuthTypes";
import { Person } from "@/types/people/personTypes";
import { isAdmin, isCamper } from "@/types/people/personTypeGuards";

// The sign-in methods offered in the app (see src/features/auth)
const ALLOWED_PROVIDER_IDS = ["google.com", "microsoft.com"];

const checkAllowlist = beforeUserCreated(async (event) => {
  if (!event.data) {
    throw new HttpsError("invalid-argument", "Missing user data");
  }

  const email = event.data.email;
  if (!email) {
    throw new HttpsError("failed-precondition", "User has no email address");
  }

  const providerId = event.additionalUserInfo?.providerId;
  if (!providerId || !ALLOWED_PROVIDER_IDS.includes(providerId)) {
    throw new HttpsError("permission-denied", "Sign in with Google or Microsoft.");
  }
  
  try {
    const person = await getPersonDocByEmail(email);
    if (person.role === "CAMPER") {
      throw new HttpsError("failed-precondition", "User does not exist");
    } else if (person.uid) {
      throw new HttpsError("failed-precondition", "An user with this email already exists");
    }
    await updatePersonDoc(person.id, { uid: event.data.uid });
    return {
      customClaims: (person.role === "ADMIN" ?
        {
          role: "ADMIN",
          campminderId: person.id,
          isSuperAdmin: false
        } : {
          role: person.role,
          campminderId: person.id
        }) satisfies CustomClaims
    }
  } catch (error: unknown) {
    // Errors thrown on purpose above already have the right code and message
    if (error instanceof HttpsError) {
      throw error;
    }
    if (error instanceof Error) {
      if (error.message === "No person with email found") {
        throw new HttpsError("permission-denied", "User does not exist");
      }
      throw new HttpsError("unknown", error.message);
    }
    throw new HttpsError("internal", "Failed to retrieve user information");
  }
});

const PersonIdSchema = z.object({ personId: z.number() });

function isAuthUserNotFound(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: string }).code === "auth/user-not-found"
  );
}

/** The ID of the person's own Auth account, if they have one. */
async function getAuthUid(person: Person): Promise<string | undefined> {
  if (isCamper(person)) return undefined;
  if (person.uid) return person.uid;
  if (!person.email) return undefined;
  try {
    const authUser = await adminAuth.getUserByEmail(person.email);
    // Someone imported twice has two records with the same email, so keep the account if it belongs to another existing record.
    // Accounts that name no existing person are deleted too, or they'd keep their access without a record.
    const ownerId: unknown = authUser.customClaims?.campminderId;
    const belongsToSomeoneElse = typeof ownerId === "number" && ownerId !== person.id && (await batchGetPersonDocs([ownerId])).length > 0;
    return belongsToSomeoneElse ? undefined : authUser.uid;
  } catch (error: unknown) {
    if (isAuthUserNotFound(error)) return undefined;
    throw error;
  }
}

const deletePerson = onCall(async (req: CallableRequest<unknown>) => {
  if (!req.auth || req.auth.token.role !== "ADMIN") {
    throw new HttpsError("permission-denied", "Only admins can delete people.");
  }

  const result = PersonIdSchema.safeParse(req.data);
  if (!result.success) {
    throw new HttpsError("invalid-argument", "Invalid payload: " + result.error.message);
  }
  const { personId } = result.data;
  if (req.auth.token.campminderId === personId) {
    throw new HttpsError("failed-precondition", "You cannot delete your own account.");
  }

  let person;
  try {
    person = await getPersonDocById(personId);
  } catch {
    throw new HttpsError("not-found", "User not found.");
  }

  if (isAdmin(person) && person.isSuperAdmin) {
    throw new HttpsError("failed-precondition", "Super admin account cannot be deleted.");
  } else if (isCamper(person)) {
    try {
      return await deletePersonDoc(personId);
    } catch {
      throw new HttpsError("internal", "Failed to delete the user record.");
    }
  }

  let authUid: string | undefined;
  try {
    authUid = await getAuthUid(person);
  } catch {
    throw new HttpsError("internal", "Failed to look up the user's authentication account.");
  }
  if (authUid === req.auth.uid) {
    throw new HttpsError("failed-precondition", "You cannot delete your own account.");
  }

  // Revoke access first: delete the Auth account if this person has one. Some users may have no Auth account, which is fine.
  if (authUid) {
    try {
      await adminAuth.deleteUser(authUid);
    } catch (error: unknown) {
      if (!isAuthUserNotFound(error)) {
        throw new HttpsError("internal", "Failed to delete the user's authentication account.");
      }
    }
  }

  try {
    await deletePersonDoc(personId);
  } catch {
    throw new HttpsError("internal", "Failed to delete the user record.");
  }
});

export const accountManagementCloudFunctions = {
  checkAllowlist,
  deletePerson,
};