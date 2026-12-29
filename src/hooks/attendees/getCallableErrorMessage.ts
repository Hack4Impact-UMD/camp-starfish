import { FirebaseError } from "firebase/app";

/** Messages the Cloud Function wrote for the user are shown as they are; network and unexpected failures only say "internal", so they get a readable one. */
export function getCallableErrorMessage(error: Error): string {
  if (error instanceof FirebaseError && error.code !== "functions/internal") return error.message;
  return "Something went wrong. Check your connection and try again.";
}
