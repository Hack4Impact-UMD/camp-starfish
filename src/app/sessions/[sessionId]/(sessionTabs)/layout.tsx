"use client";

import useSession from "@/hooks/sessions/useSession";
import LoadingPage from "@/app/loading";
import SessionLayout from "../../../../components/SessionLayout";
import { useParams } from "next/navigation";
import { Params } from "next/dist/server/request/params";
import React from "react";

interface SessionRouteParams extends Params {
  sessionId: string;
}

interface SessionRouteProps {
  children: React.ReactNode;
}

export default function SessionRoute(props: SessionRouteProps) {
  const { children } = props;

  const { sessionId } = useParams<SessionRouteParams>();
  const { data: session, status } = useSession(sessionId);

  // A failed refetch keeps the loaded session, so it doesn't unmount a tab with unsaved changes
  if (session) return <SessionLayout session={session}>{children}</SessionLayout>;
  if (status === "error") return <p>Error loading session data</p>;
  return <LoadingPage />;
}
