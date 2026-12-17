import { auth } from "@/config/firebase";
import { FirebaseError } from "firebase/app";
import { AuthProvider, signInWithPopup } from "firebase/auth";

// Closing the popup (or opening a second one) isn't an error worth showing
const POPUP_DISMISSED_CODES = ["auth/popup-closed-by-user", "auth/cancelled-popup-request"];

export async function signInWithProviderPopup(provider: AuthProvider) {
  try {
    return await signInWithPopup(auth, provider);
  } catch (error: unknown) {
    if (error instanceof FirebaseError && POPUP_DISMISSED_CODES.includes(error.code)) {
      return;
    }
    if (error instanceof Error) {
      throw Error(error.message);
    }
    throw Error("An unexpected error occurred");
  }
}
