import { useCallback, useMemo } from "react";
import { Table, Text } from "@mantine/core";
import {
  useReactTable,
  getCoreRowModel,
  ColumnDef,
  flexRender,
} from "@tanstack/react-table";
import {
  NightSchedule,
  Attendee,
  NightSchedulePosition,
  Session,
  DaysOffSchedule,
  Bunk,
  StaffAttendee,
} from "@/types/sessions/sessionTypes";
import { getFullName } from "@/types/people/personUtils";
import moment, { Moment } from "moment";
import useAttendeeList from "@/hooks/attendees/useAttendeeList";
import useNightScheduleList from "@/hooks/nightSchedules/useNightScheduleList";
import {
  getAttendeesById,
  groupAttendeesByBunk,
} from "@/features/scheduling/generation/schedulingUtils";
import LoadingPage from "@/app/loading";
import {
  getNightSchedulePositionAbbreviation,
  NIGHT_SCHEDULE_POSITIONS,
} from "@/types/sessions/nightScheduleUtils";
import useSession from "@/hooks/sessions/useSession";
import { getDayNumOfSession } from "@/types/sessions/sessionUtils";
import useDaysOffSchedule from "@/hooks/daysOffSchedules/useDaysOffSchedule";
import { UUIDV4 } from "@/types/utils/idTypes";
import useBunkList from "@/hooks/bunks/useBunkList";
import { toRecord } from "@/utils/data/toRecord";
import { isStaffAttendee } from "@/types/sessions/sessionTypeGuards";

interface NightScheduleTableProps {
  sessionId: string;
}

type NightScheduleTablePosition = NightSchedulePosition | "DAY OFF";

function getNightScheduleTablePositionAbbreviation(
  position: NightScheduleTablePosition,
): string {
  if (position === "DAY OFF") {
    return "DO";
  }
  return getNightSchedulePositionAbbreviation(position);
}

export default function NightScheduleTable(props: NightScheduleTableProps) {
  const { sessionId } = props;

  const { data: daysOffSchedule, status: daysOffScheduleStatus } =
    useDaysOffSchedule(sessionId);
  const { data: session, status: sessionStatus } = useSession(sessionId);
  const { data: attendees, status: attendeesStatus } =
    useAttendeeList(sessionId);
  const { data: nightShifts, status: nightShiftsStatus } =
    useNightScheduleList(sessionId);
  const { data: bunks, status: bunksStatus } = useBunkList(sessionId);

  if (
    daysOffScheduleStatus === "error" ||
    sessionStatus === "error" ||
    attendeesStatus === "error" ||
    nightShiftsStatus === "error" ||
    bunksStatus === "error"
  ) {
    return <p>Error loading session data</p>;
  } else if (
    daysOffScheduleStatus === "pending" ||
    sessionStatus === "pending" ||
    attendeesStatus === "pending" ||
    nightShiftsStatus === "pending" ||
    bunksStatus === "pending"
  ) {
    return <LoadingPage />;
  }

  return (
    <NightScheduleTableContent
      daysOffSchedule={daysOffSchedule}
      session={session}
      attendees={attendees}
      nightShifts={nightShifts.docs}
      bunks={bunks}
    />
  );
}

interface NightScheduleTableContentProps {
  daysOffSchedule: DaysOffSchedule;
  session: Session;
  attendees: Attendee[];
  nightShifts: NightSchedule[];
  bunks: Bunk[];
}

interface NightScheduleTableRow {
  date: Moment;
  position: NightScheduleTablePosition;
  bunks: Record<UUIDV4, StaffAttendee[]>;
}

