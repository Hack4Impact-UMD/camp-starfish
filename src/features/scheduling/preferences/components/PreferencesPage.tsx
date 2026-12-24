"use client";

import { useCallback, useMemo, useState } from "react";
import { Alert, Anchor, Button, Tabs, Text, Title } from "@mantine/core";
import { pdf } from "@react-pdf/renderer";
import { useMutation } from "@tanstack/react-query";
import LoadingPage from "@/app/loading";
import useNotifications from "@/features/notifications/useNotifications";
import { CamperPreferencesSheet } from "@/features/scheduling/exporting/CamperPreferencesSheet";
import useActivityPreferences from "@/hooks/activityPreferences/useActivityPreferences";
import useSaveActivityPreferences, {
  PreferencesChangedError,
} from "@/hooks/activityPreferences/useSaveActivityPreferences";
import useAttendeeList from "@/hooks/attendees/useAttendeeList";
import useBunkList from "@/hooks/bunks/useBunkList";
import useSectionSchedule from "@/hooks/schedules/useSectionSchedule";
import useSection from "@/hooks/sections/useSection";
import useDownloadFilesLocally from "@/hooks/useDownloadFilesLocally";
import useUnsavedChangesWarning from "@/hooks/useUnsavedChangesWarning";
import {
  ActivityPreferences,
  SectionSchedule,
} from "@/types/scheduling/schedulingTypes";
import { isCommonSection } from "@/types/sessions/sessionTypeGuards";
import {
  Attendee,
  Bunk,
  SchedulingSection,
} from "@/types/sessions/sessionTypes";
import {
  acceptConflict,
  addEdits,
  EMPTY_DRAFT,
  getPreferenceGroups,
  PreferenceGroup,
  reviewEdits,
} from "@/features/scheduling/preferences/preferenceGroups";
import { createPreferencesCsv } from "@/features/scheduling/preferences/preferencesCsv";
import openImportPreferencesModal from "@/features/scheduling/preferences/components/ImportPreferencesModal";
import PreferencesTable from "@/features/scheduling/preferences/components/PreferencesTable";

interface PreferencesPageProps {
  sessionId: string;
  sectionId: string;
}

