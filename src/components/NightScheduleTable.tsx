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
import { isEmptyBunk } from "@/types/sessions/sessionUtils";
import { objectKeysAsNumbers } from "@/utils/stringUtils";
import { formatCalendarDay } from "@/utils/timeUtils";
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
      bunkNum: number,
      duty: NightDuty,
    ) => void;
    /** Leave out to hide the buttons that generate one night. */
    onGenerateNight?: (date: Moment) => void;
  };
}

export default function NightScheduleTable(props: NightScheduleTableProps) {
  const { nights, attendees, bunks, daysOffSchedule, editing } = props;

  const attendeesById = useMemo(() => getAttendeesById(attendees), [attendees]);

  // Bunks without staff still need coverage, and bunks that are empty by now can still be in a schedule
  const bunkNums = useMemo(
    () =>
      [
        ...new Set([
          ...bunks
            .filter((bunk) => !isEmptyBunk(bunk))
            .map((bunk) => bunk.bunkNum),
          ...nights.flatMap(({ schedule }) =>
            schedule ? objectKeysAsNumbers(schedule.bunks) : [],
          ),
        ]),
      ].sort((a, b) => a - b),
    [bunks, nights],
  );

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
    bunkNum: number,
    position: (typeof NIGHT_SCHEDULE_POSITIONS)[number],
  ) => {
    const names = renderNames(schedule.bunks[bunkNum]?.[position] ?? []);
    if (!editing || position === "ROVER") return names;
    return (
      <UnstyledButton
        className="flex w-full items-center justify-between gap-xs text-sm"
        aria-label={`Edit ${getNightSchedulePositionFullName(position)} for bunk ${bunkNum} on ${schedule.date.format("dddd, MMMM D")}`}
        disabled={editing.disabled}
        onClick={() => editing.onEditDuty(schedule, bunkNum, position)}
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
              {bunkNums.map((bunkNum) => (
                <Table.Th key={bunkNum} className="whitespace-nowrap">
                  Bunk {bunkNum}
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
                    <Table.Td colSpan={bunkNums.length + 1}>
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
                      {bunkNums.map((bunkNum) => (
                        <Table.Td key={bunkNum}>
                          {renderAssignments(schedule, bunkNum, position)}
                        </Table.Td>
                      ))}
                    </Table.Tr>
                  ))}
                  <Table.Tr>
                    <Table.Th scope="row" title="Day Off">
                      DO
                    </Table.Th>
                    {bunkNums.map((bunkNum) => (
                      <Table.Td key={bunkNum}>
                        {renderNames(
                          (
                            bunks.find((bunk) => bunk.bunkNum === bunkNum)
                              ?.counselorIds ?? []
                          ).filter((id) =>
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
