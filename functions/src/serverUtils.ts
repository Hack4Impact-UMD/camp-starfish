import { CallableRequest, HttpsError } from "firebase-functions/https";
import { adminAuth } from "./config/firebaseAdminConfig";
import { DecodedIdTokenWithCustomClaims } from "./types/serverAuthTypes";

export async function isIdTokenValid(idToken: string | undefined | null): Promise<DecodedIdTokenWithCustomClaims | false> {
  if (!idToken) {
    return false;
  }

  let decodedToken: DecodedIdTokenWithCustomClaims | false;
  try {
    decodedToken = await adminAuth.verifyIdToken(idToken);
  } catch {
    return false;
  }
  return decodedToken;
}

/**
 * Fails unless the caller is an ADMIN right now. Their token alone isn't enough to manage people: it still says ADMIN for up
 * to an hour after they were demoted or their account was deleted, long enough to give another account of theirs access.
 */
export async function requireCurrentAdmin(req: CallableRequest<unknown>, message: string): Promise<NonNullable<CallableRequest["auth"]>> {
  if (!req.auth || req.auth.token.role !== "ADMIN") {
    throw new HttpsError("permission-denied", message);
  }
  let currentRole: unknown;
  try {
    currentRole = (await adminAuth.getUser(req.auth.uid)).customClaims?.role;
  } catch (error: unknown) {
    if (!isAuthUserNotFound(error)) throw new HttpsError("internal", "Failed to check your access. Try again.");
  }
  if (currentRole !== "ADMIN") {
    throw new HttpsError("permission-denied", message);
  }
  return req.auth;
}

export function isAuthUserNotFound(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: string }).code === "auth/user-not-found"
  );
}
