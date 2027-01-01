"use client";

import LoadingPage from "@/app/loading";
import openConfirmationModal from "@/components/modals/ConfirmationModal";
import useNotifications from "@/features/notifications/useNotifications";
import useGenerateDaysOffSchedule, {
  getDaysOffWarnings,
  getSectionAvailability,
  getSessionDays,
  getSessionWeeks,
} from "@/features/scheduling/generation/generateDaysOffSchedule";
import useCounselorList from "@/hooks/daysOffSchedules/useCounselorList";
import useDaysOffSchedule from "@/hooks/daysOffSchedules/useDaysOffSchedule";
import useDaysOffSections from "@/hooks/daysOffSchedules/useDaysOffSections";
import useSaveDaysOffSchedule, {
  DaysOffScheduleChangedError,
  hasSameDaysOff,
} from "@/hooks/daysOffSchedules/useSaveDaysOffSchedule";
import useSession from "@/hooks/sessions/useSession";
import useUnsavedChangesWarning from "@/hooks/useUnsavedChangesWarning";
import { getFullName } from "@/types/people/personUtils";
import { isStaffAttendee } from "@/types/sessions/sessionTypeGuards";
import {
  Bunk,
  CounselorAttendee,
  DaysOffSchedule,
  Session,
} from "@/types/sessions/sessionTypes";
import { toRecord } from "@/utils/data/toRecord";
import { Alert, Button, Text } from "@mantine/core";
import { Moment } from "moment";
import { useMemo, useState } from "react";
import { getDaysOffWarningMessage } from "@/features/sessions/daysOff/daysOffWarningMessages";
import DaysOffTable from "@/features/sessions/daysOff/components/DaysOffTable";
import SectionAvailabilityTable from "@/features/sessions/daysOff/components/SectionAvailabilityTable";
import { bunkListQueryOptions } from "@/hooks/bunks/useBunkList";
import { useSuspenseInfiniteQuery } from "@tanstack/react-query";
import { UUIDV4 } from "@/types/utils/idTypes";

interface DaysOffPageProps {
  sessionId: string;
}

export default function DaysOffPage(props: DaysOffPageProps) {
  const { sessionId } = props;

  const sessionQuery = useSession(sessionId);
  const counselorsQuery = useCounselorList(sessionId);
  const daysOffQuery = useDaysOffSchedule(sessionId);

  // Only show loading/error when there's no data yet, so a failed background refetch doesn't throw away unsaved edits
  if (!sessionQuery.data || !counselorsQuery.data || !daysOffQuery.data) {
    const queries = [sessionQuery, counselorsQuery, daysOffQuery];
    if (queries.some((query) => query.isError)) {
      return (
        <Alert color="red" title="Could not load days off" className="w-full">
          <Button
            variant="outline"
            color="red"
            onClick={() =>
              queries
                .filter((query) => query.isError)
                .forEach((query) => void query.refetch())
            }
          >
            Try again
          </Button>
        </Alert>
      );
    }
    return <LoadingPage />;
  }

  if (counselorsQuery.data.length === 0) {
    return (
      <Alert color="blue" title="No staff or admins yet" className="w-full">
        Add staff or admins in the Attendees tab before assigning days off.
      </Alert>
    );
  }

  return (
    <DaysOffEditor
      session={sessionQuery.data}
      counselors={counselorsQuery.data}
      savedSchedule={daysOffQuery.data}
    />
  );
}

/** Admins first, then staff by bunk, each by name. */
function compareCounselors(a: CounselorAttendee, b: CounselorAttendee, bunksById: Record<UUIDV4, Bunk>): number {
  const bunkOf = (counselor: CounselorAttendee) =>
    isStaffAttendee(counselor) ? bunksById[counselor.bunkId].bunkNum : -1;
  return (
    bunkOf(a) - bunkOf(b) ||
    getFullName(a.snapshot.name).localeCompare(getFullName(b.snapshot.name))
  );
}

/** Leaves out days off outside the session, whose dates may have changed since they were assigned. */
function keepSessionDays(
  daysOffByCounselorId: DaysOffSchedule["daysOffByCounselorId"],
  sessionDays: Moment[],
): DaysOffSchedule["daysOffByCounselorId"] {
  return Object.fromEntries(
    Object.entries(daysOffByCounselorId).map(([counselorId, daysOff]) => [
      counselorId,
      daysOff.filter((dayOff) =>
        sessionDays.some((day) => day.isSame(dayOff, "day")),
      ),
    ]),
  );
}

