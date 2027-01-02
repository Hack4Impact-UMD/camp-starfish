import { redirect } from "next/navigation";

interface SectionRouteParams {
  sessionId: string;
  sectionId: string;
}

export default async function SectionRoute(props: {
  params: Promise<SectionRouteParams>;
}) {
  const { sessionId, sectionId } = await props.params;
  redirect(`/sessions/${sessionId}/sections/${sectionId}/schedule`);
}
