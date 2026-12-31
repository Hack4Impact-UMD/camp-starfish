import { NightDuty } from "@/features/scheduling/editing/nightDuties";
import {
  getAttendeeName,
  getAttendeesById,
} from "@/features/scheduling/generation/schedulingUtils";
import { isCounselorOffOnDate } from "@/features/scheduling/validation/validationUtils";
import {
  getNightSchedulePositionAbbreviation,
  getNightSchedulePositionFullName,
  NIGHT_SCHEDULE_POSITIONS,
} from "@/types/sessions/nightScheduleUtils";
import {
  Attendee,
  Bunk,
  DaysOffSchedule,
  NightSchedule,
} from "@/types/sessions/sessionTypes";
import { getBunkLabel, isEmptyBunk } from "@/types/sessions/sessionUtils";
import { UUIDV4 } from "@/types/utils/idTypes";
import { toRecord } from "@/utils/data/toRecord";
import { formatCalendarDay } from "@/utils/timeUtils";
import { objectKeys } from "@/utils/types/typeUtils";
import { Button, Paper, Table, Text, UnstyledButton } from "@mantine/core";
import { Moment } from "moment";
import { Fragment, useMemo } from "react";
import { MdEdit } from "react-icons/md";

export interface NightScheduleTableNight {
  date: Moment;
  /** Missing if the night hasn't been scheduled yet. */
  schedule?: NightSchedule;
  isUnsaved: boolean;
}

interface NightScheduleTableProps {
  /** Every night of the session, in order. */
  nights: NightScheduleTableNight[];
  attendees: Attendee[];
  bunks: Bunk[];
  daysOffSchedule: DaysOffSchedule;
  /** Leave out to make the table read-only. */
  editing?: {
    disabled: boolean;
    onEditDuty: (
      schedule: NightSchedule,
      bunkId: UUIDV4,
      duty: NightDuty,
    ) => void;
    /** Leave out to hide the buttons that generate one night. */
    onGenerateNight?: (date: Moment) => void;
  };
}

export default function NightScheduleTable(props: NightScheduleTableProps) {
  const { nights, attendees, bunks, daysOffSchedule, editing } = props;

  const attendeesById = useMemo(() => getAttendeesById(attendees), [attendees]);

  const bunksById: Record<UUIDV4, Bunk | undefined> = useMemo(
    () => toRecord(bunks, (bunk) => bunk.bunkId),
    [bunks],
  );

  // Bunks without staff still need coverage, and bunks that are empty or gone by now can still be in a schedule
  const bunkIds = useMemo(() => {
    const bunkNumOf = (bunkId: UUIDV4) =>
      bunksById[bunkId]?.bunkNum ?? Number.MAX_SAFE_INTEGER;
    return [
      ...new Set([
        ...bunks
          .filter((bunk) => !isEmptyBunk(bunk))
          .map((bunk) => bunk.bunkId),
        ...nights.flatMap(({ schedule }) =>
          schedule ? objectKeys(schedule.bunks) : [],
        ),
      ]),
    ].sort((a, b) => bunkNumOf(a) - bunkNumOf(b));
  }, [bunks, bunksById, nights]);

  const renderNames = (ids: number[]) =>
    ids.map((id, index) => (
      <span
        key={`${id}-${index}`}
        className={`block whitespace-nowrap ${attendeesById[id] ? "" : "text-error"}`}
      >
        {getAttendeeName(attendeesById, id)}
      </span>
    ));

  const renderAssignments = (
    schedule: NightSchedule,
    bunkId: UUIDV4,
    position: (typeof NIGHT_SCHEDULE_POSITIONS)[number],
  ) => {
    const names = renderNames(schedule.bunks[bunkId]?.[position] ?? []);
    if (!editing || position === "ROVER") return names;
    return (
      <UnstyledButton
        className="flex w-full items-center justify-between gap-xs text-sm"
        aria-label={`Edit ${getNightSchedulePositionFullName(position)} for ${getBunkLabel(bunksById[bunkId]).toLowerCase()} on ${schedule.date.format("dddd, MMMM D")}`}
        disabled={editing.disabled}
        onClick={() => editing.onEditDuty(schedule, bunkId, position)}
      >
        <span>{names}</span>
        <MdEdit className="shrink-0" size={14} />
      </UnstyledButton>
    );
  };

  return (
    <Paper withBorder radius="lg" shadow="xs" p="lg">
      <Table.ScrollContainer minWidth={0}>
        <Table withTableBorder withColumnBorders>
          <Table.Thead className="bg-gray-1">
            <Table.Tr>
              <Table.Th>Night</Table.Th>
              <Table.Th>Position</Table.Th>
              {bunkIds.map((bunkId) => (
                <Table.Th key={bunkId} className="whitespace-nowrap">
                  {getBunkLabel(bunksById[bunkId])}
                </Table.Th>
              ))}
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {nights.map(({ date, schedule, isUnsaved }, index) => {
              const nightCell = (
                <Table.Th
                  scope="rowgroup"
                  rowSpan={schedule ? NIGHT_SCHEDULE_POSITIONS.length + 1 : 1}
                  className="bg-gray-1 whitespace-nowrap align-top"
                >
                  <Text className="text-sm font-semibold">Day {index + 1}</Text>
                  <Text className="text-xs">
                    {date.format("ddd, MMM D, YYYY")}
                  </Text>
                  {isUnsaved && (
                    <Text className="text-xs italic text-warning">Unsaved</Text>
                  )}
                  {editing?.onGenerateNight && (
                    <Button
                      size="compact-xs"
                      variant="outline"
                      color="green"
                      aria-label={`Generate the night of ${date.format("dddd, MMMM D")}`}
                      disabled={editing.disabled}
                      onClick={() => editing.onGenerateNight?.(date)}
                    >
                      Generate
                    </Button>
                  )}
                </Table.Th>
              );

              if (!schedule) {
                return (
                  <Table.Tr key={formatCalendarDay(date)}>
                    {nightCell}
                    <Table.Td colSpan={bunkIds.length + 1}>
                      Not scheduled yet
                    </Table.Td>
                  </Table.Tr>
                );
              }

              return (
                <Fragment key={formatCalendarDay(date)}>
                  {NIGHT_SCHEDULE_POSITIONS.map((position, positionIndex) => (
                    <Table.Tr key={position}>
                      {positionIndex === 0 && nightCell}
                      <Table.Th
                        scope="row"
                        title={getNightSchedulePositionFullName(position)}
                      >
                        {getNightSchedulePositionAbbreviation(position)}
                      </Table.Th>
                      {bunkIds.map((bunkId) => (
                        <Table.Td key={bunkId}>
                          {renderAssignments(schedule, bunkId, position)}
                        </Table.Td>
                      ))}
                    </Table.Tr>
                  ))}
                  <Table.Tr>
                    <Table.Th scope="row" title="Day Off">
                      DO
                    </Table.Th>
                    {bunkIds.map((bunkId) => (
                      <Table.Td key={bunkId}>
                        {renderNames(
                          (bunksById[bunkId]?.counselorIds ?? []).filter((id) =>
                            isCounselorOffOnDate(id, date, daysOffSchedule),
                          ),
                        )}
                      </Table.Td>
                    ))}
                  </Table.Tr>
                </Fragment>
              );
            })}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
    </Paper>
  );
}
