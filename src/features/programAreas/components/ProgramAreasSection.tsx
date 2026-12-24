"use client";

import LoadingAnimation from "@/components/LoadingAnimation";
import openConfirmationModal from "@/components/modals/ConfirmationModal";
import openProgramAreaModal from "@/features/programAreas/components/ProgramAreaModal";
import {
  getMissingRequiredProgramAreas,
  getRequiredProgramArea,
} from "@/features/programAreas/requiredProgramAreas";
import useAddRequiredProgramAreas from "@/hooks/programAreas/useAddRequiredProgramAreas";
import useDeleteProgramArea from "@/hooks/programAreas/useDeleteProgramArea";
import useProgramAreaList from "@/hooks/programAreas/useProgramAreaList";
import useRestoreProgramArea from "@/hooks/programAreas/useRestoreProgramArea";
import { ProgramArea } from "@/types/scheduling/schedulingTypes";
import {
  ActionIcon,
  Alert,
  Badge,
  Button,
  Group,
  Paper,
  Switch,
  Table,
  Text,
  Title,
  Tooltip,
} from "@mantine/core";
import { useState } from "react";
import { MdAdd, MdDelete, MdEdit, MdRestore } from "react-icons/md";

export default function ProgramAreasSection() {
  const programAreasQuery = useProgramAreaList();
  return (
    <Paper withBorder radius="lg" shadow="xs" p="lg">
      <div className="flex flex-col gap-md">
        <Group justify="space-between">
          <Title order={2}>Program Areas</Title>
          <Button
            color="green"
            rightSection={<MdAdd size={20} />}
            onClick={() => openProgramAreaModal()}
          >
            Create Program Area
          </Button>
        </Group>
        {programAreasQuery.status === "pending" && (
          <div className="w-1/4 self-center">
            <LoadingAnimation />
          </div>
        )}
        {programAreasQuery.status === "error" && (
          <Alert color="error" title="Program areas couldn't be loaded">
            <Button
              color="error"
              onClick={() => programAreasQuery.refetch()}
              loading={programAreasQuery.isFetching}
            >
              Try again
            </Button>
          </Alert>
        )}
        {programAreasQuery.status === "success" && (
          <ProgramAreasContent programAreas={programAreasQuery.data} />
        )}
      </div>
    </Paper>
  );
}

function ProgramAreasContent({ programAreas }: { programAreas: ProgramArea[] }) {
  const [showDeleted, setShowDeleted] = useState(false);
  const addRequiredMutation = useAddRequiredProgramAreas();
  const deleteMutation = useDeleteProgramArea();
  const restoreMutation = useRestoreProgramArea();

  const missingRequiredAreas = getMissingRequiredProgramAreas(programAreas);
  const visibleAreas = programAreas
    .filter((area) => showDeleted || !area.isDeleted)
    .sort((a, b) => a.id.localeCompare(b.id));

  const confirmDelete = (area: ProgramArea) =>
    openConfirmationModal({
      title: `Delete ${area.name} (${area.id})?`,
      message:
        "It can no longer be picked for new activities or program counselors. Activities and program counselors already using it are not changed, so check your schedules. You can restore it later.",
      onConfirm: () => deleteMutation.mutate({ id: area.id }),
    });

  return (
    <>
      {missingRequiredAreas.length > 0 && (
        <Alert color="orange" title="Required program areas are unavailable">
          <div className="flex flex-col items-start gap-sm">
            <Text size="sm">
              Bundle schedules need these areas to assign swim and OCP chat:{" "}
              {missingRequiredAreas
                .map((area) => `${area.id} (${area.purpose})`)
                .join(", ")}
              .
            </Text>
            <Button
              onClick={() => addRequiredMutation.mutate()}
              loading={addRequiredMutation.isPending}
            >
              Add required areas
            </Button>
          </div>
        </Alert>
      )}
      <Switch
        label="Show deleted"
        checked={showDeleted}
        onChange={(e) => setShowDeleted(e.currentTarget.checked)}
      />
      <Table.ScrollContainer minWidth={600}>
        <Table highlightOnHover withTableBorder verticalSpacing="sm">
          <Table.Thead className="bg-gray-1">
            <Table.Tr>
              <Table.Th>Code</Table.Th>
              <Table.Th>Name</Table.Th>
              <Table.Th>Description</Table.Th>
              <Table.Th>Age Groups</Table.Th>
              <Table.Th>Actions</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {visibleAreas.length === 0 && (
              <Table.Tr>
                <Table.Td colSpan={5} className="text-center">
                  <Text c="dimmed">No program areas yet.</Text>
                </Table.Td>
              </Table.Tr>
            )}
            {visibleAreas.map((area) => {
              const requiredArea = getRequiredProgramArea(area.id);
              return (
                <Table.Tr key={area.id}>
                  <Table.Td>{area.id}</Table.Td>
                  <Table.Td>
                    <Group gap="xs">
                      {area.name}
                      {requiredArea && (
                        <Tooltip label={`Used for: ${requiredArea.purpose}`}>
                          <Badge variant="light">Required</Badge>
                        </Tooltip>
                      )}
                      {area.isDeleted && (
                        <Badge variant="light" color="gray">
                          Deleted
                        </Badge>
                      )}
                      {/* Pickers query for isDeleted == false, which skips documents without the field */}
                      {area.isDeleted === undefined && (
                        <Tooltip label="This area can't be picked yet. Edit and save it to fix this.">
                          <Badge variant="light" color="orange">
                            Unavailable
                          </Badge>
                        </Tooltip>
                      )}
                    </Group>
                  </Table.Td>
                  <Table.Td>{area.description || "—"}</Table.Td>
                  <Table.Td>{area.ageGroups?.join(", ") || "—"}</Table.Td>
                  <Table.Td>
                    {area.isDeleted ? (
                      <Tooltip label="Restore">
                        <ActionIcon
                          aria-label={`Restore ${area.name}`}
                          onClick={() => restoreMutation.mutate({ id: area.id })}
                          loading={
                            restoreMutation.isPending &&
                            restoreMutation.variables.id === area.id
                          }
                        >
                          <MdRestore size={20} />
                        </ActionIcon>
                      </Tooltip>
                    ) : (
                      <Group gap="xs" wrap="nowrap">
                        <Tooltip label="Edit">
                          <ActionIcon
                            aria-label={`Edit ${area.name}`}
                            onClick={() =>
                              openProgramAreaModal({ programArea: area })
                            }
                          >
                            <MdEdit size={20} />
                          </ActionIcon>
                        </Tooltip>
                        {!requiredArea && (
                          <Tooltip label="Delete">
                            <ActionIcon
                              color="error"
                              aria-label={`Delete ${area.name}`}
                              onClick={() => confirmDelete(area)}
                              loading={
                                deleteMutation.isPending &&
                                deleteMutation.variables.id === area.id
                              }
                            >
                              <MdDelete size={20} />
                            </ActionIcon>
                          </Tooltip>
                        )}
                      </Group>
                    )}
                  </Table.Td>
                </Table.Tr>
              );
            })}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
    </>
  );
}
