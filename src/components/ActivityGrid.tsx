"use client";

import { SectionSchedule } from "@/types/scheduling/schedulingTypes";
import { Attendee, SchedulingSection } from "@/types/sessions/sessionTypes";
import { useEffect, useMemo, useState } from "react";
import ActivityGridRow from "@/components/ActivityGridRow";
import { ActionIcon, Alert, Box, Button, Checkbox, SimpleGrid, Text } from "@mantine/core";
import useBunkList from "@/hooks/bunks/useBunkList";
import useDaysOffSchedule from "@/hooks/daysOffSchedules/useDaysOffSchedule";
import useSectionList from "@/hooks/sections/useSectionList";
import { validateSectionSchedule } from "@/features/scheduling/validation/validateSectionSchedule";
import useSaveSectionSchedule, { ScheduleChangedError } from "@/features/scheduling/generation/hooks/useSaveSectionSchedule";
import openConfirmationModal from "@/components/modals/ConfirmationModal";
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
  draft?: { schedule: SectionSchedule; baseline: SectionSchedule } | null;
  onClearDraft?: () => void;
}

export default function ActivityGrid(props: ActivityGridProps) {
  const { sessionId, sectionId, draft, onClearDraft } = props;
  const [overrideDraft, setOverrideDraft] = useState<SectionSchedule | null>(null);
  const override = draft != null && overrideDraft === draft.schedule;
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
  }, sectionQuery.data?.type === "BUNDLE");
  const { reset: resetSave } = saveMutation;
  useEffect(() => { resetSave(); }, [draft, resetSave]);

  const section = sectionQuery.data;
  const schedule = draft?.schedule ?? scheduleQuery.data;
  const attendees = attendeesQuery.data;
  const bunks = bunksQuery.data;
  const daysOff = daysOffQuery.data;
  const firstBundle = firstBundleQuery.data;
  const validation = useMemo(() => {
    if (!schedule || !section || !isSchedulingSection(section) || !attendees || !bunks || !daysOff || (section.type === "BUNDLE" && !firstBundle)) return null;
    return validateSectionSchedule({ schedule, attendees, bunks, section, daysOffSchedule: daysOff, isFirstBundleOfSession: firstBundle?.[0]?.id === sectionId });
  }, [schedule, section, attendees, bunks, daysOff, firstBundle, sectionId]);

  const saveDraft = (baseline: SectionSchedule) => {
    if (!draft) return;
    saveMutation.mutate({ sectionSchedule: draft.schedule, baseline }, {
      onSuccess: () => { setOverrideDraft(null); onClearDraft?.(); },
      onError: (error) => {
        if (error instanceof ScheduleChangedError) {
          openConfirmationModal({
            title: "The saved schedule has changed",
            message: "Someone changed the saved schedule after this draft was generated. Saving will overwrite their changes. Continue?",
            onConfirm: () => saveDraft(error.currentSchedule),
          });
        }
      },
    });
  };

  if (sectionQuery.data && !isSchedulingSection(sectionQuery.data)) {
    return <p>Not a scheduling section</p>;
  }

  const gridReady = section && isSchedulingSection(section) && schedule && attendees;
  const validationPending = !validation && (bunksQuery.isPending || daysOffQuery.isPending || (section?.type === "BUNDLE" && firstBundleQuery.isPending));
  const validationUnavailable = !validation && !validationPending;

  return (
    <div className="flex flex-col gap-md">
      {gridReady ? (
        <div inert={!!draft}>
          <ActivityGridContent schedule={schedule} section={section} attendees={attendees} />
        </div>
      ) : sectionQuery.isPending || (!schedule && scheduleQuery.isPending) || (!attendees && attendeesQuery.isPending) ? <LoadingPage /> : (
        <Text c="red">{!schedule && isNotFoundError(scheduleQuery.error) ? "No schedule has been generated for this section yet." : "Unable to load the schedule grid."}</Text>
      )}
      {validation ? (
        <Alert color={validation.isValid ? "yellow" : "red"} title="Schedule requirements">
          {validation.issues.length === 0 ? <Text>All requirements are met.</Text> : (
            <ul className="list-disc pl-5">
              {validation.issues.map((issue, index) => (
                <li key={index}><strong>{issue.severity === "error" ? "Error" : "Warning"}:</strong> {issue.message}</li>
              ))}
            </ul>
          )}
        </Alert>
      ) : <Alert color="yellow" title="Schedule requirements">{validationPending ? "Checking requirements…" : "Requirements could not be checked. Try again before saving."}</Alert>}
      {draft && <div className="flex flex-col items-start gap-sm">
        <Text>Review the generated schedule before saving. Save it to enable editing.</Text>
        {(validationUnavailable || (validation && !validation.isValid)) && <Checkbox label={validationUnavailable ? "Save without checking requirements" : "Override requirements and allow saving"} checked={override} onChange={(event) => setOverrideDraft(event.currentTarget.checked ? draft.schedule : null)} />}
        {saveMutation.isError && !(saveMutation.error instanceof ScheduleChangedError) && <Text c="red">Unable to save the schedule. Please try again.</Text>}
        <div className="flex gap-sm">
          <Button disabled={validationPending || ((!validation || !validation.isValid) && !override)} loading={saveMutation.isPending} onClick={() => saveDraft(draft.baseline)}>Save</Button>
          <Button variant="default" disabled={saveMutation.isPending} onClick={() => { saveMutation.reset(); setOverrideDraft(null); onClearDraft?.(); }}>Discard</Button>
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
