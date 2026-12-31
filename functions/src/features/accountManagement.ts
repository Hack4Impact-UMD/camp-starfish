import { CallableRequest, HttpsError, onCall } from "firebase-functions/https";
import { beforeUserCreated } from "firebase-functions/v2/identity";
import moment from "moment";
import { z } from "zod";
import { adminAuth, adminDb } from "../config/firebaseAdminConfig";
import { FieldValue, Timestamp, UpdateData } from "firebase-admin/firestore";
import { batchGetPersonDocs, deletePersonDoc, getPersonDocById, getPersonDocIfExists, listCounselorDocsByEmail, updatePersonDoc } from "../data/firestore/people";
import { listSessionDocs, updateSessionDoc } from "../data/firestore/sessions";
import { removeAttendeeFromAllSessions } from "./sessions/attendees/attendeeManagement";
import { PersonDoc } from "@/data/firestore/types/documents";
import { CustomClaims } from "@/features/auth/types/clientAuthTypes";
import { UpdatePersonRequestSchema } from "@/hooks/people/types";
import { Counselor } from "@/types/people/personTypes";
import { isAdmin, isCamper } from "@/types/people/personTypeGuards";
import { isSameEmail } from "@/types/people/personUtils";
import { isAuthUserNotFound, requireCurrentAdmin } from "../serverUtils";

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
    // Campers can't sign in, so only counselors are looked up
    const [match] = await listCounselorDocsByEmail(email);
    if (!match) {
      throw new HttpsError("permission-denied", "User does not exist");
    }
    const uid = event.data.uid;
    // Read again in a transaction, so the claims can't come from a role or email that's being changed at the same time.
    // Only this person is read in it, so people signing in at once don't block each other.
    const customClaims = await adminDb.runTransaction(async (transaction) => {
      const person = await getPersonDocIfExists(match.id, transaction);
      if (!person || isCamper(person) || !isSameEmail(person.email, email)) {
        throw new HttpsError("permission-denied", "User does not exist");
      } else if (person.uid) {
        throw new HttpsError("failed-precondition", "An user with this email already exists");
      }
      await updatePersonDoc(person.id, { uid, uidLinkedAt: FieldValue.serverTimestamp() }, transaction);
      return getCustomClaims(person);
    });
    return { customClaims };
  } catch (error: unknown) {
    // Errors thrown on purpose above already have the right code and message
    if (error instanceof HttpsError) {
      throw error;
    }
    if (error instanceof Error) {
      throw new HttpsError("unknown", error.message);
    }
    throw new HttpsError("internal", "Failed to retrieve user information");
  }
});

function getCustomClaims(person: Counselor): CustomClaims {
  return isAdmin(person)
    ? { role: "ADMIN", campminderId: person.id, isSuperAdmin: person.isSuperAdmin === true }
    : { role: "STAFF", campminderId: person.id };
}

const PersonIdSchema = z.object({ personId: z.number() });

/** The ID of the person's own Auth account, if they have one. */
async function getAuthUid(person: Counselor): Promise<string | undefined> {
  try {
    if (person.uid) return (await adminAuth.getUser(person.uid)).uid;
    if (!person.email) return undefined;
    const authUser = await adminAuth.getUserByEmail(person.email);
    // Someone imported twice has two records with the same email, so keep the account if it belongs to another existing record.
    // Accounts that name no existing person are returned too, or they'd keep their access without a record.
    const ownerId: unknown = authUser.customClaims?.campminderId;
    const belongsToSomeoneElse = typeof ownerId === "number" && ownerId !== person.id && (await batchGetPersonDocs([ownerId])).length > 0;
    return belongsToSomeoneElse ? undefined : authUser.uid;
  } catch (error: unknown) {
    if (isAuthUserNotFound(error)) return undefined;
    throw error;
  }
}

// Far longer than checkAllowlist can run (blocking functions are cut off after 7 seconds)
const FIRST_SIGN_IN_SECONDS = 60;
const FIRST_SIGN_IN_MESSAGE = "This person is signing in for the first time. Try again in a minute.";

/**
 * Whether a person without an account may be about to get one. checkAllowlist links the uid and picks the claims before Auth
 * creates the account, so until it exists there's nothing to update or delete, and it would keep the old access. This
 * expires, since an account deleted in the Firebase console leaves a linked uid behind too.
 */
