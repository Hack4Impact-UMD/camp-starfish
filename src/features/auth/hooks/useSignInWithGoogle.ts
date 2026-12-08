import { auth } from "@/config/firebase";
import { useMutation } from "@tanstack/react-query";
import { GoogleAuthProvider, signInWithPopup } from "firebase/auth";

async function signInWithGoogle() {
  try {
    return await signInWithPopup(auth, new GoogleAuthProvider());
  } catch (error: unknown) {
    if (error instanceof Error) {
      if (error.message !== "auth/popup-closed-by-user") {
        throw Error(error.message);
      }
      return;
    }
    throw Error("An unexpected error occurred");
  }
}

export default function useSignInWithGoogle() {
  return useMutation({
    mutationFn: signInWithGoogle
  })
}