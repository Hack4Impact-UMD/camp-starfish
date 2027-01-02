'use client';

import { UUIDV4 } from "@/types/utils/idTypes";

interface FreeplayPageProps {
  sessionId: string;
  freeplayId: UUIDV4;
}

export default function FreeplayPage(props: FreeplayPageProps) {
  const { sessionId, freeplayId } = props;
  return <div>Session: {sessionId}, Freeplay: {freeplayId}</div>
}