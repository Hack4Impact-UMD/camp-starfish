"use client";

import { SectionSchedule } from "@/types/scheduling/schedulingTypes";
import { Attendee, SchedulingSection } from "@/types/sessions/sessionTypes";
import { useMemo } from "react";
import ActivityGridRow from "@/components/ActivityGridRow";
import { ActionIcon, Box, SimpleGrid, Tooltip } from "@mantine/core";
import useSectionSchedule from "@/hooks/schedules/useSectionSchedule";
import useAttendeeList from "@/hooks/attendees/useAttendeeList";
import LoadingPage from "@/app/loading";
import { isNotFoundError } from "@/data/firestore/firestoreClientOperations";
import { getAttendeeGroups, getAttendeeName } from "@/features/scheduling/generation/schedulingUtils";
import useSection from "@/hooks/sections/useSection";
import { isSchedulingSection } from "@/types/sessions/sessionTypeGuards";
import {
  getActivityName,
  getBlockIndexFromNum,
  getBlocksInOrder,
} from "@/types/scheduling/schedulingUtils";
import { DragDropContext, DropResult } from "@hello-pangea/dnd";
import {
  canAssignToActivity,
  moveAssignment,
  parseAssignmentItemId,
  parseAssignmentListId,
} from "@/features/scheduling/editing/moveAssignment";
import { isBundleActivity } from "@/types/scheduling/schedulingTypeGuards";
import openConfirmationModal from "@/components/modals/ConfirmationModal";
import { MdAdd } from "react-icons/md";
import openEditBlockModal from "@/features/scheduling/blockManagement/components/EditBlockModal";
import { STRUCTURE_LOCKED_MESSAGE } from "@/components/ActivityGridRow";

interface ActivityGridProps {
  sessionId: string;
  sectionId: string;
  /** Unsaved schedule to show instead of the one saved in Firestore. */
  draftSchedule?: SectionSchedule | null;
  /** Called when an assignee is dragged to a new position, with the edited schedule and the schedule it was edited from. */
  onScheduleChange: (schedule: SectionSchedule, previousSchedule: SectionSchedule) => void;
}

export default function ActivityGrid(props: ActivityGridProps) {
  const { sessionId, sectionId, draftSchedule, onScheduleChange } = props;
  const sectionQuery = useSection(sessionId, sectionId);
  const scheduleQuery = useSectionSchedule(
    sessionId,
    sectionId,
    sectionQuery.data && isSchedulingSection(sectionQuery.data),
  );
  const attendeesQuery = useAttendeeList(sessionId);

  if (sectionQuery.data && !isSchedulingSection(sectionQuery.data)) {
    return <p>Not a scheduling section</p>;
  } else if (sectionQuery.isError) {
    return <p>Error loading section</p>;
  } else if (!draftSchedule && scheduleQuery.isError) {
    return isNotFoundError(scheduleQuery.error) ? (
      <p>No schedule has been generated for this section yet.</p>
    ) : (
      <p>Error loading schedule</p>
    );
  } else if (attendeesQuery.isError) {
    return <p>Error loading attendees</p>;
  }

  const schedule = draftSchedule ?? scheduleQuery.data;
  if (sectionQuery.isPending || attendeesQuery.isPending || !schedule) {
    return <LoadingPage />;
  }
  return (
    <ActivityGridContent
      schedule={schedule}
      section={sectionQuery.data}
      attendees={attendeesQuery.data}
      onScheduleChange={onScheduleChange}
      hasUnsavedChanges={!!draftSchedule}
    />
  );
}

interface ActivityGridContentProps {
  schedule: SectionSchedule;
  section: SchedulingSection;
  attendees: Attendee[];
  onScheduleChange: (schedule: SectionSchedule, previousSchedule: SectionSchedule) => void;
  hasUnsavedChanges: boolean;
}

export function ActivityGridContent(props: ActivityGridContentProps) {
  const { schedule, section, attendees, onScheduleChange, hasUnsavedChanges } = props;

  const attendeeGroups = useMemo(
    () => getAttendeeGroups(attendees),
    [attendees],
  );

  const camperAgeGroups = useMemo(
    () => Object.fromEntries(attendeeGroups.campers.map((camper) => [camper.attendeeId, camper.ageGroup])),
    [attendeeGroups],
  );

  const handleDragEnd = (result: DropResult) => {
    const { source, destination, draggableId } = result;
    if (!destination) return;
    const updatedSchedule = moveAssignment(
      schedule,
      { listId: source.droppableId, index: source.index },
      { listId: destination.droppableId, index: destination.index },
    );
    if (updatedSchedule === schedule) return;

    // Bundle activities are meant for one age group: confirm before moving a camper into the other age group's activity
    const item = parseAssignmentItemId(draggableId);
    const to = parseAssignmentListId(destination.droppableId);
    const toActivity = to ? schedule.blocks[to.blockId]?.activities[to.activityId] : undefined;
    const isNewActivity = source.droppableId !== destination.droppableId;
    if (item && toActivity && isNewActivity && isBundleActivity(toActivity) && !canAssignToActivity(item.location.field, item.assigneeId, toActivity, camperAgeGroups)) {
      const camperName = getAttendeeName(attendeeGroups.attendeesById, item.assigneeId);
      openConfirmationModal({
        title: "Move camper to a different age group?",
        message: `${camperName} (${camperAgeGroups[item.assigneeId]}) is being moved into ${getActivityName(toActivity)}, which is a ${toActivity.ageGroup} activity. Are you sure?`,
        onConfirm: () => onScheduleChange(updatedSchedule, schedule),
        // Not destructive (it's an unsaved, reversible edit), so don't use the default red
        confirmColor: "green",
      });
      return;
    }

    onScheduleChange(updatedSchedule, schedule);
  };

  return (
    <DragDropContext onDragEnd={handleDragEnd}>
      <SimpleGrid className="grid-cols-[max-content_20px_20px_minmax(0px,3fr)_20px] gap-0 border border-neutral-5">
        <Box className="col-start-1 col-end-6 bg-neutral-3 border border-neutral-5">
          Options
        </Box>
        {getBlocksInOrder(schedule.blocks).map(([blockId, block], i) => (
          <ActivityGridRow
            key={blockId}
            index={getBlockIndexFromNum(i)}
            blockId={blockId}
            block={block}
            section={section}
            attendeeGroups={attendeeGroups}
            isStructureLocked={hasUnsavedChanges}
          />
        ))}
        <div className="col-start-1 col-end-6">
          <Tooltip label={STRUCTURE_LOCKED_MESSAGE} disabled={!hasUnsavedChanges}>
            {/* data-disabled (not disabled) so the tooltip still receives hover events */}
            <ActionIcon
              classNames={{
                root: "w-full h-full rounded-none border border-solid border-neutral-5",
              }}
              variant="subtle"
              size="xs"
              data-disabled={hasUnsavedChanges || undefined}
              aria-disabled={hasUnsavedChanges}
              onClick={() => {
                if (hasUnsavedChanges) return;
                openEditBlockModal({
                  sessionId: section.sessionId,
                  sectionId: section.id,
                  mode: "CREATE",
                });
              }}
              aria-label="Create new block"
            >
              <MdAdd size={20} />
            </ActionIcon>
          </Tooltip>
        </div>
      </SimpleGrid>
    </DragDropContext>
  );
}
