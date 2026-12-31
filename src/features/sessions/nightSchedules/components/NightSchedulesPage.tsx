"use client";

import LoadingPage from "@/app/loading";
import openConfirmationModal from "@/components/modals/ConfirmationModal";
import NightScheduleTable from "@/components/NightScheduleTable";
import { useAuth } from "@/features/auth/useAuth";
import useNotifications from "@/features/notifications/useNotifications";
import {
  getPeopleInNightSchedule,
  NightDuty,
  removePeopleFromNightSchedule,
  setNightDuty,
} from "@/features/scheduling/editing/nightDuties";
import {
  getSessionNights,
  useGenerateNightSchedules,
} from "@/features/scheduling/generation/generateNightSchedules";
import { validateNightSchedule } from "@/features/scheduling/validation/validateNightSchedule";
import openEditNightDutyModal from "@/features/sessions/nightSchedules/components/EditNightDutyModal";
import useAttendeeList from "@/hooks/attendees/useAttendeeList";
import useBunkList from "@/hooks/bunks/useBunkList";
import useDaysOffSchedule from "@/hooks/daysOffSchedules/useDaysOffSchedule";
import useNightScheduleList from "@/hooks/nightSchedules/useNightScheduleList";
import useSaveNightSchedules, {
  NightScheduleChange,
  NightSchedulesChangedError,
  SessionDatesChangedError,
} from "@/hooks/nightSchedules/useSaveNightSchedules";
import useSession from "@/hooks/sessions/useSession";
import useUnsavedChangesWarning from "@/hooks/useUnsavedChangesWarning";
import {
  Attendee,
  Bunk,
  DaysOffSchedule,
  NightSchedule,
  Session,
} from "@/types/sessions/sessionTypes";
import { attendeeIds, isEmptyBunk } from "@/types/sessions/sessionUtils";
import { UUIDV4 } from "@/types/utils/idTypes";
import { toRecord } from "@/utils/data/toRecord";
import { uniqueArray } from "@/utils/data/unique";
import { formatCalendarDay, parseCalendarDay } from "@/utils/timeUtils";
import { Alert, Button, Checkbox, Text } from "@mantine/core";
import { Moment } from "moment";
import { useMemo, useState } from "react";

const formatNights = (dates: Moment[]) =>
  dates.map((date) => date.format("ddd, MMM D")).join("; ");

interface NightSchedulesPageProps {
  sessionId: string;
}

