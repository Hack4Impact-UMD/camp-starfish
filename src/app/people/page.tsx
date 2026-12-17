"use client";

import RequireAuth from "@/features/auth/RequireAuth";
import { useAuth } from "@/features/auth/useAuth";
import PeoplePage from "./PeoplePage";

export default function PeopleRoute() {
  const { token } = useAuth();
  return (
    <RequireAuth
      authCases={[
        {
          authFn: () => token?.claims.role === "ADMIN",
          component: <PeoplePage />,
        },
      ]}
    />
  );
}
