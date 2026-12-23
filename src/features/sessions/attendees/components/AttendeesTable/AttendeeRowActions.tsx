import { ActionIcon, Tooltip } from "@mantine/core";
import { MdDelete, MdEdit } from "react-icons/md";
import openConfirmationModal from "@/components/modals/ConfirmationModal";
import useRemoveAttendee, {
  useIsRemovingAttendee,
} from "@/hooks/attendees/useRemoveAttendee";
import { getFullName } from "@/types/people/personUtils";
import { Attendee } from "@/types/sessions/sessionTypes";
import openEditAttendeeModal from "../EditAttendeeModal";

const REMOVE_MESSAGES: Record<Attendee["role"], string> = {
  CAMPER:
    "Their bunk assignment and activity preferences will be deleted.",
  STAFF:
    "Their bunk assignment and days off will be deleted, and they will no longer be able to view this session.",
  ADMIN: "Their days off will be deleted.",
};

interface AttendeeRowActionsProps {
  attendee: Attendee;
  attendees: Attendee[];
}

export default function AttendeeRowActions(props: AttendeeRowActionsProps) {
  const { attendee, attendees } = props;
  const removeAttendeeMutation = useRemoveAttendee();
  const isRemoving = useIsRemovingAttendee(
    attendee.sessionId,
    attendee.attendeeId,
  );
  const name = getFullName(attendee.snapshot.name);

  const handleRemove = () =>
    openConfirmationModal({
      title: `Remove ${name} from this session?`,
      message: `${REMOVE_MESSAGES[attendee.role]} Existing schedules, including published ones, are not changed and may still list them. Open each affected schedule, press REMOVE FROM SCHEDULE, then save and publish it again. This action cannot be undone.`,
      onConfirm: () =>
        removeAttendeeMutation.mutate({
          sessionId: attendee.sessionId,
          attendeeId: attendee.attendeeId,
        }),
    });

  return (
    <div className="flex flex-row flex-nowrap justify-center gap-xs">
      {/* ADMIN attendees have no bunk, age group or level to edit */}
      {attendee.role !== "ADMIN" && (
        <Tooltip label="Edit">
          <ActionIcon
            size="md"
            color="aqua"
            aria-label={`Edit ${name}`}
            disabled={isRemoving}
            onClick={() => openEditAttendeeModal({ attendee, attendees })}
          >
            <MdEdit size={18} />
          </ActionIcon>
        </Tooltip>
      )}
      <Tooltip label="Remove from session">
        <ActionIcon
          size="md"
          color="error"
          aria-label={`Remove ${name}`}
          loading={isRemoving}
          onClick={handleRemove}
        >
          <MdDelete size={18} />
        </ActionIcon>
      </Tooltip>
    </div>
  );
}
