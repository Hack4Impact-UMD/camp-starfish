"use client";
import { Button, Text, Title } from "@mantine/core";
import { Session, SchedulingSection } from "@/types/sessions/sessionTypes";
import LoadingPage from "@/app/loading";
import { usePublishSectionSchedule } from "@/features/scheduling/publishing/publishSectionSchedule";
import moment from "moment";
import useSession from "@/hooks/sessions/useSession";
import useSection from "@/hooks/sections/useSection";
import DownloadDaySchedulePDFButton from "@/features/scheduling/exporting/DownloadDaySchedulePDFButton";
import { isCommonSection } from "@/types/sessions/sessionTypeGuards";
import ActivityGrid from "@/components/ActivityGrid/ActivityGrid";
import useGenerateSectionSchedule from "@/features/scheduling/generation/hooks/useGenerateSectionSchedule.";
import { useState } from "react";
import { SectionSchedule } from "@/types/scheduling/schedulingTypes";
import openConfirmationModal from "./modals/ConfirmationModal";
import PageContainer from "@/components/PageContainer";
import useNotifications from "@/features/notifications/useNotifications";

interface SectionPageProps {
  sessionId: string;
  sectionId: string;
}

export default function SectionPage(props: SectionPageProps) {
  const { sessionId, sectionId } = props;

  const sessionQuery = useSession(sessionId);
  const sectionQuery = useSection(sessionId, sectionId);

  if ((!sessionQuery.data && sessionQuery.isError) || (!sectionQuery.data && sectionQuery.isError)) {
    return <p>Error loading session data</p>;
  } else if (sessionQuery.isPending || sectionQuery.isPending) {
    return <LoadingPage />;
  }

  if (isCommonSection(sectionQuery.data)) return <p>Common Section provided</p>;

  return (
    <SectionPageContent
      session={sessionQuery.data}
      section={sectionQuery.data}
    />
  );
}

interface SectionPageContentProps {
  session: Session;
  section: SchedulingSection;
}

function SectionPageContent(props: SectionPageContentProps) {
  const { session, section } = props;

  const generateSectionScheduleMutation = useGenerateSectionSchedule();
  const [draft, setDraft] = useState<{ schedule: SectionSchedule; baseline: SectionSchedule } | null>(null);
  const notifications = useNotifications();

  const publishMutation = usePublishSectionSchedule();

  const generateSchedule = () =>
    generateSectionScheduleMutation.mutate(
      { sessionId: session.id, sectionId: section.id },
      { onSuccess: (data) => setDraft(data), onError: (error) => notifications.error(error.message, "Failed to generate schedule") },
    );

  return (
    <PageContainer>
      <div className="flex flex-col gap-md md:flex-row md:items-center md:justify-between">
        <div>
          <Title order={1} className="text-2xl mb-2 font-bold">
            {session.name}
          </Title>
          <Text className="text-sm text-primary-5 mb-4 italic">
            {`Last generated: ${
              section && section.publishedAt
                ? moment(section.publishedAt).format("MM/DD/YYYY hh:mm:ss A")
                : "N/A"
            }`}
          </Text>
        </div>
        <div className="flex gap-2">
          <Button
            color="green"
            onClick={() =>
              openConfirmationModal({
                title:
                  "Generate a new schedule? You can review it before saving.",
                onConfirm: generateSchedule,
                loading:
                  generateSectionScheduleMutation.isPending,
              })
            }
            loading={
              generateSectionScheduleMutation.isPending
            }
          >
            GENERATE
          </Button>
          <Button
            color="green"
            disabled={!!draft}
            onClick={() => {
              publishMutation.mutate({
                sessionId: session.id,
                sectionId: section.id,
              });
            }}
          >
            PUBLISH
          </Button>
          <DownloadDaySchedulePDFButton
            sectionId={section.id}
            sessionId={session.id}
            date={section.startDate}
            disabled={!!draft}
          />
        </div>
      </div>
      <ActivityGrid sessionId={session.id} sectionId={section.id} draft={draft} onClearDraft={() => setDraft(null)} />
    </PageContainer>
  );
}
