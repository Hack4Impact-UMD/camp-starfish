"use client";

import RequireAuth from "@/features/auth/RequireAuth";
import LoginPage from "../components/LoginPage";
import CounselorHomePage from "../components/CounselorHomePage";
import { useAuth } from "@/features/auth/useAuth";
import { Role } from "@/types/people/personTypes";

export default function HomePage() {
  const { token } = useAuth();
  const role = token?.claims.role as Role | undefined;

  return (
    <RequireAuth
      authCases={[
        {
          authFn: () => !token,
          component: <LoginPage />,
        },
        {
          authFn: () => role === "ADMIN" || role === "STAFF",
          component: <CounselorHomePage />,
        },
      ]}
    />
  );
}