export default function PreferencesPage(props: PreferencesPageProps) {
  const { sessionId, sectionId } = props;

  const sectionQuery = useSection(sessionId, sectionId);
  const scheduleQuery = useSectionSchedule(sessionId, sectionId);
  const attendeesQuery = useAttendeeList(sessionId);
  const bunksQuery = useBunkList(sessionId);
  const preferencesQuery = useActivityPreferences({ sessionId, sectionId });

  if (sectionQuery.data && isCommonSection(sectionQuery.data)) {
    return <Text>Common sections don&apos;t have activity preferences.</Text>;
  }

  // Only show loading/error when there's no data yet, so a failed background refetch doesn't throw away unsaved edits
  if (
    !sectionQuery.data ||
    !scheduleQuery.data ||
    !attendeesQuery.data ||
    !bunksQuery.data ||
    !preferencesQuery.data
  ) {
    const queries = [
      sectionQuery,
      scheduleQuery,
      attendeesQuery,
      bunksQuery,
      preferencesQuery,
    ];
    if (queries.some((query) => query.isError && !query.data)) {
      return (
        <Alert color="red" title="Could not load preferences">
          <Button
            size="xs"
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
    <PreferencesPageContent
      section={sectionQuery.data}
      schedule={scheduleQuery.data}
      attendees={attendeesQuery.data}
      bunks={bunksQuery.data}
      preferences={preferencesQuery.data}
    />
  );
}

interface PreferencesPageContentProps {
  section: SchedulingSection;
  schedule: SectionSchedule;
  attendees: Attendee[];
  bunks: Bunk[];
  preferences: ActivityPreferences;
}

function getGroupLabel(group: PreferenceGroup) {
  return group.ageGroup
    ? `${group.blockLabel} (${group.ageGroup})`
    : group.blockLabel;
}

function PreferencesPageContent(props: PreferencesPageContentProps) {
  const { section, schedule, attendees, bunks, preferences } = props;
  const { sessionId, id: sectionId } = section;

  const notifications = useNotifications();
  const saveMutation = useSaveActivityPreferences();
  const downloadMutation = useDownloadFilesLocally();
  const printMutation = useMutation({
    mutationFn: async () => {
      const blob = await pdf(
        <CamperPreferencesSheet
          schedule={schedule}
          sectionName={section.name}
        />,
      ).toBlob();
      await downloadMutation.mutateAsync({
        items: [{ blob, filename: `${section.name} Preference Sheet.pdf` }],
      });
    },
  });

  // Kept separately from the saved preferences, so refetching those never overwrites what's been typed
  const [draft, setDraft] = useState(EMPTY_DRAFT);
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);

  const groups = useMemo(
    () => getPreferenceGroups(schedule, attendees, bunks),
    [schedule, attendees, bunks],
  );
  const {
    changes,
    invalidOwnersByGroupId,
    conflictingOwnersByGroupId,
    hasChanges,
  } = useMemo(
    () => reviewEdits(groups, preferences, draft),
    [groups, preferences, draft],
  );
  const invalidGroups = groups.filter(
    (group) => invalidOwnersByGroupId[group.id],
  );
  const conflictingGroups = groups.filter(
    (group) => conflictingOwnersByGroupId[group.id],
  );
  useUnsavedChangesWarning(hasChanges);

  const handleRankChange = useCallback(
    (blockId: string, ownerId: number, optionKey: string, value: string) =>
      setDraft((current) =>
        addEdits(
          current,
          { [blockId]: { [ownerId]: { [optionKey]: value } } },
          preferences.blocks,
        ),
      ),
    [preferences],
  );

  const ownerType = schedule.type === "BUNK-JAMBO" ? "BUNK" : "CAMPER";
  const selectedGroup =
    groups.find((group) => group.id === selectedGroupId) ?? groups[0];

  const handleSave = () =>
    saveMutation.mutate(
      { sessionId, sectionId, changes, base: draft.base },
      {
        onSuccess: () => {
          setDraft(EMPTY_DRAFT);
          notifications.success("Preferences saved.");
        },
        onError: (error) => {
          if (error instanceof PreferencesChangedError) {
            setDraft((current) =>
              acceptConflict(current, changes, error.current.blocks),
            );
          }
          notifications.error(
            `${error.message}. Your changes are still here.`,
            "Failed to save preferences",
          );
        },
      },
    );

  const handleDownloadCsv = () =>
    downloadMutation.mutate(
      {
        items: [
          {
            // The byte order mark makes Excel read accented names correctly
            blob: new Blob(
              ["\uFEFF" + createPreferencesCsv(groups, ownerType, preferences)],
              { type: "text/csv;charset=utf-8" },
            ),
            filename: `${section.name} Preferences.csv`,
          },
        ],
      },
      {
        onError: () => notifications.error("Failed to download the template."),
      },
    );

  return (
    <div className="flex flex-col gap-md">
      <Anchor href={`/sessions/${sessionId}/${sectionId}`} className="self-start">
        Back to schedule
      </Anchor>
      <Title order={2}>{`${section.name} Activity Preferences`}</Title>
      <Text>
        Rank each activity, where 1 is the first choice. Leave activities blank
        if they aren&apos;t ranked. Preferences are used the next time a
        schedule is generated.
      </Text>
      {schedule.type === "BUNDLE" && (
        <Text className="text-sm italic">
          Swim (WF) and OCP chat (OCP) are assigned separately, so ranks for
          them usually have no effect.
        </Text>
      )}

      {!selectedGroup ? (
        <Alert color="blue" title="Nothing to rank yet">
          Add blocks and activities to the schedule first.
        </Alert>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              color="green"
              onClick={handleSave}
              loading={saveMutation.isPending}
              disabled={!hasChanges || invalidGroups.length > 0}
            >
              Save
            </Button>
            <Button
              color="neutral"
              variant="outline"
              onClick={() => setDraft(EMPTY_DRAFT)}
              disabled={!hasChanges || saveMutation.isPending}
            >
              Discard
            </Button>
            <Button
              color="green"
              variant="outline"
              onClick={handleDownloadCsv}
            >
              Download CSV template
            </Button>
            <Button
              color="green"
              variant="outline"
              disabled={saveMutation.isPending}
              onClick={() =>
                openImportPreferencesModal({
                  groups,
                  ownerType,
                  onConfirm: (imported) => {
                    setDraft((current) =>
                      addEdits(current, imported, preferences.blocks),
                    );
                    notifications.success(
                      "Ranks added to the table. Review them, then save.",
                    );
                  },
                })
              }
            >
              Import CSV
            </Button>
            <Button
              color="green"
              variant="outline"
              loading={printMutation.isPending}
              onClick={() =>
                printMutation.mutate(undefined, {
                  onError: () =>
                    notifications.error("Failed to create the printable form."),
                })
              }
            >
              Printable form
            </Button>
            {hasChanges && (
              <Text className="text-sm italic text-warning">
                Unsaved changes
              </Text>
            )}
          </div>

          {invalidGroups.length > 0 && (
            <Alert color="red" title="Fix these ranks before saving">
              <ul className="list-disc pl-5">
                {invalidGroups.map((group) => (
                  <li key={group.id}>
                    {`${getGroupLabel(group)}: ${invalidOwnersByGroupId[group.id].map((owner) => owner.name).join("; ")}`}
                  </li>
                ))}
              </ul>
            </Alert>
          )}

          {conflictingGroups.length > 0 && (
            <Alert
              color="warning"
              title="Someone else changed ranks you edited"
            >
              Check the marked rows before saving, since your edits can replace
              their ranks.
              <ul className="list-disc pl-5">
                {conflictingGroups.map((group) => (
                  <li key={group.id}>
                    {`${getGroupLabel(group)}: ${conflictingOwnersByGroupId[group.id].map((owner) => owner.name).join("; ")}`}
                  </li>
                ))}
              </ul>
            </Alert>
          )}

          {/* Only the selected tab's table is mounted, since a session can have hundreds of campers */}
          <Tabs
            value={selectedGroup.id}
            onChange={setSelectedGroupId}
            keepMounted={false}
          >
            <Tabs.List>
              {groups.map((group) => (
                <Tabs.Tab key={group.id} value={group.id}>
                  {getGroupLabel(group)}
                </Tabs.Tab>
              ))}
            </Tabs.List>
            {groups.map((group) => (
              <Tabs.Panel key={group.id} value={group.id}>
                <fieldset disabled={saveMutation.isPending}>
                  <PreferencesTable
                    group={group}
                    ownerType={ownerType}
                    preferences={preferences}
                    edits={draft.edits}
                    conflictingOwners={conflictingOwnersByGroupId[group.id]}
                    onRankChange={handleRankChange}
                  />
                </fieldset>
              </Tabs.Panel>
            ))}
          </Tabs>
        </>
      )}
    </div>
  );
}