interface DaysOffDraft {
  schedule: DaysOffSchedule;
  /** The saved schedule the draft was started from. */
  base: DaysOffSchedule;
  isGenerated: boolean;
}

interface DaysOffEditorProps {
  session: Session;
  counselors: CounselorAttendee[];
  savedSchedule: DaysOffSchedule;
}

function DaysOffEditor(props: DaysOffEditorProps) {
  const { session, counselors, savedSchedule } = props;

  const sectionsQuery = useDaysOffSections(session.id);
  const generateMutation = useGenerateDaysOffSchedule();
  const saveMutation = useSaveDaysOffSchedule();
  const notifications = useNotifications();

  // @ts-expect-error - sessionId will never be undefined
  const bunksQuery = useSuspenseInfiniteQuery(bunkListQueryOptions(session.id));
  const bunks = bunksQuery.data;
  const bunksById = useMemo(() => toRecord(bunks, bunk => bunk.bunkId), [bunks]);

  const [draft, setDraft] = useState<DaysOffDraft | null>(null);
  useUnsavedChangesWarning(draft !== null);

  const sortedCounselors = useMemo(
    () => [...counselors].sort((a, b) => compareCounselors(a, b, bunksById)),
    [counselors, bunksById],
  );
  const counselorsById = useMemo(
    () => toRecord(counselors, (counselor) => counselor.attendeeId),
    [counselors],
  );
  const sessionDays = useMemo(() => getSessionDays(session), [session]);
  const weeks = useMemo(() => getSessionWeeks(sessionDays), [sessionDays]);

  const draftSchedule = draft?.schedule;
  // What still applies: the session's dates or attendees may have changed since the days off were saved or edited
  const [currentSchedule, schedule] = useMemo(() => {
    const getCurrentSchedule = ({
      daysOffByCounselorId,
    }: DaysOffSchedule): DaysOffSchedule => ({
      sessionId: session.id,
      daysOffInSession: sessionDays,
      daysOffByCounselorId: keepSessionDays(
        Object.fromEntries(
          counselors.map(({ attendeeId }) => [
            attendeeId,
            daysOffByCounselorId[attendeeId] ?? [],
          ]),
        ),
        sessionDays,
      ),
    });
    return [
      getCurrentSchedule(savedSchedule),
      getCurrentSchedule(draftSchedule ?? savedSchedule),
    ];
  }, [session.id, sessionDays, counselors, savedSchedule, draftSchedule]);
  const hasOutdatedDaysOff = !hasSameDaysOff(savedSchedule, currentSchedule);
  const hasSavedDaysOff = Object.values(
    savedSchedule.daysOffByCounselorId,
  ).some((days) => days.length > 0);

  const sections = sectionsQuery.data;
  const warnings = useMemo(
    () =>
      getDaysOffWarnings(schedule, {
        session,
        counselors: sortedCounselors,
        sections: sections ?? [],
      }),
    [schedule, session, sortedCounselors, sections],
  );
  const sectionAvailability = useMemo(
    () =>
      getSectionAvailability(schedule, {
        counselors: sortedCounselors,
        sections: sections ?? [],
      }),
    [schedule, sortedCounselors, sections],
  );
  const getName = (counselorId: number) => {
    const counselor = counselorsById[counselorId];
    return counselor
      ? getFullName(counselor.snapshot.name)
      : `#${counselorId}`;
  };
  const getBunkNum = (bunkId: UUIDV4) => bunksById[bunkId].bunkNum;

  const isBusy = generateMutation.isPending || saveMutation.isPending;

  const handleToggle = (counselorId: number, day: Moment) => {
    if (isBusy) return;
    setDraft((current) => {
      const { schedule, base, isGenerated } = current ?? {
        // Including days off that aren't shown, in case they do apply once the latest session is loaded
        schedule: savedSchedule,
        base: savedSchedule,
        isGenerated: false,
      };
      const daysOff = schedule.daysOffByCounselorId[counselorId] ?? [];
      const remaining = daysOff.filter((dayOff) => !dayOff.isSame(day, "day"));
      const updated =
        remaining.length < daysOff.length
          ? remaining
          : [...daysOff, day.clone()].sort((a, b) => a.diff(b));
      return {
        schedule: {
          ...schedule,
          daysOffByCounselorId: {
            ...schedule.daysOffByCounselorId,
            [counselorId]: updated,
          },
        },
        base,
        isGenerated,
      };
    });
  };

  const generate = () =>
    generateMutation.mutate(
      { sessionId: session.id },
      {
        onSuccess: ({ schedule }) =>
          // Keeps the base of an existing draft, so saving still notices what others saved since then
          setDraft((current) => ({
            schedule,
            base: current?.base ?? savedSchedule,
            isGenerated: true,
          })),
        onError: () =>
          notifications.error("Failed to generate days off. Please try again."),
      },
    );

  const handleGenerate = () => {
    if (!draft) return generate();
    openConfirmationModal({
      title: "Generate new days off?",
      message: "This will replace your unsaved changes with a new draft.",
      onConfirm: generate,
    });
  };

  const save = (schedule: DaysOffSchedule, baseSchedule: DaysOffSchedule) =>
    saveMutation.mutate(
      { daysOffSchedule: schedule, baseSchedule },
      {
        onSuccess: () => {
          setDraft(null);
          notifications.success(
            "Days off saved. Section schedules that were already generated don't change, so review them for conflicts.",
          );
        },
        onError: (error) => {
          if (error instanceof DaysOffScheduleChangedError) {
            openConfirmationModal({
              title: "The saved days off have changed",
              message:
                "Someone changed the saved days off after you started. Saving will overwrite their changes. Continue?",
              onConfirm: () => save(schedule, error.currentSchedule),
            });
          } else {
            notifications.error(
              "Failed to save days off. Your changes are still here; please try again.",
            );
          }
        },
      },
    );

  const handleSave = () => {
    if (!draft) return;
    if (!draft.isGenerated || !hasSavedDaysOff) {
      return save(schedule, draft.base);
    }
    openConfirmationModal({
      title: "Replace the saved days off?",
      message:
        "This session already has saved days off. Saving will replace all of them with this draft.",
      onConfirm: () => save(schedule, draft.base),
    });
  };

  return (
    <div className="flex flex-col gap-md w-full min-w-0">
      <div className="flex flex-row flex-wrap items-center gap-sm">
        <Button
          color="green"
          onClick={handleGenerate}
          loading={generateMutation.isPending}
          disabled={saveMutation.isPending || sessionDays.length === 0}
        >
          GENERATE
        </Button>
        <Button
          color="green"
          onClick={handleSave}
          loading={saveMutation.isPending}
          disabled={!draft || generateMutation.isPending}
        >
          SAVE
        </Button>
        <Button
          color="neutral"
          variant="outline"
          onClick={() => setDraft(null)}
          disabled={!draft || isBusy}
        >
          DISCARD
        </Button>
        {draft && (
          <Text className="text-sm italic text-warning">
            {draft.isGenerated
              ? "Preview: these days off aren't saved yet"
              : "Unsaved changes"}
          </Text>
        )}
      </div>
      {!draft && !hasSavedDaysOff && (
        <Alert color="blue" title="No days off assigned yet">
          Generate days off for everyone, or check the days in the table.
        </Alert>
      )}
      {!draft && hasOutdatedDaysOff && (
        <Alert color="yellow" title="Some saved days off no longer apply">
          <Text>
            They are outside the session&apos;s dates or belong to people who
            are no longer in the session, so they aren&apos;t shown below.
          </Text>
          <Button
            variant="outline"
            color="neutral"
            onClick={() =>
              setDraft({
                schedule: savedSchedule,
                base: savedSchedule,
                isGenerated: false,
              })
            }
          >
            Remove them
          </Button>
        </Alert>
      )}
      {sectionsQuery.isError && !sections ? (
        <Alert color="yellow" title="Sections could not be checked">
          The number of counselors and admins available for each section
          can&apos;t be shown, and conflicts with sections or program areas may
          be missing from the warnings.
        </Alert>
      ) : (
        sectionAvailability.length > 0 && (
          <SectionAvailabilityTable sectionAvailability={sectionAvailability} />
        )
      )}
      <DaysOffTable
        schedule={schedule}
        counselors={sortedCounselors}
        weeks={weeks}
        disabled={isBusy}
        onToggle={handleToggle}
      />
      {(draft || hasSavedDaysOff) && warnings.length > 0 && (
        <Alert color="yellow" title="Check these days off">
          <ul className="list-disc pl-5">
            {warnings.map((warning, index) => (
              <li key={index}>{getDaysOffWarningMessage(warning, getName, getBunkNum)}</li>
            ))}
          </ul>
        </Alert>
      )}
    </div>
  );
}
