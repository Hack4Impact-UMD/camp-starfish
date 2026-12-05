"use client";

import { ActionIcon, Alert, Box, SimpleGrid, Tooltip } from "@mantine/core";
import { ScheduleVersion, sectionScheduleQueryOptions } from "@/hooks/schedules/useSectionSchedule";
import { sectionQueryOptions } from "@/hooks/sections/useSection";
import { attendeeListQueryOptions } from "@/hooks/attendees/useAttendeeList";
import { isCommonSection } from "@/types/sessions/sessionTypeGuards";
import { isBundleActivity } from "@/types/scheduling/schedulingTypeGuards";
import { SectionSchedule } from "@/types/scheduling/schedulingTypes";
import {
  getActivityName,
  getBlockIndexFromNum,
  getBlocksInOrder,
} from "@/types/scheduling/schedulingUtils";
import { getAttendeeGroups, getAttendeeName } from "@/features/scheduling/generation/schedulingUtils";
import {
  canAssignToActivity,
  moveAssignment,
  parseAssignmentItemId,
  parseAssignmentListId,
} from "@/features/scheduling/editing/moveAssignment";
import { MdAdd } from "react-icons/md";
import openEditBlockModal from "@/features/scheduling/blockManagement/components/EditBlockModal";
import openConfirmationModal from "@/components/modals/ConfirmationModal";
import { useSuspenseInfiniteQuery, useSuspenseQuery } from "@tanstack/react-query";
import { DragDropContext, DropResult } from "@hello-pangea/dnd";
import ActivityGridRow from "./ActivityGridRow";
import { ScheduleDraftContext, STRUCTURE_LOCKED_MESSAGE } from "./ScheduleDraftContext";
import { ErrorBoundary } from "react-error-boundary";
import ErrorPage from "@/app/error";
import { Suspense, useMemo } from "react";
import LoadingPage from "@/app/loading";

interface ActivityGridProps {
  sessionId: string;
  sectionId: string;
  /** Unsaved schedule to show instead of the one saved in Firestore. */
  draftSchedule?: SectionSchedule | null;
  /** Called when an assignee is dragged to a new position, with the edited schedule and the schedule it was edited from. */
  onScheduleChange: (schedule: SectionSchedule, previousSchedule: SectionSchedule) => void;
  editingDisabled?: boolean;
  /**
   * View-only mode for users who can't edit schedules: no drag and drop, no block/activity controls,
   * and the published schedule is shown instead of the draft.
   */
  readOnly?: boolean;
}

export default function ActivityGrid(props: ActivityGridProps) {
  return <ErrorBoundary
    fallbackRender={({ error }) => (
      <ErrorPage
        error={error instanceof Error ? error : Error("Unknown Error")}
      />
    )}
  >
    <Suspense fallback={<LoadingPage />}>
      <ActivityGridContent {...props} />
    </Suspense>
  </ErrorBoundary>;
}

function ActivityGridContent(props: ActivityGridProps) {
  const { sessionId, sectionId } = props;
  const sectionQuery = useSuspenseQuery(
    sectionQueryOptions(sessionId, sectionId),
  );
  if (isCommonSection(sectionQuery.data)) {
    return <p>Not a scheduling section</p>;
  }
  return <ActivityGridSchedule {...props} />;
}

function ActivityGridSchedule(props: ActivityGridProps) {
  const { sessionId, sectionId, draftSchedule, onScheduleChange, editingDisabled, readOnly = false } = props;

  const scheduleVersion: ScheduleVersion = readOnly ? "published" : "draft";
  const scheduleQuery = useSuspenseQuery(
    sectionScheduleQueryOptions(sessionId, sectionId, scheduleVersion),
  );
  const schedule = draftSchedule ?? scheduleQuery.data;
  const hasUnsavedChanges = !!draftSchedule;

  const attendeesQuery = useSuspenseInfiniteQuery(
    attendeeListQueryOptions(sessionId),
  );
  const attendeeGroups = useMemo(
    () => getAttendeeGroups(attendeesQuery.data),
    [attendeesQuery.data],
  );
  const camperAgeGroups = useMemo(
    () => Object.fromEntries(attendeeGroups.campers.map((camper) => [camper.attendeeId, camper.ageGroup])),
    [attendeeGroups],
  );

  const handleDragEnd = (result: DropResult) => {
    if (editingDisabled || readOnly || !schedule) return;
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

  const scheduleDraft = useMemo(
    () => ({ draftSchedule: draftSchedule ?? null, isStructureLocked: hasUnsavedChanges, isReadOnly: readOnly, scheduleVersion }),
    [draftSchedule, hasUnsavedChanges, readOnly, scheduleVersion],
  );

  // Only the published copy can be missing (sections published before published copies existed)
  if (!schedule) {
    return <Alert color="blue" title="Schedule not available">This schedule needs to be published again before it can be shown here.</Alert>;
  }

  return (
    <ScheduleDraftContext.Provider value={scheduleDraft}>
      <DragDropContext onDragEnd={handleDragEnd}>
        <SimpleGrid className="grid-cols-[auto_20px_20px_minmax(0px,3fr)_20px] gap-0 border border-neutral-5">
          <Box className="col-start-1 col-end-6 bg-neutral-3 border border-neutral-5">
            Options
          </Box>
          {getBlocksInOrder(schedule.blocks).map(([blockId, _block], i) => (
            <ActivityGridRow
              key={blockId}
              index={getBlockIndexFromNum(i)}
              sessionId={sessionId}
              sectionId={sectionId}
              blockId={blockId}
            />
          ))}
          {!readOnly && <div className="col-start-1 col-end-6">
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
                    sessionId,
                    sectionId,
                    mode: "CREATE",
                  });
                }}
                aria-label="Create new block"
              >
                <MdAdd size={20} />
              </ActionIcon>
            </Tooltip>
          </div>}
        </SimpleGrid>
      </DragDropContext>
    </ScheduleDraftContext.Provider>
  );
}
