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

  switch (status) {
    case "pending":
      return <LoadingPage />;
    case "error":
      return <p>Error loading session data</p>;
    case "success":
      return <SessionLayout session={session}>{children}</SessionLayout>;
  }
}
