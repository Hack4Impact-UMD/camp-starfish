"use client";
import { useState } from "react";
import { Button, Text, Title } from "@mantine/core";
import { SectionSchedule } from "@/types/scheduling/schedulingTypes";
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
import useSaveSectionSchedule, { ScheduleConflictError } from "@/features/scheduling/generation/hooks/useSaveSectionSchedule";
import openConfirmationModal from "./modals/ConfirmationModal";
import useNotifications from "@/features/notifications/useNotifications";
import useUnsavedChangesWarning from "@/hooks/useUnsavedChangesWarning";
import PageContainer from "@/components/PageContainer";

interface SectionPageProps {
  sessionId: string;
  sectionId: string;
}

export default function SectionPage(props: SectionPageProps) {
  const { sessionId, sectionId } = props;

  const sessionQuery = useSession(sessionId);
  const sectionQuery = useSection(sessionId, sectionId);

  // Only show loading/error when there's no data yet. A failed background refetch keeps the cached data,
  // and unmounting SectionPageContent then would throw away the user's unsaved edits.
  if (!sessionQuery.data || !sectionQuery.data) {
    if (sessionQuery.isError || sectionQuery.isError) {
      return <p>Error loading session data</p>;
    }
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
  const saveSectionScheduleMutation = useSaveSectionSchedule();

  const publishMutation = usePublishSectionSchedule();
  const notifications = useNotifications();

  // Unsaved manual edits to the schedule (from drag & drop), plus the saved schedule they were made on top of,
  // so saving only writes what changed and can detect edits made elsewhere. null = showing the saved schedule.
  // A null base marks a schedule that must overwrite the saved one (a generated schedule that hasn't been saved
  // yet, e.g. because saving it failed), so saving it again overwrites instead of looking for changed lists.
  const [draft, setDraft] = useState<{ schedule: SectionSchedule; base: SectionSchedule | null } | null>(null);
  const hasUnsavedChanges = draft !== null;

  const handleScheduleChange = (schedule: SectionSchedule, previousSchedule: SectionSchedule) =>
    setDraft((current) => ({ schedule, base: current ? current.base : previousSchedule }));

  useUnsavedChangesWarning(hasUnsavedChanges);

  /** Saves a schedule. With a base, only the edits made on top of it are saved; with a null base, the whole schedule is overwritten. */
  const saveSchedule = (schedule: SectionSchedule, base: SectionSchedule | null, successMessage: string) => {
    // Show the schedule being saved right away, so edits made during the save build on it.
    // Keep the base as is: if the save fails, retrying must save the same way (in particular, overwrite again).
    setDraft({ schedule, base });
    saveSectionScheduleMutation.mutate(
      { sectionSchedule: schedule, baseSchedule: base ?? undefined },
      {
        onSuccess: (_data, { sectionSchedule }) => {
          // Only clear the draft if no edits were made while saving; otherwise keep the newer edits unsaved,
          // now on top of what was just saved
          setDraft((current) =>
            !current || current.schedule === sectionSchedule ? null : { ...current, base: sectionSchedule },
          );
          notifications.success(successMessage);
        },
        onError: (error) =>
          notifications.error(
            error instanceof ScheduleConflictError
              ? "Someone else changed this schedule since you started editing, so your changes weren't saved. Discard them to load the latest schedule, then redo them."
              : "Failed to save the schedule. Your changes are still here; please try again.",
          ),
      },
    );
  };

  // Generated schedules are saved immediately; admins can then adjust them with drag & drop
  const generateSchedule = () =>
    generateSectionScheduleMutation.mutate(
      {
        sessionId: session.id,
        sectionId: section.id,
      },
      {
        onSuccess: (data) =>
          saveSchedule(
            { ...data, sessionId: session.id, sectionId: section.id },
            null,
            "Schedule generated and saved.",
          ),
        onError: () => notifications.error("Failed to generate the schedule. Please try again."),
      },
    );

  return (
    <PageContainer>
      <div className="flex flex-col gap-md md:flex-row md:items-center md:justify-between">
        <div>
          <Title order={1} className="text-2xl mb-2 font-bold">
            {session.name}
          </Title>
          <Text className="text-sm text-primary-5 mb-4 italic">
            {`Last published: ${
              section && section.publishedAt
                ? moment(section.publishedAt).format("MM/DD/YYYY hh:mm:ss A")
                : "N/A"
            }`}
          </Text>
        </div>
        <div className="flex items-center gap-2">
          {saveSectionScheduleMutation.isPending ? (
            <Text className="text-sm italic">Saving...</Text>
          ) : (
            hasUnsavedChanges && (
              <Text className="text-sm italic text-warning">Unsaved changes</Text>
            )
          )}
          <Button
            color="green"
            onClick={() =>
              openConfirmationModal({
                title: "Generate a new schedule?",
                message:
                  "This will replace and save over the current schedule, including any unsaved edits.",
                onConfirm: generateSchedule,
              })
            }
            loading={generateSectionScheduleMutation.isPending}
            disabled={saveSectionScheduleMutation.isPending}
          >
            GENERATE
          </Button>
          <Button
            color="green"
            onClick={() => draft && saveSchedule(draft.schedule, draft.base, "Schedule saved.")}
            loading={saveSectionScheduleMutation.isPending}
            disabled={!hasUnsavedChanges}
          >
            SAVE
          </Button>
          <Button
            color="neutral"
            variant="outline"
            onClick={() => setDraft(null)}
            disabled={!hasUnsavedChanges || saveSectionScheduleMutation.isPending}
          >
            DISCARD
          </Button>
          <Button
            color="green"
            // Don't stamp publishedAt on a schedule that's about to be replaced or isn't fully saved yet
            disabled={
              hasUnsavedChanges ||
              generateSectionScheduleMutation.isPending ||
              saveSectionScheduleMutation.isPending
            }
            loading={publishMutation.isPending}
            onClick={() => {
              publishMutation.mutate(
                {
                  sessionId: session.id,
                  sectionId: section.id,
                },
                {
                  onSuccess: () => notifications.success("Schedule published."),
                  onError: () => notifications.error("Failed to publish the schedule. Please try again."),
                },
              );
            }}
          >
            PUBLISH
          </Button>
          <DownloadDaySchedulePDFButton
            sectionId={section.id}
            sessionId={session.id}
            date={section.startDate}
            disabled={hasUnsavedChanges}
          />
        </div>
      </div>
      <ActivityGrid
        sessionId={session.id}
        sectionId={section.id}
        draftSchedule={draft?.schedule}
        onScheduleChange={handleScheduleChange}
      />
    </PageContainer>
  );
}
