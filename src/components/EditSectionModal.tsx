import { useState } from "react";
import {
  Alert,
  Button,
  Group,
  Radio,
  TextInput,
  Stack,
  Box,
} from "@mantine/core";
import { DatePickerInput, DatesRangeValue } from "@mantine/dates";
import moment, { Moment } from "moment";
import useCreateSection from "@/hooks/sections/useCreateSection";
import useUpdateSection from "@/hooks/sections/useUpdateSection";
import useDeleteSection from "@/hooks/sections/useDeleteSection";
import useSession from "@/hooks/sessions/useSession";
import { Section, SectionType, Session } from "@/types/sessions/sessionTypes";
import { sectionQueryOptions } from "@/hooks/sections/useSection";
import { modals } from "@mantine/modals";
import ErrorPage from "@/app/error";
import LoadingAnimation from "./LoadingAnimation";
import { ConfirmationModalContent } from "./modals/ConfirmationModal";
import {
  getFullSectionTypeName,
  sectionTypes,
} from "@/types/sessions/sessionUtils";
import { useQuery } from "@tanstack/react-query";

type EditSectionModalProps =
  | {
      sessionId: string;
      sectionId?: never;
      initialStartDate: Moment;
      initialEndDate: Moment;
    }
  | {
      sessionId: string;
      sectionId: string;
      initialStartDate?: never;
      initialEndDate?: never;
    };

export function EditSectionModal(props: EditSectionModalProps) {
  const { sessionId, sectionId, initialStartDate, initialEndDate } = props;
  const sessionQuery = useSession(sessionId);
  const sectionQuery = useQuery({
    ...sectionQueryOptions(sessionId, sectionId ?? ""),
    enabled: !!sectionId,
  });

  // Errors only matter without data: replacing the form when a background refetch fails would lose unsaved edits
  if (sessionQuery.isError && !sessionQuery.data) {
    return <ErrorPage error={sessionQuery.error} />;
  } else if (sectionQuery.isError && !sectionQuery.data) {
    return <ErrorPage error={sectionQuery.error} />;
  } else if (!sessionQuery.data || (sectionId && !sectionQuery.data)) {
    return <LoadingAnimation />;
  } else if (sectionId && sectionQuery.data) {
    return (
      <EditSectionModalContent
        session={sessionQuery.data}
        section={sectionQuery.data}
      />
    );
  }
  return (
    <EditSectionModalContent
      session={sessionQuery.data}
      initialStartDate={initialStartDate}
      initialEndDate={initialEndDate}
    />
  );
}

type EditSectionModalContentProps =
  | {
      session: Session;
      section: Section;
      initialStartDate?: never;
      initialEndDate?: never;
    }
  | {
      session: Session;
      initialStartDate?: Moment;
      initialEndDate?: Moment;
      section?: never;
    };