function NightScheduleTableContent(props: NightScheduleTableContentProps) {
  const { daysOffSchedule, session, attendees, nightShifts, bunks } = props;

  const { attendeesById, staffByBunk } = useMemo(() => {
    const staff = attendees.filter((att: Attendee) => att.role === "STAFF");
    const attendeesById = getAttendeesById(attendees);
    const staffByBunk = groupAttendeesByBunk(staff);
    return { attendeesById, staffByBunk };
  }, [attendees]);

  const getStaffForPosition = useCallback(
    (
      nightShift: NightSchedule,
      bunkId: UUIDV4,
      position: NightScheduleTablePosition,
    ): StaffAttendee[] => {
      const bunkData = nightShift.bunks[bunkId];
      const toAttendees = (ids: number[]) => ids.map((id) => attendeesById[id]).filter((attendee) => attendee !== undefined && isStaffAttendee(attendee));

      const date = nightShift.date;

      switch (position) {
        case "NIGHT-BUNK-DUTY": {
          return toAttendees(bunkData["NIGHT-BUNK-DUTY"]);
        }
        case "COUNSELOR-ON-DUTY": {
          return toAttendees(bunkData["COUNSELOR-ON-DUTY"]);
        }
        case "DAY OFF": {
          const staffInBunk: number[] = Array.from(
            staffByBunk[bunkId].map((att) => att.attendeeId) || [],
          );
          const staffOff = staffInBunk.filter((staffId: number) => {
            return daysOffSchedule.daysOffByCounselorId[staffId]?.some(
              (dayOff) => dayOff.isSame(date, "day"),
            );
          });
          return toAttendees(staffOff);
        }
        case "ROVER": {
          const allStaffInBunk: number[] = Array.from(
            staffByBunk[bunkId].map((att) => att.attendeeId) || [],
          );
          const assignedStaff = new Set([
            ...bunkData["NIGHT-BUNK-DUTY"],
            ...bunkData["COUNSELOR-ON-DUTY"],
          ]);

          const roverStaff = allStaffInBunk.filter((staffId: number) => {
            if (assignedStaff.has(staffId)) return false;
            if (
              daysOffSchedule.daysOffByCounselorId[staffId]?.some((dayOff) =>
                dayOff.isSame(date, "day"),
              )
            )
              return false;
            return true;
          });

          return toAttendees(roverStaff);
        }
        default:
          return [];
      }
    },
    [staffByBunk, attendeesById, daysOffSchedule.daysOffByCounselorId],
  );

  const data: NightScheduleTableRow[] = useMemo(() => {
    const rows: NightScheduleTableRow[] = [];
    nightShifts.forEach((nightShift: NightSchedule) => {
      NIGHT_SCHEDULE_POSITIONS.forEach((position: NightSchedulePosition) => {
        const row: NightScheduleTableRow = {
          date: nightShift.date,
          position: position,
          bunks: Object.fromEntries(bunks.map((bunk) =>
            [bunk.bunkId, getStaffForPosition(nightShift, bunk.bunkId, position)],
          )),
        };
        rows.push(row);
      });
    });
    return rows;
  }, [nightShifts, bunks, getStaffForPosition]);

  const columns = useMemo<ColumnDef<NightScheduleTableRow>[]>(() => {
    const cols: ColumnDef<NightScheduleTableRow>[] = [
      {
        accessorKey: "day",
        header: "DAY",
        size: 120,
        cell: ({ row }) => (
          <div>
            <Text className="text-sm font-semibold">
              Day{" "}
              {getDayNumOfSession(
                row.original.date.format("YYYY-MM-DD"),
                session,
              )}
            </Text>
            <Text className="text-xs font-semibold text-gray-6">
              {moment(row.original.date).format("MMM D, YYYY")}
            </Text>
          </div>
        ),
      },
      {
        accessorFn: (row) =>
          getNightScheduleTablePositionAbbreviation(row.position),
        header: "POSITION",
        size: 100,
      },
    ];

    bunks.forEach((bunk: Bunk) => {
      cols.push({
        accessorFn: (row: NightScheduleTableRow) =>
          row.bunks[bunk.bunkId] &&
          row.bunks[bunk.bunkId]
            .map((staff) => getFullName(staff.snapshot.name))
            .join(", "),
        header: `BUNK ${bunk.bunkNum}`,
      });
    });

    return cols;
  }, [session, bunks]);

  const table = useReactTable({
    columns,
    data,
    getCoreRowModel: getCoreRowModel(),
  });

  return (
    <Table
      striped
      highlightOnHover
      withTableBorder
      withColumnBorders
      className="border-collapse"
    >
      <Table.Thead>
        {table.getHeaderGroups().map((headerGroup) => (
          <Table.Tr key={headerGroup.id}>
            {headerGroup.headers.map((header) => (
              <Table.Th
                key={header.id}
                className="text-center bg-gray-200 py-3 px-2 border border-gray-300 font-semibold"
              >
                {flexRender(
                  header.column.columnDef.header,
                  header.getContext(),
                )}
              </Table.Th>
            ))}
          </Table.Tr>
        ))}
      </Table.Thead>
      <Table.Tbody>
        {table.getRowModel().rows.map((row) => {
          const isFirstPositionInDay =
            row.original.position === "COUNSELOR-ON-DUTY";

          return (
            <Table.Tr key={row.id}>
              {row.getVisibleCells().map((cell, cellIndex) => {
                if (cellIndex === 0) {
                  if (!isFirstPositionInDay) {
                    return null;
                  }
                  return (
                    <Table.Td
                      key={cell.id}
                      rowSpan={NIGHT_SCHEDULE_POSITIONS.length}
                      className="text-center align-middle font-semibold bg-gray-200 border border-gray-300"
                    >
                      {flexRender(
                        cell.column.columnDef.cell,
                        cell.getContext(),
                      )}
                    </Table.Td>
                  );
                }

                if (cellIndex === 1) {
                  return (
                    <Table.Td
                      key={cell.id}
                      className="text-center font-medium border border-gray-300"
                    >
                      {flexRender(
                        cell.column.columnDef.cell,
                        cell.getContext(),
                      )}
                    </Table.Td>
                  );
                }

                return (
                  <Table.Td
                    key={cell.id}
                    className="text-center border border-gray-300 overflow-hidden text-ellipsis whitespace-nowrap"
                  >
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </Table.Td>
                );
              })}
            </Table.Tr>
          );
        })}
      </Table.Tbody>
    </Table>
  );
}
