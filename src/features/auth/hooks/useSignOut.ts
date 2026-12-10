import { auth } from "@/config/firebase";
import useNotifications from "@/features/notifications/useNotifications";
import { useMutation } from "@tanstack/react-query";
import { useRouter } from "next/navigation";

export default function useSignOut() {
  const router = useRouter();
  const notifications = useNotifications();
  return useMutation({
    mutationFn: async () => auth.signOut(),
    onSuccess: () => router.push('/'),
    onError: () => notifications.error("Failed to sign out. Please try again.")
  })
}