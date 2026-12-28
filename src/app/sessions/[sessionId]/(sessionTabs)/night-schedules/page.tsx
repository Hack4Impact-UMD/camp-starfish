"use client";

import NightSchedulesPage from "@/features/sessions/nightSchedules/components/NightSchedulesPage";
import { useParams } from "next/navigation";
import { Params } from "next/dist/server/request/params";

interface SessionRouteParams extends Params {
  sessionId: string;
}

export default function SessionNightSchedulesRoute() {
  const { sessionId } = useParams<SessionRouteParams>();
  return <NightSchedulesPage sessionId={sessionId} />;
}
