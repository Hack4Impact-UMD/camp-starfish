"use client";

import { useEffect, useState } from "react";
import {
  Button,
  Group,
  Title,
  Menu,
  ActionIcon,
  Tooltip,
  Alert,
} from "@mantine/core";
import moment from "moment";
import SessionCard from "@/components/SessionCard";
import { openCreateSessionModal } from "@/components/CreateSessionModal";
import useSessionList from "@/hooks/sessions/useSessionList";
import { MdAdd, MdCheck, MdEdit } from "react-icons/md";
import CardGallery from "./CardGallery";
import LoadingAnimation from "./LoadingAnimation";
import { useInViewport } from "@mantine/hooks";
import PageContainer from "@/components/PageContainer";
import { useAuth } from "@/features/auth/useAuth";

export default function SessionsPage() {
  const [editMode, setEditMode] = useState(false);

  const { token, role } = useAuth();
  const isStaff = role === "STAFF";
  const isAdmin = role === "ADMIN";
  const campminderId = token?.claims.campminderId;
  // STAFF see the sessions they attend, found by their person ID, so there's nothing to load without one
  const isUnlinkedStaff = isStaff && campminderId == null;

  const sessionsQuery = useSessionList(
    {
      // security rules only let STAFF read sessions they attend, so their query must be limited to those
      where: isStaff
        ? [
            {
              fieldPath: "attendeeIds.staff",
              operation: "array-contains",
              value: campminderId,
            },
          ]
        : [],
      orderBy: [{ fieldPath: "startDate", direction: "desc" }],
      limit: 10,
    },
    !isUnlinkedStaff,
  );
  const sessions = sessionsQuery.data ?? [];

  const { ref, inViewport } = useInViewport();
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = sessionsQuery;
  useEffect(() => {
    if (inViewport && hasNextPage && !isFetchingNextPage) {
      fetchNextPage();
    }
  }, [inViewport, hasNextPage, isFetchingNextPage, fetchNextPage]);

  return (
    <PageContainer>
      <Group className="justify-between items-center">
        <Title order={1}>Sessions</Title>
        {/* Only ADMINs can create, edit or delete sessions (enforced by firestore.rules) */}
        {isAdmin && (
          <Group gap="sm">
            <Tooltip label="Toggle Edit Mode">
              <ActionIcon onClick={() => setEditMode((prev) => !prev)}>
                {editMode ? <MdCheck size={30} /> : <MdEdit size={30} />}
              </ActionIcon>
            </Tooltip>

            <Menu>
              <Menu.Target>
                <Button color="green" rightSection={<MdAdd size={30} />}>
                  Create Session
                </Button>
              </Menu.Target>

              <Menu.Dropdown>
                <Menu.Item onClick={openCreateSessionModal}>
                  Standard Session
                </Menu.Item>
                <Menu.Item onClick={openCreateSessionModal}>
                  Customized Session
                </Menu.Item>
              </Menu.Dropdown>
            </Menu>
          </Group>
        )}
      </Group>
      {isUnlinkedStaff && (
        <Alert color="blue" title="Account not linked">
          Your account isn&apos;t linked to a staff record, so no sessions can
          be shown. Ask an admin to check your account.
        </Alert>
      )}
      {sessions.length > 0 && (
        <>
          <CardGallery
            items={sessions}
            renderItem={(session) => (
              <SessionCard
                key={session.id}
                sessionId={session.id}
                editMode={editMode && isAdmin}
              />
            )}
            groups={{
              defaultGroupLabel: "Unknown",
              groupFunc: (session) => {
                const start = session.startDate;
                const end = session.endDate;
                if (moment().isBefore(start)) {
                  return "Future";
                } else if (moment().isSameOrBefore(end)) {
                  return "Current";
                } else {
                  return "Past";
                }
              },
              groupLabels: ["Future", "Current", "Past"],
            }}
          />
          {sessionsQuery.isFetchingNextPage && (
            <div className="w-1/3 self-center">
              <LoadingAnimation />
            </div>
          )}
          {!sessionsQuery.hasNextPage && (
            <Title order={4} classNames={{ root: "self-center" }}>
              All Done!
            </Title>
          )}
          <div className="invisible" ref={ref} />
        </>
      )}
    </PageContainer>
  );
}
