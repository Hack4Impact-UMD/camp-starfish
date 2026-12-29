"use client";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { Alert, Button, Checkbox, Text, Title } from "@mantine/core";
import { useAuth } from "@/features/auth/useAuth";
import { SectionSchedule } from "@/types/scheduling/schedulingTypes";
import { Session, SchedulingSection } from "@/types/sessions/sessionTypes";
import LoadingPage from "@/app/loading";
import {
  ScheduleChangedSincePublishError,
  usePublishSectionSchedule,
} from "@/features/scheduling/publishing/publishSectionSchedule";
import useSession, { sessionQueryOptions } from "@/hooks/sessions/useSession";
import useSection, { sectionQueryOptions } from "@/hooks/sections/useSection";
import DownloadDaySchedulePDFButton from "@/features/scheduling/exporting/DownloadDaySchedulePDFButton";
import { isCommonSection } from "@/types/sessions/sessionTypeGuards";
import ActivityGrid from "@/components/ActivityGrid/ActivityGrid";
import useGenerateSectionSchedule, {
  ScheduleGenerationError,
} from "@/features/scheduling/generation/hooks/useGenerateSectionSchedule.";
import useSaveSectionSchedule, {
  ScheduleChangedError,
  ScheduleConflictError,
} from "@/features/scheduling/generation/hooks/useSaveSectionSchedule";
import openConfirmationModal from "./modals/ConfirmationModal";
import useNotifications from "@/features/notifications/useNotifications";
import useUnsavedChangesWarning, {
  UNSAVED_CHANGES_GUARD_ATTRIBUTE,
} from "@/hooks/useUnsavedChangesWarning";
import PageContainer from "@/components/PageContainer";
import useSectionSchedule from "@/hooks/schedules/useSectionSchedule";
import useAttendeeList from "@/hooks/attendees/useAttendeeList";
import useBunkList from "@/hooks/bunks/useBunkList";
import useDaysOffSchedule from "@/hooks/daysOffSchedules/useDaysOffSchedule";
import useSectionList from "@/hooks/sections/useSectionList";
import { getPeopleNotInSession, removePeopleFromSchedule } from "@/features/scheduling/editing/removePeople";
import { attendeeIds } from "@/types/sessions/sessionUtils";
import { validateSectionSchedule } from "@/features/scheduling/validation/validateSectionSchedule";
import { useSuspenseQueries } from "@tanstack/react-query";
import moment from "moment";
import Link from "next/link";

interface SectionPageProps {
  sessionId: string;
  sectionId: string;
  children: React.ReactNode;
}

export default function SectionPage(props: SectionPageProps) {
  const { sessionId, sectionId, children } = props;

  const [sessionQuery, sectionQuery] = useSuspenseQueries({
    queries: [sessionQueryOptions(sessionId), sectionQueryOptions(sessionId, sectionId)]
  })
  const session = sessionQuery.data;
  const section = sectionQuery.data as SchedulingSection;

  return (
    <PageContainer>
      <Title order={1} className="text-2xl font-bold">
        {session.name}
      </Title>
      <Text className="text-sm text-primary-5 mb-4 italic">
        {`Last published: ${
          section.publishedAt
            ? moment(section.publishedAt).format("MM/DD/YYYY hh:mm:ss A")
            : "N/A"
        }`}
      </Text>
      {children}
    </PageContainer>
  );
}

interface SectionPageContentWrapperProps {
  sessionId: string;
  sectionId: string;
}

export function SectionPageContentWrapper(
  props: SectionPageContentWrapperProps,
) {
  const { sessionId, sectionId } = props;

  const sessionQuery = useSession(sessionId);
  const sectionQuery = useSection(sessionId, sectionId);
  // Only ADMINs can edit schedules (enforced by firestore.rules); everyone else gets a view-only page
  const { role } = useAuth();
  const canEdit = role === "ADMIN";
  const isPublished =
    !!sectionQuery.data &&
    !isCommonSection(sectionQuery.data) &&
    !!sectionQuery.data.publishedAt;
  // Non-admins only see the published copy, which is missing for sections published before published copies existed
  const publishedScheduleQuery = useSectionSchedule(
    sessionId,
    sectionId,
    !canEdit && isPublished,
    "published",
  );

  // Only show loading/error when there's no data yet. A failed background refetch keeps the cached data,
  // and unmounting SectionPageContent then would throw away the user's unsaved edits.
  if (!sessionQuery.data || !sectionQuery.data) {
    if (sessionQuery.isError || sectionQuery.isError) {
      return <p>Error loading session data</p>;
    }
    return <LoadingPage />;
  }

  if (isCommonSection(sectionQuery.data)) return <p>Common Section provided</p>;

  // Security rules hide unpublished schedules from non-admins, so explain that instead of showing a load error
  if (!canEdit && !sectionQuery.data.publishedAt) {
    return (
      <Alert color="blue" title="Schedule not published yet">
        This schedule will appear here once an admin publishes it.
      </Alert>
    );
  }

  if (!canEdit) {
    // Load errors are left to the grid and export button, which share this query
    if (publishedScheduleQuery.isPending) return <LoadingPage />;
    if (publishedScheduleQuery.data === null) {
      return (
        <Alert color="blue" title="Schedule not available">
          This schedule needs to be published again before it can be shown here.
          Ask an admin to publish it again.
        </Alert>
      );
    }
  }

  return (
    <SectionPageContent
      session={sessionQuery.data}
      section={sectionQuery.data}
      canEdit={canEdit}
    />
  );
}

