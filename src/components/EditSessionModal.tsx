import { Alert, List, Text } from "@mantine/core";
import { modals } from "@mantine/modals";
import useUpdateSession, {
  SectionsOutsideSessionError,
} from "@/hooks/sessions/useUpdateSession";
import { Session } from "@/types/sessions/sessionTypes";
import SessionForm from "@/components/SessionForm";

interface EditSessionModalProps {
  session: Session;
}

export default function EditSessionModal(props: EditSessionModalProps) {
  const { session } = props;
  const updateSessionMutation = useUpdateSession();
  const { error } = updateSessionMutation;

  return (
    <SessionForm
      initialValues={session}
      submitLabel="SAVE"
      loading={updateSessionMutation.isPending}
      onSubmit={({ name, startDate, endDate }, datesChanged) =>
        updateSessionMutation.mutate(
          {
            sessionId: session.id,
            name,
            dates: datesChanged ? { startDate, endDate } : undefined,
          },
          { onSuccess: () => modals.closeAll() },
        )
      }
    >
      {error instanceof SectionsOutsideSessionError && (
        <Alert color="error" title="Session not saved">
          <Text size="sm">
            These sections fall outside the new dates. Move or delete them
            first, or choose dates that include them.
          </Text>
          <List size="sm">
            {error.sections.map((section) => (
              <List.Item key={section.id}>
                {section.name} ({section.startDate.format("MMM D, YYYY")} to{" "}
                {section.endDate.format("MMM D, YYYY")})
              </List.Item>
            ))}
          </List>
        </Alert>
      )}
    </SessionForm>
  );
}

export function openEditSessionModal(session: Session) {
  modals.open({
    title: "Edit Session",
    children: <EditSessionModal session={session} />,
  });
}
