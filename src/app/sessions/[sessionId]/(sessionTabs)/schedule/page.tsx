'use client';

import { Params } from "next/dist/server/request/params";
import { useParams } from "next/navigation";
import SessionCalendar from "../../../../../features/sessions/sections/components/SessionCalendar";

interface SessionRouteParams extends Params {
  sessionId: string;
}

export default function SessionPage() {
  const { sessionId } = useParams<SessionRouteParams>();
  if (!sessionId) return <></>
  return <SessionCalendar sessionId={sessionId} />
}