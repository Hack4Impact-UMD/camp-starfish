import { useMutation } from "@tanstack/react-query";
import { OAuthProvider } from "firebase/auth";
import { signInWithProviderPopup } from "@/features/auth/signInWithProviderPopup";

export default function useSignInWithMicrosoft() {
  return useMutation({
    mutationFn: () => signInWithProviderPopup(new OAuthProvider("microsoft.com"))
  })
}
