"use client";

import RequireAuth from "@/features/auth/RequireAuth";
import { useAuth } from "@/features/auth/useAuth";
import ProgramAreasPage from "@/app/program-areas/ProgramAreasPage";

export default function ProgramAreasRoute() {
  const { token } = useAuth();
  return (
    <RequireAuth
      authCases={[
        {
          authFn: () => token?.claims.role === "ADMIN",
          component: <ProgramAreasPage />,
        },
      ]}
    />
  );
}
