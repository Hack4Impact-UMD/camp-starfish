import React, { useState } from "react";
import { DatePickerInput, DatesRangeValue } from "@mantine/dates";
import { Alert, Button, TextInput, Stack, Group, Box } from "@mantine/core";
import moment, { Moment } from "moment";
import { modals } from "@mantine/modals";

export interface SessionFormValues {
  name: string;
  startDate: Moment;
  endDate: Moment;
}

interface SessionFormProps {
  /** Omit when creating a session */
  initialValues?: SessionFormValues;
  submitLabel: string;
  loading: boolean;
  onSubmit: (values: SessionFormValues) => void;
  /** Shown above the buttons, e.g. to explain why the session wasn't saved */
  children?: React.ReactNode;
}

/** Name and dates form shared by the create and edit session modals. */
export default function SessionForm(props: SessionFormProps) {
  const { initialValues, submitLabel, loading, onSubmit, children } = props;

  const [name, setName] = useState<string>(initialValues?.name ?? "");
  const [dateRange, setDateRange] = useState<DatesRangeValue>([
    initialValues?.startDate.toDate() ?? null,
    initialValues?.endDate.toDate() ?? null,
  ]);

  const [startDate, endDate] = dateRange;
  const isComplete = name.trim() !== "" && !!startDate && !!endDate;
  const datesChanged =
    !!startDate &&
    !!endDate &&
    (!moment(startDate).isSame(initialValues?.startDate, "day") ||
      !moment(endDate).isSame(initialValues?.endDate, "day"));

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!isComplete || loading) return;
    onSubmit({
      name: name.trim(),
      startDate: moment(startDate).startOf("day"),
      endDate: moment(endDate).endOf("day"),
    });
  };

  return (
    <Box className="bg-white max-w-full mx-auto overflow-hidden gap-xl">
      <form onSubmit={handleSubmit}>
        <Stack className="gap-xl">
          <TextInput
            label="Session Name"
            placeholder="Enter name..."
            value={name}
            onChange={(e) => setName(e.currentTarget.value)}
            className="w-full"
          />
          <DatePickerInput
            label="Dates"
            placeholder="Select session dates"
            type="range"
            value={dateRange}
            onChange={setDateRange}
            valueFormat="MMM DD, YYYY"
            allowSingleDateInRange
          />
          {initialValues && datesChanged && (
            <Alert color="warning" title="Days off won't be updated">
              Changing the dates doesn&apos;t change or delete any saved days
              off, night schedules or freeplays, even those outside the new
              dates. Review them after saving.
            </Alert>
          )}
          {children}
          <Group className="justify-center gap-md">
            <Button
              color="neutral"
              onClick={() => modals.closeAll()}
              disabled={loading}
            >
              CANCEL
            </Button>
            <Button
              type="submit"
              color="green"
              loading={loading}
              disabled={!isComplete}
            >
              {submitLabel}
            </Button>
          </Group>
        </Stack>
      </form>
    </Box>
  );
}