interface SectionPageContentProps {
  session: Session;
  section: SchedulingSection;
  canEdit: boolean;
}

function SectionPageContent(props: SectionPageContentProps) {
  const { session, section, canEdit } = props;

  const generateSectionScheduleMutation = useGenerateSectionSchedule();
  const saveSectionScheduleMutation = useSaveSectionSchedule();

  const publishMutation = usePublishSectionSchedule();
  const notifications = useNotifications();

  const [draft, setDraft] = useState<{
    schedule: SectionSchedule;
    base: SectionSchedule;
    generated: boolean;
  } | null>(null);
  const [overrideSchedule, setOverrideSchedule] =
    useState<SectionSchedule | null>(null);
  const hasUnsavedChanges = draft !== null;
  // The draft is only used for editing and validation; non-admins can't read it and see the published copy in the grid instead
  const scheduleQuery = useSectionSchedule(session.id, section.id, canEdit);
  const attendeesQuery = useAttendeeList(session.id);
  const sessionQuery = useSession(session.id);
  // Bunks, days off and the first bundle are only used to validate edits, which only ADMINs make
  const bunksQuery = useBunkList(session.id, {}, canEdit);
  const daysOffQuery = useDaysOffSchedule(session.id, canEdit);
  const firstBundleQuery = useSectionList(
    session.id,
    {
      where: [{ fieldPath: "type", operation: "==", value: "BUNDLE" }],
      orderBy: [{ fieldPath: "startDate", direction: "asc" }],
      limit: 1,
    },
    canEdit && section.type === "BUNDLE",
  );
  const schedule = draft?.schedule ?? scheduleQuery.data;
  const attendees = attendeesQuery.data;
  const bunks = bunksQuery.data;
  const daysOff = daysOffQuery.data;
  const firstBundle = firstBundleQuery.data;
  const validation = useMemo(() => {
    if (
      !schedule ||
      !attendees ||
      !bunks ||
      !daysOff ||
      (section.type === "BUNDLE" && !firstBundle)
    )
      return null;
    return validateSectionSchedule({
      schedule,
      attendees,
      bunks,
      section,
      daysOffSchedule: daysOff,
      isFirstBundleOfSession: firstBundle?.[0]?.id === section.id,
    });
  }, [schedule, attendees, bunks, daysOff, firstBundle, section]);
  // Only once attendees are loaded, and never anyone the session itself still lists, so people aren't mistaken for
  // removed ones when the attendee list is missing or incomplete (e.g. offline)
  const peopleNotInSession = useMemo(
    () =>
      canEdit && schedule && attendees && attendeesQuery.isSuccess
        ? getPeopleNotInSession(schedule, [
            ...attendees.map((attendee) => attendee.attendeeId),
            ...attendeeIds(session),
          ])
        : [],
    [canEdit, schedule, attendees, attendeesQuery.isSuccess, session],
  );
  const validationPending =
    !validation &&
    (attendeesQuery.isPending ||
      bunksQuery.isPending ||
      daysOffQuery.isPending ||
      (section.type === "BUNDLE" && firstBundleQuery.isPending));
  const override = draft != null && overrideSchedule === draft.schedule;
  const isSavingOrGenerating =
    saveSectionScheduleMutation.isPending ||
    generateSectionScheduleMutation.isPending;
  const latestSaveState = useRef({
    draft,
    validation,
    validationPending,
    override,
    schedule,
    isSavingOrGenerating,
  });
  useLayoutEffect(() => {
    latestSaveState.current = {
      draft,
      validation,
      validationPending,
      override,
      schedule,
      isSavingOrGenerating,
    };
  }, [
    draft,
    validation,
    validationPending,
    override,
    schedule,
    isSavingOrGenerating,
  ]);

  const handleScheduleChange = (
    next: SectionSchedule,
    previous: SectionSchedule,
  ) => {
    if (isSavingOrGenerating) return;
    setDraft((current) => ({
      schedule: next,
      base: current?.base ?? previous,
      generated: current?.generated ?? false,
    }));
  };

  const handleRemovePeople = async () => {
    if (!schedule || !attendees) return;
    // The schedule can be newer than the loaded session, and list someone who was only just added to it
    let latestSession: Session | undefined;
    try {
      latestSession = (await sessionQuery.refetch({ throwOnError: true })).data;
    } catch {
      // Handled below
    }
    if (!latestSession) {
      notifications.error(
        "Could not check who is in the session, so nobody was removed. Please try again.",
      );
      return;
    }
    const latest = latestSaveState.current;
    if (latest.schedule !== schedule || latest.isSavingOrGenerating) {
      notifications.error(
        "The schedule changed in the meantime, so nobody was removed. Review it, then try again.",
      );
      return;
    }
    const peopleToRemove = getPeopleNotInSession(schedule, [
      ...attendees.map((attendee) => attendee.attendeeId),
      ...attendeeIds(latestSession),
    ]);
    if (peopleToRemove.length === 0) return;
    handleScheduleChange(
      removePeopleFromSchedule(schedule, peopleToRemove),
      schedule,
    );
  };

  useUnsavedChangesWarning(hasUnsavedChanges);

  const saveSchedule = (
    currentDraft: NonNullable<typeof draft>,
    baseline = currentDraft.base,
  ) => {
    const current = latestSaveState.current;
    if (current.draft !== currentDraft) {
      notifications.error(
        "The draft has changed. Review it before saving again.",
      );
      return;
    }
    if (
      current.validationPending ||
      ((!current.validation || !current.validation.isValid) &&
        !current.override)
    ) {
      notifications.error(
        "The schedule requirements have changed or could not be checked. Review them and select the override if needed before saving.",
      );
      return;
    }
    saveSectionScheduleMutation.mutate(
      {
        sectionSchedule: currentDraft.schedule,
        ...(currentDraft.generated
          ? { overwriteBaseline: baseline }
          : { baseSchedule: baseline }),
      },
      {
        onSuccess: () => {
          setDraft(null);
          setOverrideSchedule(null);
          // STAFF keep seeing the published copy, so remind ADMINs that saved changes aren't live yet
          notifications.success(
            section.publishedAt
              ? "Schedule saved. Publish again to show these changes to staff."
              : "Schedule saved.",
          );
        },
        onError: (error) => {
          if (error instanceof ScheduleChangedError) {
            openConfirmationModal({
              title: "The saved schedule has changed",
              message:
                "Someone changed the saved schedule after this draft was generated. Saving will overwrite their changes. Continue?",
              onConfirm: () =>
                saveSchedule(currentDraft, error.currentSchedule),
            });
          } else {
            if (error instanceof ScheduleConflictError) {
              void scheduleQuery.refetch({ throwOnError: true }).catch(() => {
                notifications.error(
                  "Could not refresh the saved schedule. Try again before discarding your changes.",
                );
              });
            }
            notifications.error(
              error instanceof ScheduleConflictError
                ? "Someone else changed the same assignments. Discard your changes to load the latest schedule, then redo them."
                : "Failed to save the schedule. Your changes are still here; please try again.",
            );
          }
        },
      },
    );
  };

  const generateSchedule = () =>
    generateSectionScheduleMutation.mutate(
      { sessionId: session.id, sectionId: section.id },
      {
        onSuccess: ({ schedule, baseline }) => {
          saveSectionScheduleMutation.reset();
          setDraft({ schedule, base: baseline, generated: true });
        },
        onError: (error) =>
          notifications.error(
            error instanceof ScheduleGenerationError
              ? error.message
              : "Failed to generate the schedule. Please try again.",
          ),
      },
    );

  return (
    <>
      <div className="flex items-center gap-2">
        {canEdit && (
          <>
            {saveSectionScheduleMutation.isPending ? (
              <Text className="text-sm italic">Saving...</Text>
            ) : (
              hasUnsavedChanges && (
                <Text className="text-sm italic text-warning">
                  Unsaved changes
                </Text>
              )
            )}
            <Button
              color="green"
              onClick={() =>
                openConfirmationModal({
                  title: "Generate a new schedule?",
                  message:
                    "This will replace any unsaved edits with a new draft for review.",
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
              onClick={() => draft && saveSchedule(draft)}
              loading={saveSectionScheduleMutation.isPending}
              disabled={
                !hasUnsavedChanges ||
                validationPending ||
                ((!validation || !validation.isValid) && !override) ||
                generateSectionScheduleMutation.isPending
              }
            >
              SAVE
            </Button>
            <Button
              color="neutral"
              variant="outline"
              onClick={() => {
                saveSectionScheduleMutation.reset();
                setOverrideSchedule(null);
                setDraft(null);
              }}
              disabled={
                !hasUnsavedChanges ||
                saveSectionScheduleMutation.isPending ||
                generateSectionScheduleMutation.isPending
              }
            >
              DISCARD
            </Button>
            <Button
              color="green"
              // Don't stamp publishedAt on a schedule that's about to be replaced, isn't fully saved yet, or couldn't be loaded
              disabled={
                !scheduleQuery.data ||
                // A refetch after a block/activity edit may not have landed yet, so the loaded schedule could be stale
                scheduleQuery.isFetching ||
                hasUnsavedChanges ||
                generateSectionScheduleMutation.isPending ||
                saveSectionScheduleMutation.isPending
              }
              loading={publishMutation.isPending}
              onClick={() => {
                if (!scheduleQuery.data) return;
                publishMutation.mutate(
                  {
                    sessionId: session.id,
                    sectionId: section.id,
                    // Only publish the schedule shown here, not one saved elsewhere since it was loaded
                    expectedSchedule: scheduleQuery.data,
                  },
                  {
                    onSuccess: () =>
                      notifications.success("Schedule published."),
                    onError: (error) => {
                      if (error instanceof ScheduleChangedSincePublishError) {
                        // There are no unsaved changes while publishing, so reloading the saved schedule loses nothing
                        void scheduleQuery.refetch();
                        notifications.error(
                          "The saved schedule changed since it was loaded, so it wasn't published. Review the latest schedule, then publish again.",
                        );
                      } else {
                        notifications.error(
                          "Failed to publish the schedule. Please try again.",
                        );
                      }
                    },
                  },
                );
              }}
            >
              PUBLISH
            </Button>
            <Button
              component={Link}
              href={`/sessions/${session.id}/${section.id}/preferences`}
              color="green"
              variant="outline"
              {...{ [UNSAVED_CHANGES_GUARD_ATTRIBUTE]: true }}
            >
              PREFERENCES
            </Button>
          </>
        )}
        {/* Export only reads a saved schedule, so everyone who can view it can export it: ADMINs the draft, others the published copy */}
        <DownloadDaySchedulePDFButton
          sectionId={section.id}
          sessionId={session.id}
          date={section.startDate}
          disabled={hasUnsavedChanges}
          scheduleVersion={canEdit ? "draft" : "published"}
        />
      </div>
      <ActivityGrid
        sessionId={session.id}
        sectionId={section.id}
        draftSchedule={draft?.schedule}
        onScheduleChange={handleScheduleChange}
        editingDisabled={
          saveSectionScheduleMutation.isPending ||
          generateSectionScheduleMutation.isPending
        }
        readOnly={!canEdit}
      />
      {schedule && peopleNotInSession.length > 0 && (
        <Alert color="yellow" title="People no longer in this session">
          <div className="flex flex-col items-start gap-sm">
            <Text>
              {`This schedule still lists people who aren't in the session: ${peopleNotInSession.map((id) => `#${id}`).join(", ")}. Removing them takes them out of its activities and periods off, and isn't saved until you press SAVE.`}
            </Text>
            <Button
              color="green"
              // A refetch may be about to add someone who just joined the session
              disabled={
                attendeesQuery.fetchStatus !== "idle" ||
                sessionQuery.fetchStatus !== "idle" ||
                isSavingOrGenerating
              }
              onClick={handleRemovePeople}
            >
              REMOVE FROM SCHEDULE
            </Button>
          </div>
        </Alert>
      )}
      {/* Requirements are only actionable for whoever edits the schedule */}
      {canEdit &&
        (validation ? (
          <Alert
            color={validation.isValid ? "yellow" : "red"}
            title="Schedule requirements"
          >
            {validation.issues.length === 0 ? (
              <Text>All requirements are met.</Text>
            ) : (
              <ul className="list-disc pl-5">
                {validation.issues.map((issue, index) => (
                  <li key={index}>
                    <strong>
                      {issue.severity === "error" ? "Error" : "Warning"}:
                    </strong>{" "}
                    {issue.message}
                  </li>
                ))}
              </ul>
            )}
          </Alert>
        ) : (
          <Alert color="yellow" title="Schedule requirements">
            {validationPending
              ? "Checking requirements…"
              : "Requirements could not be checked. Try again before saving."}
          </Alert>
        ))}
      {canEdit &&
        draft &&
        !validationPending &&
        (!validation || !validation.isValid) && (
          <Checkbox
            label={
              !validation
                ? "Save without checking requirements"
                : "Override requirements and allow saving"
            }
            checked={override}
            onChange={(event) =>
              setOverrideSchedule(
                event.currentTarget.checked ? draft.schedule : null,
              )
            }
          />
        )}
    </>
  );
}
