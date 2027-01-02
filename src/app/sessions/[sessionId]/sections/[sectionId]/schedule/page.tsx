import SectionSchedulePage from "@/components/SectionSchedulePage";

interface SectionRouteParams {
  sessionId: string;
  sectionId: string;
}

export default async function SectionRoute(props: {
  params: Promise<SectionRouteParams>;
}) {
  const { sessionId, sectionId } = await props.params;
  return (
    <SectionSchedulePage sessionId={sessionId} sectionId={sectionId} />
  );
}
