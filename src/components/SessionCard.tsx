"use client";

import { ActionIcon, Card, Group, Stack, Title, Text } from "@mantine/core";
import { Moment } from "moment";
import Link from "next/link";
import {
  useDeleteSession,
  useIsDeletingSession,
} from "@/hooks/sessions/useDeleteSession";
import { MdDelete, MdEdit } from "react-icons/md";
import useSession from "@/hooks/sessions/useSession";
import LoadingAnimation from "@/components/LoadingAnimation";
import ErrorPage from "@/app/error";
import openConfirmationModal from "@/components/modals/ConfirmationModal";
import { openEditSessionModal } from "@/components/EditSessionModal";

interface SessionCardProps {
  sessionId: string;
  editMode: boolean;
}

export default function SessionCard(props: SessionCardProps) {
  const { sessionId, editMode } = props;

  const sessionQuery = useSession(sessionId);

  const deleteSession = useDeleteSession();
  const isDeleting = useIsDeletingSession(sessionId);

  const formatDate = (date: Moment) => date.format("dddd, MMMM D, YYYY");

  let content = <></>;
  switch (sessionQuery.status) {
    case "error":
      content = <ErrorPage error={sessionQuery.error} />;
      break;
    case "pending":
      content = <LoadingAnimation />;
      break;
    case "success":
      const session = sessionQuery.data;
      content = (
        <>
          {/* Raised above the link that covers the card, so these clicks don't open the session */}
          {(editMode || isDeleting) && (
            <Group className="relative z-10 self-start gap-xs">
              <ActionIcon
                variant="transparent"
                onClick={() => openEditSessionModal(session)}
                disabled={isDeleting}
                className="hover:scale-110 transition-transform"
                aria-label={`Edit session ${session.name}`}
              >
                <MdEdit size={30} />
              </ActionIcon>
              <ActionIcon
                variant="transparent"
                onClick={() =>
                  openConfirmationModal({
                    title: `Are you sure you want to delete the session "${session.name}"?`,
                    message:
                      "WARNING: This action cannot be undone. All of the session's sections, schedules (including published schedules), activity preferences, attendees, bunks, days off, night schedules and freeplays will be deleted.",
                    onConfirm: () => deleteSession.mutate({ sessionId }),
                  })
                }
                loading={isDeleting}
                className="hover:scale-110 transition-transform"
                aria-label={`Delete session ${session.name}`}
              >
                <MdDelete size={30} />
              </ActionIcon>
            </Group>
          )}

          <Stack className="gap-sm p-sm items-center">
            <Title order={4}>
              {isDeleting ? (
                session.name
              ) : (
                // The link's ::after covers the whole card, so clicking anywhere on it opens the session
                <Link
                  href={`/sessions/${sessionId}`}
                  className="text-inherit no-underline outline-none after:absolute after:inset-0 after:rounded-lg focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-blue-5"
                >
                  {session.name}
                </Link>
              )}
            </Title>
            <Stack className="gap-0 items-center">
              <Text size="sm">
                <strong>Starts:</strong> {formatDate(session.startDate)}
              </Text>
              <Text size="sm">
                <strong>Ends:</strong> {formatDate(session.endDate)}
              </Text>
            </Stack>
          </Stack>
        </>
      );
  }

  return <Card className="relative hover:bg-neutral-2">{content}</Card>;
}
