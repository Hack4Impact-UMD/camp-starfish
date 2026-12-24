"use client";

import RequireAuth from "@/features/auth/RequireAuth";
import { useAuth } from "@/features/auth/useAuth";
import PreferencesPage from "@/features/scheduling/preferences/components/PreferencesPage";
import { Params } from "next/dist/server/request/params";
import { useParams } from "next/navigation";

interface PreferencesRouteParams extends Params {
  sessionId: string;
  sectionId: string;
}

export default function PreferencesRoute() {
  const { role } = useAuth();
  const { sessionId, sectionId } = useParams<PreferencesRouteParams>();
  return (
    <RequireAuth
      authCases={[
        {
          authFn: () => role === "ADMIN",
          component: (
            <PreferencesPage sessionId={sessionId} sectionId={sectionId} />
          ),
        },
      ]}
    />
  );
}
