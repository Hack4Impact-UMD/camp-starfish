import useCreateSession from "@/hooks/sessions/useCreateSession";
import { modals } from "@mantine/modals";
import SessionForm from "@/components/SessionForm";

export default function CreateSessionModal() {
  const createSessionMutation = useCreateSession();

  return (
    <SessionForm
      submitLabel="DONE"
      loading={createSessionMutation.isPending}
      onSubmit={(values) =>
        createSessionMutation.mutate(values, {
          onSuccess: () => modals.closeAll(),
        })
      }
    />
  );
}

export function openCreateSessionModal() {
  modals.open({
    title: "Create Session",
    children: <CreateSessionModal />,
  });
}