export default function NightSchedulesPage(props: NightSchedulesPageProps) {
  const { sessionId } = props;

  const sessionQuery = useSession(sessionId);
  const attendeesQuery = useAttendeeList(sessionId);
  const bunksQuery = useBunkList(sessionId);
  const daysOffQuery = useDaysOffSchedule(sessionId);
  const nightSchedulesQuery = useNightScheduleList(sessionId);

  // Only show loading/error when there's no data yet, so a failed background refetch doesn't throw away unsaved edits
  if (
    !sessionQuery.data ||
    !attendeesQuery.data ||
    !bunksQuery.data ||
    !daysOffQuery.data ||
    !nightSchedulesQuery.data
  ) {
    const queries = [
      sessionQuery,
      attendeesQuery,
      bunksQuery,
      daysOffQuery,
      nightSchedulesQuery,
    ];
    if (queries.some((query) => query.isError)) {
      return (
        <Alert
          color="red"
          title="Could not load night schedules"
          className="w-full"
        >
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

  return (
    <NightSchedulesEditor
      session={sessionQuery.data}
      attendees={attendeesQuery.data}
      bunks={bunksQuery.data}
      daysOffSchedule={daysOffQuery.data}
      savedSchedules={nightSchedulesQuery.data}
    />
  );
}

/** Unsaved changes by date. Each keeps the saved schedule it was started from as its base. */
type NightSchedulesDraft = Record<
  string,
  NightScheduleChange & { isGenerated: boolean }
>;

interface NightSchedulesEditorProps {
  session: Session;
  attendees: Attendee[];
  bunks: Bunk[];
  daysOffSchedule: DaysOffSchedule;
  savedSchedules: NightSchedule[];
}

function NightSchedulesEditor(props: NightSchedulesEditorProps) {
  const { session, attendees, bunks, daysOffSchedule, savedSchedules } = props;

  // Only ADMINs can edit night schedules (enforced by firestore.rules); STAFF see what's saved
  const { role } = useAuth();
  const canEdit = role === "ADMIN";

  const sessionQuery = useSession(session.id);
  const attendeesQuery = useAttendeeList(session.id);
  const generateMutation = useGenerateNightSchedules();
  const saveMutation = useSaveNightSchedules();
  const notifications = useNotifications();

  const [draft, setDraft] = useState<NightSchedulesDraft>({});
  const [overriddenDraft, setOverriddenDraft] =
    useState<NightSchedulesDraft | null>(null);
  const savedByDate: Record<string, NightSchedule | undefined> = useMemo(
    () => toRecord(savedSchedules, ({ date }) => formatCalendarDay(date)),
    [savedSchedules],
  );
  const nights = useMemo(
    () =>
      getSessionNights(session).map((date) => {
        const dateKey = formatCalendarDay(date);
        // Only nights outside the session can be removed, so a removal no longer counts once the night is back in it
        const unsavedSchedule = draft[dateKey]?.schedule;
        return {
          date,
          schedule: unsavedSchedule ?? savedByDate[dateKey],
          isUnsaved: !!unsavedSchedule,
        };
      }),
    [session, draft, savedByDate],
  );
  const schedules = useMemo(
    () => nights.flatMap(({ schedule }) => schedule ?? []),
    [nights],
  );

  const isSessionNight = (date: Moment) =>
    nights.some((night) => night.date.isSame(date, "day"));
  // The session's dates may have changed since its nights were saved or edited
  const changes = Object.values(draft).filter(
    ({ date, schedule }) => isSessionNight(date) === (schedule !== null),
  );
  const nightsOutsideSession = uniqueArray(
    [
      ...savedSchedules.map(({ date }) => date),
      ...Object.values(draft).map(({ date }) => date),
    ]
      .filter(
        (date) =>
          !isSessionNight(date) &&
          draft[formatCalendarDay(date)]?.schedule !== null,
      )
      .map(formatCalendarDay),
  )
    .sort()
    .map(parseCalendarDay);
  const hasUnsavedChanges = Object.values(draft).some(
    ({ date, schedule }) => schedule || !isSessionNight(date),
  );
  useUnsavedChangesWarning(hasUnsavedChanges);

  const validations = useMemo(
    () =>
      canEdit
        ? schedules.map((nightSchedule) => ({
            date: nightSchedule.date,
            ...validateNightSchedule({
              nightSchedule,
              attendees,
              bunks,
              daysOffSchedule,
            }),
          }))
        : [],
    [canEdit, schedules, attendees, bunks, daysOffSchedule],
  );
  const issues = validations.flatMap((validation) => validation.issues);
  // Saved nights that already break rules don't keep other nights from being saved
  const hasInvalidChanges = validations.some(
    ({ date, isValid }) => !isValid && draft[formatCalendarDay(date)],
  );
  const isOverridden = overriddenDraft === draft;

  // Never anyone the session itself still lists, in case the attendee list is older than the schedules
  const peopleNotInSession = useMemo(() => {
    const knownIds = new Set([
      ...attendees.map(({ attendeeId }) => attendeeId),
      ...attendeeIds(session),
    ]);
    return uniqueArray(schedules.flatMap(getPeopleInNightSchedule)).filter(
      (id) => !knownIds.has(id),
    );
  }, [schedules, attendees, session]);

  const [isRemovingPeople, setIsRemovingPeople] = useState(false);
  const isBusy =
    generateMutation.isPending || saveMutation.isPending || isRemovingPeople;
  const hasActiveBunks = bunks.some((bunk) => !isEmptyBunk(bunk));

  const changeNights = (
    changedNights: { date: Moment; schedule: NightSchedule | null }[],
    isGenerated = false,
  ) =>
    setDraft((current) => ({
      ...current,
      ...Object.fromEntries(
        changedNights.map(({ date, schedule }) => {
          const dateKey = formatCalendarDay(date);
          const change = current[dateKey];
          return [
            dateKey,
            {
              date,
              schedule,
              // Keeps the base of an existing draft, so saving still notices what others saved since then
              base: change ? change.base : savedByDate[dateKey],
              isGenerated: isGenerated || !!change?.isGenerated,
            },
          ];
        }),
      ),
    }));

  const handleEditDuty = (
    nightSchedule: NightSchedule,
    bunkId: UUIDV4,
    duty: NightDuty,
  ) =>
    openEditNightDutyModal({
      nightSchedule,
      bunkId,
      duty,
      attendees,
      bunks,
      daysOffSchedule,
      onApply: (counselorIds) =>
        changeNights([
          {
            date: nightSchedule.date,
            schedule: setNightDuty(nightSchedule, bunkId, duty, counselorIds, {
              bunks,
              daysOffSchedule,
            }),
          },
        ]),
    });

  const generate = (night?: Moment) =>
    generateMutation.mutate(
      {
        sessionId: session.id,
        night,
        otherNightSchedules: night
          ? schedules.filter(({ date }) => !date.isSame(night, "day"))
          : [],
      },
      {
        onSuccess: ({ nightSchedules }) =>
          changeNights(
            nightSchedules.map((schedule) => ({
              date: schedule.date,
              schedule,
            })),
            true,
          ),
        onError: () =>
          notifications.error(
            "Failed to generate night schedules. Please try again.",
          ),
      },
    );

  const handleGenerate = (night?: Moment) => {
    const replacesUnsavedChanges = nights.some(
      ({ date, isUnsaved }) =>
        isUnsaved && (!night || date.isSame(night, "day")),
    );
    if (!replacesUnsavedChanges) return generate(night);
    openConfirmationModal({
      title: night
        ? `Generate ${formatNights([night])} again?`
        : "Generate new night schedules?",
      message: night
        ? "This will replace your unsaved changes to this night with a new draft."
        : "This will replace your unsaved changes with a new draft.",
      onConfirm: () => generate(night),
    });
  };

  const handleRemovePeople = async () => {
    // The schedules can be newer than the loaded session, and list someone who was only just added to it.
    // Nothing can be edited meanwhile, since the schedules below are the ones from before the refetch.
    setIsRemovingPeople(true);
    const { data: latestSession, isError } = await sessionQuery.refetch();
    setIsRemovingPeople(false);
    if (!latestSession || isError) {
      notifications.error(
        "Could not check who is in the session, so nobody was removed. Please try again.",
      );
      return;
    }
    const currentIds = attendeeIds(latestSession);
    const peopleToRemove = peopleNotInSession.filter(
      (id) => !currentIds.includes(id),
    );
    if (peopleToRemove.length < peopleNotInSession.length) {
      void attendeesQuery.refetch();
    }
    changeNights(
      schedules
        .filter((schedule) =>
          getPeopleInNightSchedule(schedule).some((id) =>
            peopleToRemove.includes(id),
          ),
        )
        .map((schedule) => ({
          date: schedule.date,
          schedule: removePeopleFromNightSchedule(schedule, peopleToRemove, {
            bunks,
            daysOffSchedule,
          }),
        })),
    );
  };

  const handleRemoveNightsOutsideSession = () => {
    const datesToRemove = nightsOutsideSession.map(formatCalendarDay);
    setDraft((current) => ({
      // Unsaved nights that were never saved only need to be dropped
      ...Object.fromEntries(
        Object.entries(current).filter(
          ([dateKey, { base }]) => base || !datesToRemove.includes(dateKey),
        ),
      ),
      ...Object.fromEntries(
        nightsOutsideSession.flatMap((date) => {
          const dateKey = formatCalendarDay(date);
          const base = current[dateKey]?.base ?? savedByDate[dateKey];
          return base
            ? [[dateKey, { date, schedule: null, base, isGenerated: false }]]
            : [];
        }),
      ),
    }));
  };

  const save = (changesToSave: NightScheduleChange[]) =>
    saveMutation.mutate(
      { sessionId: session.id, changes: changesToSave },
      {
        onSuccess: () => {
          const savedDates = changesToSave.map(({ date }) =>
            formatCalendarDay(date),
          );
          // Nights left out because they're outside the session stay until they're removed explicitly
          setDraft((current) =>
            Object.fromEntries(
              Object.entries(current).filter(
                ([dateKey]) => !savedDates.includes(dateKey),
              ),
            ),
          );
          notifications.success("Night schedules saved.");
        },
        onError: (error) => {
          if (error instanceof NightSchedulesChangedError) {
            openConfirmationModal({
              title: "The saved night schedules have changed",
              message: `Someone changed these nights after you started: ${formatNights(error.conflictingDates)}. Saving will overwrite their changes. Continue?`,
              onConfirm: () => save(error.currentChanges),
            });
          } else if (error instanceof SessionDatesChangedError) {
            void sessionQuery.refetch();
            notifications.error(
              "The session's dates have changed, so nothing was saved. Review the nights, then save again.",
            );
          } else {
            notifications.error(
              "Failed to save night schedules. Your changes are still here; please try again.",
            );
          }
        },
      },
    );

  const handleSave = () => {
    const replacedNights = changes
      .filter(({ isGenerated, base }) => isGenerated && base)
      .map(({ date }) => date);
    if (replacedNights.length === 0) return save(changes);
    openConfirmationModal({
      title: "Replace the saved night schedules?",
      message: `These nights already have a saved schedule, which this draft will replace: ${formatNights(replacedNights)}.`,
      onConfirm: () => save(changes),
    });
  };

  if (nights.length === 0 && savedSchedules.length === 0) {
    return (
      <Alert color="blue" title="No nights in this session" className="w-full">
        The session starts and ends on the same day.
      </Alert>
    );
  }

  if (!hasActiveBunks && savedSchedules.length === 0) {
    return (
      <Alert color="blue" title="No bunks yet" className="w-full">
        {canEdit
          ? "Add staff and campers to bunks in the Attendees tab before scheduling nights."
          : "Night schedules will appear here once an admin saves them."}
      </Alert>
    );
  }

  return (
    <div className="flex flex-col gap-md w-full min-w-0">
      {canEdit && (
        <div className="flex flex-row flex-wrap items-center gap-sm">
          <Button
            color="green"
            onClick={() => handleGenerate()}
            loading={generateMutation.isPending}
            disabled={
              isBusy || !hasActiveBunks || nights.length === 0
            }
          >
            GENERATE ALL
          </Button>
          <Button
            color="green"
            onClick={handleSave}
            loading={saveMutation.isPending}
            disabled={
              changes.length === 0 ||
              (hasInvalidChanges && !isOverridden) ||
              isBusy
            }
          >
            SAVE
          </Button>
          <Button
            color="neutral"
            variant="outline"
            onClick={() => setDraft({})}
            disabled={!hasUnsavedChanges || isBusy}
          >
            DISCARD
          </Button>
          {hasUnsavedChanges && (
            <Text className="text-sm italic text-warning">
              Unsaved changes
            </Text>
          )}
        </div>
      )}
      {/* Next to SAVE, since the requirements below the table can be a long list */}
      {hasInvalidChanges && (
        <Checkbox
          label="Override requirements and allow saving"
          checked={isOverridden}
          onChange={(event) =>
            setOverriddenDraft(event.currentTarget.checked ? draft : null)
          }
        />
      )}
      {schedules.length === 0 && nights.length > 0 && (
        <Alert color="blue" title="No nights scheduled yet">
          {canEdit
            ? "Generate all nights or one at a time, then review and save them. Save the days off first, since they decide who can work each night."
            : "Night schedules will appear here once an admin saves them."}
        </Alert>
      )}
      {canEdit && nightsOutsideSession.length > 0 && (
        <Alert color="yellow" title="Some nights no longer apply">
          <Text>
            {`These nights are outside the session's dates, so they aren't shown below: ${formatNights(nightsOutsideSession)}. Removing them isn't saved until you press SAVE.`}
          </Text>
          <Button
            variant="outline"
            color="neutral"
            disabled={isBusy}
            onClick={handleRemoveNightsOutsideSession}
          >
            Remove them
          </Button>
        </Alert>
      )}
      {canEdit && peopleNotInSession.length > 0 && (
        <Alert color="yellow" title="People no longer in this session">
          <div className="flex flex-col items-start gap-sm">
            <Text>
              {`These night schedules still list people who aren't in the session: ${peopleNotInSession.map((id) => `#${id}`).join(", ")}. Removing them isn't saved until you press SAVE.`}
            </Text>
            <Button
              color="green"
              loading={isRemovingPeople}
              disabled={
                isBusy || sessionQuery.isFetching || attendeesQuery.isFetching
              }
              onClick={handleRemovePeople}
            >
              REMOVE FROM SCHEDULE
            </Button>
          </div>
        </Alert>
      )}
      {nights.length > 0 && (
        <NightScheduleTable
          nights={nights}
          attendees={attendees}
          bunks={bunks}
          daysOffSchedule={daysOffSchedule}
          editing={
            canEdit
              ? {
                  disabled: isBusy,
                  onEditDuty: handleEditDuty,
                  // Without anyone in a bunk, the generated night would be empty
                  onGenerateNight: hasActiveBunks ? handleGenerate : undefined,
                }
              : undefined
          }
        />
      )}
      {validations.length > 0 && (
        <Alert
          color={issues.length === 0 ? "yellow" : "red"}
          title="Schedule requirements"
        >
          {issues.length === 0 ? (
            <Text>
              {validations.length < nights.length
                ? "All requirements are met on the nights scheduled so far."
                : "All requirements are met."}
            </Text>
          ) : (
            <ul className="list-disc pl-5">
              {issues.map((issue, index) => (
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
      )}
    </div>
  );
}