export function EditSectionModalContent(props: EditSectionModalContentProps) {
  const { session, initialStartDate, initialEndDate } = props;
  // Kept as it was when the form opened. Comparing with a refetched section would treat someone else's
  // changes as edits made here, and saving would undo them.
  const [section] = useState(props.section);

  const isEditMode = !!section;

  const [dateRange, setDateRange] = useState<DatesRangeValue>([
    (isEditMode
      ? moment(section.startDate).toDate()
      : initialStartDate?.toDate()) ?? null,
    (isEditMode
      ? moment(section.endDate).toDate()
      : initialEndDate?.toDate()) ?? null,
  ]);
  const [scheduleType, setScheduleType] = useState<SectionType | null>(
    section?.type ?? null,
  );
  const [name, setName] = useState<string>(section?.name ?? "");
  // Confirmed in place, since opening another modal would unmount this one and lose unsaved edits
  const [isConfirmingDelete, setIsConfirmingDelete] = useState<boolean>(false);

  const createSectionMutation = useCreateSection();
  const updateSectionMutation = useUpdateSection();
  const deleteSectionMutation = useDeleteSection();

  const trimmedName = name.trim();

  const handleSubmit = () => {
    if (!dateRange[0] || !dateRange[1] || !trimmedName || !scheduleType) return;
    if (isEditMode) {
      updateSectionMutation.mutate(
        {
          sessionId: section.sessionId,
          sectionId: section.id,
          name: section.name !== trimmedName ? trimmedName : undefined,
          startDate: moment(dateRange[0]).isSame(section.startDate, "day")
            ? undefined
            : moment(dateRange[0]),
          endDate: moment(dateRange[1]).isSame(section.endDate, "day")
            ? undefined
            : moment(dateRange[1]),
        },
        {
          onSuccess: () => modals.closeAll(),
        },
      );
    } else {
      createSectionMutation.mutate(
        {
          sessionId: session.id,
          name: trimmedName,
          startDate: moment(dateRange[0]),
          endDate: moment(dateRange[1]),
          type: scheduleType,
        },
        {
          onSuccess: () => modals.closeAll(),
        },
      );
    }
  };

  const handleDelete = () => {
    if (!isEditMode) return;
    deleteSectionMutation.mutate(
      {
        sessionId: section.sessionId,
        sectionId: section.id,
      },
      {
        onSuccess: () => modals.closeAll(),
      },
    );
  };

  const mutationIsPending =
    createSectionMutation.isPending ||
    updateSectionMutation.isPending ||
    deleteSectionMutation.isPending;

  // useUpdateSection resets the schedule and preferences when the type changes
  const willResetSchedule =
    isEditMode && section.type !== "COMMON" && scheduleType !== section.type;

  if (isEditMode && isConfirmingDelete) {
    return (
      <Stack className="p-lg gap-md">
        <ConfirmationModalContent
          title={`Are you sure you want to delete the section "${section.name}"?`}
          message={
            section.type === "COMMON"
              ? "WARNING: This action cannot be undone."
              : "WARNING: This action cannot be undone. The section's schedule, published schedule and activity preferences will be deleted."
          }
        />
        <Group className="justify-center gap-sm">
          <Button
            color="gray"
            variant="default"
            onClick={() => setIsConfirmingDelete(false)}
            disabled={mutationIsPending}
          >
            Cancel
          </Button>
          <Button
            color="error"
            onClick={handleDelete}
            loading={deleteSectionMutation.isPending}
          >
            Confirm
          </Button>
        </Group>
      </Stack>
    );
  }

  return (
    <Box className="p-lg bg-white m-auto">
      <Stack className="gap-md">
        <TextInput
          label="Name"
          value={name}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
            setName(e.currentTarget.value)
          }
        />
        <DatePickerInput
          label="Dates"
          placeholder="Select section dates"
          type="range"
          value={dateRange}
          onChange={setDateRange}
          valueFormat="MMM DD, YYYY"
          minDate={session.startDate.toDate()}
          maxDate={session.endDate.toDate()}
          allowSingleDateInRange
        />

        {!isEditMode && (
          <Radio.Group
            label="Schedule Type"
            value={scheduleType}
            onChange={(newScheduleType) =>
              setScheduleType(newScheduleType as SectionType)
            }
          >
            <Stack className="gap-xs">
              {sectionTypes.map((type: SectionType) => (
                <Radio
                  key={type}
                  value={type}
                  label={getFullSectionTypeName(type)}
                />
              ))}
            </Stack>
          </Radio.Group>
        )}
        {willResetSchedule && (
          <Alert color="warning" title="This will reset the section">
            Changing the schedule type permanently deletes this section&apos;s
            schedule, published schedule and activity preferences.
          </Alert>
        )}

        <Group className="justify-center gap-sm">
          {isEditMode && (
            <Button
              color="error"
              onClick={() => setIsConfirmingDelete(true)}
              disabled={mutationIsPending}
            >
              Delete
            </Button>
          )}
          <Button
            onClick={handleSubmit}
            loading={
              isEditMode
                ? updateSectionMutation.isPending
                : createSectionMutation.isPending
            }
            disabled={
              !trimmedName ||
              !dateRange[0] ||
              !dateRange[1] ||
              !scheduleType ||
              mutationIsPending
            }
          >
            {isEditMode ? "Update Section" : "Create Section"}
          </Button>
        </Group>
      </Stack>
    </Box>
  );
}

export default function openEditSectionModal(props: EditSectionModalProps) {
  modals.open({
    title: props.sectionId ? "Update Section" : "Create Section",
    children: <EditSectionModal {...props} />,
  });
}