function isFirstSignInPending(person: Counselor, authUid: string | undefined): boolean {
  return !authUid && !!person.uid && !!person.uidLinkedAt && moment().diff(person.uidLinkedAt, "seconds") < FIRST_SIGN_IN_SECONDS;
}

async function deleteAuthAccount(uid: string): Promise<void> {
  try {
    await adminAuth.deleteUser(uid);
  } catch (error: unknown) {
    if (!isAuthUserNotFound(error)) throw error;
  }
}

/** Makes the claims of the person's account, if they have one, match their document. */
async function syncCustomClaims(personId: number): Promise<void> {
  // The transaction keeps the document from changing while the claims are set
  await adminDb.runTransaction(async (transaction) => {
    const person = await getPersonDocById(personId, transaction);
    if (isCamper(person)) return;
    const authUid = await getAuthUid(person);
    if (authUid) await adminAuth.setCustomUserClaims(authUid, getCustomClaims(person));
  });
}

/**
 * Edits a person and changes counselors between STAFF and ADMIN.
 *
 * Firestore and Auth can't share a transaction, so access is taken away before the document is saved and given only after.
 * If a step fails, the person has less access than their document says, never more, and saving again finishes the job.
 *
 * Accounts are tied to the email they were created with, so a new email deletes the old account. The person signs in with
 * the new email to get another one.
 */
const updatePerson = onCall(async (req: CallableRequest<unknown>) => {
  const { uid: callerUid, token: { campminderId: callerId } } = await requireCurrentAdmin(req, "Only admins can edit people.");

  const result = UpdatePersonRequestSchema.safeParse(req.data);
  if (!result.success) {
    throw new HttpsError("invalid-argument", "Invalid payload: " + result.error.message);
  }
  const { personId, name, gender, dateOfBirth, email, role } = result.data;

  let removedAdminClaims = false;
  let deletedAccount = false;
  try {
    await adminDb.runTransaction(async (transaction) => {
      const person = await getPersonDocIfExists(personId, transaction);
      if (!person) throw new HttpsError("not-found", "This person no longer exists.");

      const updates: UpdateData<PersonDoc> = {
        name,
        gender,
        dateOfBirth: dateOfBirth && Timestamp.fromDate(new Date(dateOfBirth)),
      };

      if (isCamper(person)) {
        if (email || role) throw new HttpsError("failed-precondition", "Campers can't have an email or another role.");
        await updatePersonDoc(personId, updates, transaction);
        return;
      }

      const isNewEmail = !!email && !isSameEmail(email, person.email);
      const isNewRole = !!role && role !== person.role;
      const authUid = await getAuthUid(person);
      if (authUid === callerUid && person.role !== "ADMIN") {
        // syncCustomClaims would make their account match the document
        throw new HttpsError("failed-precondition", "Your own record says you're staff, so saving it would remove your admin access. Ask another admin to change your role first.");
      }

      // An earlier attempt of this transaction may have deleted the account itself
      const isSigningIn = !deletedAccount && isFirstSignInPending(person, authUid);
      if (isNewEmail || isNewRole) {
        if (isSigningIn) throw new HttpsError("failed-precondition", FIRST_SIGN_IN_MESSAGE);
        if (personId === callerId || authUid === callerUid) {
          throw new HttpsError("failed-precondition", "You can't change your own email or role. Ask another admin to do it.");
        }
        if (isAdmin(person) && person.isSuperAdmin) {
          throw new HttpsError("failed-precondition", "The email and role of a super admin can't be changed.");
        }
        // Checked again in the transaction, in case the caller is being demoted at the same time. Older admin accounts have no
        // campminderId or document to check.
        const caller = typeof callerId === "number" ? await getPersonDocIfExists(callerId, transaction) : undefined;
        if (caller && caller.role !== "ADMIN") throw new HttpsError("permission-denied", "Only admins can change emails and roles.");
      }
      if (isNewEmail && (await listCounselorDocsByEmail(email, transaction)).length > 0) {
        throw new HttpsError("already-exists", "Another person already uses this email.");
      }
      const isDemotion = isNewRole && role === "STAFF";
      const sessionsAttendedAsAdmin = isDemotion
        ? await listSessionDocs({ where: [{ fieldPath: "attendeeIds.admins", operation: "array-contains", value: personId }] }, transaction)
        : [];

      if (authUid && isNewEmail) {
        await deleteAuthAccount(authUid);
        deletedAccount = true;
      } else if (authUid && isDemotion) {
        removedAdminClaims = true;
        await adminAuth.setCustomUserClaims(authUid, { role: "STAFF", campminderId: personId } satisfies CustomClaims);
      }

      await Promise.all([
        updatePersonDoc(personId, {
          ...updates,
          email,
          role,
          isSuperAdmin: isNewRole ? (role === "ADMIN" ? false : FieldValue.delete()) : undefined,
          // checkAllowlist only accepts people without a uid, so an account that's gone can't stay linked
          ...(person.uid && (isNewEmail || (!authUid && !isSigningIn)) && { uid: FieldValue.delete(), uidLinkedAt: FieldValue.delete() }),
        } as UpdateData<PersonDoc>, transaction),
        // STAFF can only open sessions that list them as staff (firestore.rules). Their attendee doc stays ADMIN, since that's
        // how they're scheduled there. A promotion changes nothing, since ADMINs can open every session.
        ...sessionsAttendedAsAdmin.map(session => updateSessionDoc(session.id, {
          "attendeeIds.admins": FieldValue.arrayRemove(personId),
          "attendeeIds.staff": FieldValue.arrayUnion(personId),
        }, transaction)),
      ]);
    });
  } catch (error: unknown) {
    // The document wasn't changed, e.g. because the caller was demoted meanwhile, so give back the access it says they have.
    // If this fails too, saving again repairs it.
    if (removedAdminClaims) await syncCustomClaims(personId).catch(() => undefined);
    if (deletedAccount) {
      throw new HttpsError("aborted", "This person can't sign in at the moment, because the changes were only partly saved. Save again to finish.");
    }
    throw error;
  }

  // Always done, even if nothing changed, so saving again repairs claims that an earlier call failed to set
  try {
    await syncCustomClaims(personId);
  } catch {
    throw new HttpsError("aborted", "The changes were saved, but this person's access couldn't be updated. Save again to finish.");
  }
});

