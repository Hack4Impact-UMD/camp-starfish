import { SessionWeek } from "@/features/scheduling/generation/generateDaysOffSchedule";
import { bunkListQueryOptions } from "@/hooks/bunks/useBunkList";
import { getFullName } from "@/types/people/personUtils";
import { isStaffAttendee } from "@/types/sessions/sessionTypeGuards";
import { CounselorAttendee, DaysOffSchedule } from "@/types/sessions/sessionTypes";
import { toRecord } from "@/utils/data/toRecord";
import { Checkbox, Paper, Table } from "@mantine/core";
import { useSuspenseInfiniteQuery } from "@tanstack/react-query";
import { Moment } from "moment";

interface DaysOffTableProps {
  schedule: DaysOffSchedule;
  counselors: CounselorAttendee[];
  weeks: SessionWeek[];
  disabled: boolean;
  onToggle: (counselorId: number, day: Moment) => void;
}

export default function DaysOffTable(props: DaysOffTableProps) {
  const { schedule, counselors, weeks, disabled, onToggle } = props;

  const days = weeks.flatMap((week) => week.days);
  const isOff = (counselorId: number, day: Moment) =>
    (schedule.daysOffByCounselorId[counselorId] ?? []).some((dayOff) =>
      dayOff.isSame(day, "day"),
    );

  // @ts-expect-error - sessionId will never be undefined
  const bunksQuery = useSuspenseInfiniteQuery(bunkListQueryOptions(schedule.sessionId));
  const bunks = bunksQuery.data;
  const bunksById = toRecord(bunks, bunk => bunk.bunkId);

  return (
    <Paper withBorder radius="lg" shadow="xs" p="lg">
      <Table.ScrollContainer minWidth={0}>
        <Table withTableBorder withColumnBorders highlightOnHover>
          <Table.Thead className="bg-gray-1">
            <Table.Tr>
              <Table.Th rowSpan={2}>Counselor</Table.Th>
              <Table.Th rowSpan={2}>Bunk</Table.Th>
              {weeks.map((week) => (
                <Table.Th
                  key={week.days[0].format("YYYY-MM-DD")}
                  colSpan={week.days.length}
                  className="text-center"
                >
                  {week.isPartial ? "Partial week" : "Week"}
                </Table.Th>
              ))}
              <Table.Th rowSpan={2}>Total</Table.Th>
            </Table.Tr>
            <Table.Tr>
              {days.map((day) => (
                <Table.Th
                  key={day.format("YYYY-MM-DD")}
                  className="text-center whitespace-nowrap"
                >
                  {day.format("ddd")}
                  <br />
                  {day.format("M/D")}
                </Table.Th>
              ))}
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {counselors.map((counselor) => {
              const { attendeeId } = counselor;
              const name = getFullName(counselor.snapshot.name);
              return (
                <Table.Tr key={attendeeId}>
                  <Table.Th scope="row" className="whitespace-nowrap">
                    {name}
                  </Table.Th>
                  <Table.Td>
                    {isStaffAttendee(counselor) ? bunksById[counselor.bunkId].bunkNum : "Admin"}
                  </Table.Td>
                  {days.map((day) => (
                    <Table.Td key={day.format("YYYY-MM-DD")}>
                      <Checkbox
                        className="flex justify-center"
                        aria-label={`${name} off on ${day.format("dddd, MMMM D")}`}
                        checked={isOff(attendeeId, day)}
                        disabled={disabled}
                        onChange={() => onToggle(attendeeId, day)}
                      />
                    </Table.Td>
                  ))}
                  <Table.Td className="text-center">
                    {(schedule.daysOffByCounselorId[attendeeId] ?? []).length}
                  </Table.Td>
                </Table.Tr>
              );
            })}
          </Table.Tbody>
          <Table.Tfoot>
            <Table.Tr>
              <Table.Th colSpan={2}>Counselors off</Table.Th>
              {days.map((day) => (
                <Table.Th key={day.format("YYYY-MM-DD")} className="text-center">
                  {counselors.filter(({ attendeeId }) => isOff(attendeeId, day)).length}
                </Table.Th>
              ))}
              <Table.Th />
            </Table.Tr>
          </Table.Tfoot>
        </Table>
      </Table.ScrollContainer>
    </Paper>
  );
}
