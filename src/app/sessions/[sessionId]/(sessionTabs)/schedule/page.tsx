'use client';

import { Params } from "next/dist/server/request/params";
import { useParams } from "next/navigation";
import SessionCalendar from "./SessionCalendar";
import { SmallDirectoryBlock } from "@/components/SmallDirectoryBlock";

interface SessionRouteParams extends Params {
  sessionId: string;
}

export default function SessionPage() {
  const { sessionId } = useParams<SessionRouteParams>();
  return <>
    <SessionCalendar sessionId={sessionId} />
    <SmallDirectoryBlock sessionId={sessionId} />
  </>
}