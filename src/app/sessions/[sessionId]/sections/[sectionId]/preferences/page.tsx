import ActivityPreferencesTable from "@/features/scheduling/activityPreferences/components/ActivityPreferencesTable/ActivityPreferencesTable";

interface SectionRouteParams {
  sessionId: string;
  sectionId: string;
}

export default async function ActivityPreferencesRoute(props: { params: Promise<SectionRouteParams> }) {
  const { sessionId, sectionId } = await props.params;
  return <ActivityPreferencesTable sessionId={sessionId} sectionId={sectionId} ageGroup="OCP" />
}
