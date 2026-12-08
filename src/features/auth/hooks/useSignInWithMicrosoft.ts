import { auth } from "@/config/firebase";
import { useMutation } from "@tanstack/react-query";
import { OAuthProvider, signInWithPopup } from "firebase/auth";

async function signInWithMicrosoft() {
  try {
    return await signInWithPopup(auth, new OAuthProvider("microsoft.com"));
  } catch (error: unknown) {
    if (error instanceof Error) {
      if (error.message !== "auth/popup-closed-by-user") {
        throw error;
      }
      return;
    }
    throw Error("An unexpected error occurred");
  }
}

export default function useSignInWithMicrosoft() {
  return useMutation({
    mutationFn: signInWithMicrosoft
  })
}