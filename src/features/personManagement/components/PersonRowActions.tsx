import openConfirmationModal from "@/components/modals/ConfirmationModal";
import { useAuth } from "@/features/auth/useAuth";
import useDeletePerson, {
  useIsDeletingPerson,
} from "@/hooks/people/useDeletePerson";
import { isAdmin, isCamper } from "@/types/people/personTypeGuards";
import { Person } from "@/types/people/personTypes";
import { getFullName } from "@/types/people/personUtils";
import { ActionIcon, Tooltip } from "@mantine/core";
import { MdDelete, MdEdit } from "react-icons/md";
import openEditPersonModal from "./EditPersonModal";

interface PersonRowActionsProps {
  person: Person;
}

export default function PersonRowActions({ person }: PersonRowActionsProps) {
  const { token } = useAuth();
  const deletePersonMutation = useDeletePerson();
  const isDeleting = useIsDeletingPerson(person.id);
  const name = getFullName(person.name);

  // Also enforced by deletePerson
  let deleteLabel = "Delete";
  let canDelete = true;
  if (token?.claims.campminderId === person.id) {
    deleteLabel = "You can't delete yourself";
    canDelete = false;
  } else if (isAdmin(person) && person.isSuperAdmin) {
    deleteLabel = "Super admins can't be deleted";
    canDelete = false;
  }

  const handleDelete = () =>
    openConfirmationModal({
      title: `Delete ${name}?`,
      message: `${
        isCamper(person)
          ? "They will be removed from every session, along with their bunk assignments and activity preferences."
          : "They will no longer be able to sign in, and will be removed from every session, along with their bunk assignments and days off."
      } Existing schedules, including published ones, are not changed and may still list them. Open each affected schedule, press REMOVE FROM SCHEDULE, then save and publish it again. This action cannot be undone.`,
      onConfirm: () => deletePersonMutation.mutate({ personId: person.id }),
    });

  return (
    <div className="flex flex-row flex-nowrap justify-center gap-xs">
      <Tooltip label="Edit">
        <ActionIcon
          size="md"
          color="aqua"
          aria-label={`Edit ${name}`}
          disabled={isDeleting}
          onClick={() => openEditPersonModal({ person })}
        >
          <MdEdit size={18} />
        </ActionIcon>
      </Tooltip>
      <Tooltip label={deleteLabel}>
        {/* data-disabled (not disabled) so the tooltip still receives hover events */}
        <ActionIcon
          size="md"
          color="error"
          aria-label={`Delete ${name}`}
          data-disabled={!canDelete || undefined}
          aria-disabled={!canDelete}
          loading={isDeleting}
          onClick={() => {
            if (canDelete) handleDelete();
          }}
        >
          <MdDelete size={18} />
        </ActionIcon>
      </Tooltip>
    </div>
  );
}