/**
 * Deletes a person along with their account and their place in every session. Schedules stay as they are (see removeAttendee).
 * The person's document goes last, so if a step fails they're still listed and can be deleted again to finish.
 */
const deletePerson = onCall(async (req: CallableRequest<unknown>) => {
  const auth = await requireCurrentAdmin(req, "Only admins can delete people.");

  const result = PersonIdSchema.safeParse(req.data);
  if (!result.success) {
    throw new HttpsError("invalid-argument", "Invalid payload: " + result.error.message);
  }
  const { personId } = result.data;
  if (auth.token.campminderId === personId) {
    throw new HttpsError("failed-precondition", "You cannot delete your own account.");
  }

  let person;
  try {
    person = await getPersonDocById(personId);
  } catch {
    throw new HttpsError("not-found", "This person no longer exists.");
  }

  if (isAdmin(person) && person.isSuperAdmin) {
    throw new HttpsError("failed-precondition", "Super admin account cannot be deleted.");
  }

  const linkedUid = isCamper(person) ? undefined : person.uid;
  if (!isCamper(person)) {
    let authUid: string | undefined;
    try {
      authUid = await getAuthUid(person);
    } catch {
      throw new HttpsError("internal", "Failed to look up the user's authentication account.");
    }
    if (authUid === auth.uid) {
      throw new HttpsError("failed-precondition", "You cannot delete your own account.");
    }

    if (isFirstSignInPending(person, authUid)) {
      throw new HttpsError("failed-precondition", FIRST_SIGN_IN_MESSAGE);
    }

    // Revoke access first. Some users may have no Auth account, which is fine.
    if (authUid) {
      try {
        await deleteAuthAccount(authUid);
      } catch {
        throw new HttpsError("internal", "Failed to delete the user's authentication account.");
      }
    }
  }

  try {
    await removeAttendeeFromAllSessions(personId);
    await adminDb.runTransaction(async (transaction) => {
      const current = await getPersonDocIfExists(personId, transaction);
      // Someone who started signing in after the check above still needs their document, so that deleting again finds the account
      if (current && !isCamper(current) && current.uid && current.uid !== linkedUid) throw new Error("Signed in while being deleted");
      await deletePersonDoc(personId, transaction);
    });
  } catch {
    throw new HttpsError("aborted", "This person was only partly deleted. Delete them again to finish.");
  }
});

export const accountManagementCloudFunctions = {
  checkAllowlist,
  updatePerson,
  deletePerson,
};
