"use client";

import { SectionSchedule } from "@/types/scheduling/schedulingTypes";
import { Attendee, SchedulingSection } from "@/types/sessions/sessionTypes";
import { useMemo } from "react";
import ActivityGridRow from "@/components/ActivityGridRow";
import { ActionIcon, Alert, Box, Button, Checkbox, SimpleGrid, Text } from "@mantine/core";
import { useState } from "react";
import useBunkList from "@/hooks/bunks/useBunkList";
import useDaysOffSchedule from "@/hooks/daysOffSchedules/useDaysOffSchedule";
import useSectionList from "@/hooks/sections/useSectionList";
import { validateSectionSchedule } from "@/features/scheduling/validation/validateSectionSchedule";
import useSaveSectionSchedule from "@/features/scheduling/generation/hooks/useSaveSectionSchedule";
import useSectionSchedule from "@/hooks/schedules/useSectionSchedule";
import useAttendeeList from "@/hooks/attendees/useAttendeeList";
import LoadingPage from "@/app/loading";
import { isNotFoundError } from "@/data/firestore/firestoreClientOperations";
import { getAttendeeGroups } from "@/features/scheduling/generation/schedulingUtils";
import useSection from "@/hooks/sections/useSection";
import { isSchedulingSection } from "@/types/sessions/sessionTypeGuards";
import {
  getBlockIndexFromNum,
  getBlocksInOrder,
} from "@/types/scheduling/schedulingUtils";
import { MdAdd } from "react-icons/md";
import openEditBlockModal from "@/features/scheduling/blockManagement/components/EditBlockModal";

interface ActivityGridProps {
  sessionId: string;
  sectionId: string;
  draft?: SectionSchedule | null;
  onClearDraft?: () => void;
}

export default function ActivityGrid(props: ActivityGridProps) {
  const { sessionId, sectionId, draft, onClearDraft } = props;
  const [overrideDraft, setOverrideDraft] = useState<SectionSchedule | null>(null);
  const override = draft != null && overrideDraft === draft;
  const saveMutation = useSaveSectionSchedule();
  const sectionQuery = useSection(sessionId, sectionId);
  const scheduleQuery = useSectionSchedule(
    sessionId,
    sectionId,
    sectionQuery.data && isSchedulingSection(sectionQuery.data),
  );
  const attendeesQuery = useAttendeeList(sessionId);
  const bunksQuery = useBunkList(sessionId);
  const daysOffQuery = useDaysOffSchedule(sessionId);
  const firstBundleQuery = useSectionList(sessionId, {
    where: [{ fieldPath: "type", operation: "==", value: "BUNDLE" }],
    orderBy: [{ fieldPath: "startDate", direction: "asc" }],
    limit: 1,
  });

  if (sectionQuery.data && !isSchedulingSection(sectionQuery.data)) {
    return <p>Not a scheduling section</p>;
  } else if (sectionQuery.isError) {
    return <p>Error loading section</p>;
  } else if (scheduleQuery.isError) {
    return isNotFoundError(scheduleQuery.error) ? (
      <p>No schedule has been generated for this section yet.</p>
    ) : (
      <p>Error loading schedule</p>
    );
  } else if (bunksQuery.isError || daysOffQuery.isError || firstBundleQuery.isError) {
    return <p>Error loading schedule validation data</p>;
  } else if (attendeesQuery.isError) {
    return <p>Error loading attendees</p>;
  } else if (
    sectionQuery.isPending ||
    scheduleQuery.isPending ||
    attendeesQuery.isPending || bunksQuery.isPending || daysOffQuery.isPending || firstBundleQuery.isPending
  ) {
    return <LoadingPage />;
  }
  const schedule = draft ?? scheduleQuery.data;
  const validation = validateSectionSchedule({
    schedule, attendees: attendeesQuery.data, bunks: bunksQuery.data,
    section: sectionQuery.data, daysOffSchedule: daysOffQuery.data,
    isFirstBundleOfSession: firstBundleQuery.data[0]?.id === sectionId,
  });

  return (
    <div className="flex flex-col gap-md">
      <div inert={!!draft}>
        <ActivityGridContent schedule={schedule} section={sectionQuery.data} attendees={attendeesQuery.data} />
      </div>
      <Alert color={validation.isValid ? "yellow" : "red"} title="Schedule requirements">
        {validation.issues.length === 0 ? <Text>All requirements are met.</Text> : (
          <ul className="list-disc pl-5">
            {validation.issues.map((issue, index) => (
              <li key={index}><strong>{issue.severity === "error" ? "Error" : "Warning"}:</strong> {issue.message}</li>
            ))}
          </ul>
        )}
      </Alert>
      {draft && <div className="flex flex-col items-start gap-sm">
        <Text>Review the generated schedule before saving. Save it to enable editing.</Text>
        {!validation.isValid && <Checkbox label="Override requirements and allow saving" checked={override} onChange={(event) => setOverrideDraft(event.currentTarget.checked ? draft : null)} />}
        {saveMutation.isError && <Text c="red">Unable to save the schedule. Please try again.</Text>}
        <div className="flex gap-sm">
          <Button disabled={!validation.isValid && !override} loading={saveMutation.isPending} onClick={() => saveMutation.mutate({ sectionSchedule: draft }, { onSuccess: () => { setOverrideDraft(null); onClearDraft?.(); } })}>Save</Button>
          <Button variant="default" disabled={saveMutation.isPending} onClick={() => { setOverrideDraft(null); onClearDraft?.(); }}>Discard</Button>
        </div>
      </div>}
    </div>
  );
}

interface ActivityGridContentProps {
  schedule: SectionSchedule;
  section: SchedulingSection;
  attendees: Attendee[];
}

export function ActivityGridContent(props: ActivityGridContentProps) {
  const { schedule, section, attendees } = props;

  const attendeeGroups = useMemo(
    () => getAttendeeGroups(attendees),
    [attendees],
  );

  return (
    <SimpleGrid className="grid-cols-[max-content_20px_20px_minmax(0px,3fr)_20px] gap-0 border border-neutral-5">
      <Box className="col-start-1 col-end-6 bg-neutral-3 border border-neutral-5">
        Options
      </Box>
      {getBlocksInOrder(schedule.blocks).map((blockEntry, i) => (
        <ActivityGridRow
          key={i}
          index={getBlockIndexFromNum(i)}
          blockId={blockEntry[0]}
          block={blockEntry[1]}
          section={section}
          attendeeGroups={attendeeGroups}
        />
      ))}
      <div className="col-start-1 col-end-6">
        <ActionIcon
          classNames={{
            root: "w-full h-full rounded-none border border-solid border-neutral-5",
          }}
          variant="subtle"
          size="xs"
          onClick={() => openEditBlockModal({
            sessionId: section.sessionId,
            sectionId: section.id,
            mode: "CREATE"
          })}
          aria-label="Create new block"
        >
          <MdAdd size={20} />
        </ActionIcon>
      </div>
    </SimpleGrid>
  );
}
