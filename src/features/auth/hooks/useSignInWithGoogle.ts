import { useMutation } from "@tanstack/react-query";
import { GoogleAuthProvider } from "firebase/auth";
import { signInWithProviderPopup } from "@/features/auth/signInWithProviderPopup";

export default function useSignInWithGoogle() {
  return useMutation({
    mutationFn: () => signInWithProviderPopup(new GoogleAuthProvider())
  })
}
