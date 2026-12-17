"use client";

import AttendeesTable from "@/features/sessions/attendees/components/AttendeesTable/AttendeesTable";
import { useParams } from "next/navigation";
import { Params } from "next/dist/server/request/params";

interface SessionRouteParams extends Params {
  sessionId: string;
}

export default function SessionAttendeesRoute() {
  const { sessionId } = useParams<SessionRouteParams>();
  return <AttendeesTable sessionId={sessionId} />;
}
