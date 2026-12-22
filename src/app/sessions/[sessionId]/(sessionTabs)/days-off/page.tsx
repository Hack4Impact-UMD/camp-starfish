"use client";

import RequireAuth from "@/features/auth/RequireAuth";
import { useAuth } from "@/features/auth/useAuth";
import DaysOffPage from "@/features/sessions/daysOff/components/DaysOffPage";
import { useParams } from "next/navigation";
import { Params } from "next/dist/server/request/params";

interface SessionRouteParams extends Params {
  sessionId: string;
}

export default function SessionDaysOffRoute() {
  const { sessionId } = useParams<SessionRouteParams>();
  const { role } = useAuth();
  return (
    <RequireAuth
      authCases={[
        {
          authFn: () => role === "ADMIN",
          component: <DaysOffPage sessionId={sessionId} />,
        },
      ]}
    />
  );
}
