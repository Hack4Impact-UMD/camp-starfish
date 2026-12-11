import { AuthProvider, GoogleAuthProvider, OAuthProvider, signInWithPopup } from "firebase/auth";
import { FirebaseError } from "firebase/app";
import { auth } from "@/config/firebase";

// Closing the popup (or opening a second one) isn't an error worth showing
const POPUP_DISMISSED_CODES = ["auth/popup-closed-by-user", "auth/cancelled-popup-request"];

async function signInWithProviderPopup(provider: AuthProvider) {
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

export async function signInWithGooglePopup() {
  return signInWithProviderPopup(new GoogleAuthProvider());
}

export async function signInWithMicrosoftPopup() {
  return signInWithProviderPopup(new OAuthProvider("microsoft.com"));
}

export async function signOut() {
  await auth.signOut();
}
