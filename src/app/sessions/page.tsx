"use client";

import SessionsPage from "@/components/SessionsPage";
import RequireAuth from "@/features/auth/RequireAuth";
import { useAuth } from "@/features/auth/useAuth";

export default function Page() {
  const { role } = useAuth();

  return (
    <RequireAuth
      authCases={[
        {
          authFn: () => !!role,
          component: <SessionsPage />,
        },
      ]}
      fallbackComponent={<p>You do not have permission to access this page.</p>}
    />
  );
}
