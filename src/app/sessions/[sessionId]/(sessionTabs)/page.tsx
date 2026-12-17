import { redirect } from "next/navigation";

interface SessionRouteParams {
  sessionId: string;
}

export default async function SessionPage({ params }: { params: Promise<SessionRouteParams> }) {
  const { sessionId } = await params;
  redirect(`/sessions/${sessionId}/schedule`);
}