import { flexRender } from "@tanstack/react-table";
import { Fragment, useCallback, useMemo, useState } from "react";
import {
  Attendee,
  AttendeeRole,
} from "@/types/sessions/sessionTypes";
import {
  Alert,
  Button,
  Flex,
  Paper,
  Radio,
  Select,
  ScrollArea,
  Table,
  TextInput,
  Group,
  Text,
  ActionIcon,
  Tooltip,
} from "@mantine/core";
import useAttendeeList from "@/hooks/attendees/useAttendeeList";
import { AttendeesTableCell } from "./AttendeesTableCell";
import AttendeeRowActions from "./AttendeeRowActions";
import {
  getCoreRowModel,
  getFilteredRowModel,
  getSortedRowModel,
  useReactTable,
  ColumnDef,
  getPaginationRowModel,
} from "@tanstack/react-table";
import { MdBed, MdPersonAdd, MdSearch } from "react-icons/md";
import LoadingPage from "@/app/loading";
import useDaysOffSchedule from "@/hooks/daysOffSchedules/useDaysOffSchedule";
import useSession from "@/hooks/sessions/useSession";
import openAddAttendeesModal from "@/components/AddAttendeesModal/AddAttendeesModal";
import openAddBunkModal from "@/features/sessions/attendees/components/AddBunkModal";
import useBunkList from "@/hooks/bunks/useBunkList";
import { programAreaListQueryOptions } from "@/hooks/programAreas/useProgramAreaList";
import { useInfiniteQuery } from "@tanstack/react-query";
import useNotifications from "@/features/notifications/useNotifications";
import { ATTENDEE_ROLES, getPluralRole } from "@/types/people/personUtils";
import useSetProgramCounselorArea from "@/features/sessions/attendees/hooks/useSetProgramCounselorArea";
import TablePagination from "@/components/TablePagination";
import { toNormalCase } from "@/utils/stringUtils";
import { useAuth } from "@/features/auth/useAuth";

const DEFAULT_ROLE: AttendeeRole = "CAMPER";

type AttendeesTableProps = {
  sessionId: string;
};
export default function AttendeesTable({
  sessionId,
}: AttendeesTableProps) {
  const {
    data: attendeeData,
    isPending,
    isError,
    isFetching,
    refetch,
  } = useAttendeeList(sessionId);
  const daysOffScheduleQuery = useDaysOffSchedule(sessionId);
  const sessionQuery = useSession(sessionId);
  const programAreasQuery = useInfiniteQuery(
    programAreaListQueryOptions({
      where: [{ fieldPath: "isDeleted", operation: "==", value: false }],
    }),
  );

  const { mutate: setProgramCounselorArea } = useSetProgramCounselorArea();
  const { error: notifyError } = useNotifications();
  // Only ADMINs can change attendees (enforced by firestore.rules); everyone else gets a view-only directory
  const { role } = useAuth();
  const canEdit = role === "ADMIN";
  const { data: bunks } = useBunkList(sessionId, {}, canEdit);

  const [selectedRole, setSelectedRole] = useState<AttendeeRole>(DEFAULT_ROLE);
  const [sortNameOption, setSortNameOption] = useState<string | null>(null);

  // table filter/pagination options
  const [globalFilter, setGlobalFilter] = useState("");
  const [pagination, setPagination] = useState({ pageIndex: 0, pageSize: 10 });

  const data: Attendee[] = useMemo(() => {
    if (!attendeeData) return [];

    const attendeeArr = attendeeData.filter((a) => a.role === selectedRole);

    if (sortNameOption) {
      attendeeArr.sort((a, b) => {
        const aFirst = a.snapshot.name.firstName.toLowerCase();
        const bFirst = b.snapshot.name.firstName.toLowerCase();
        const aLast = a.snapshot.name.lastName.toLowerCase();
        const bLast = b.snapshot.name.lastName.toLowerCase();

        switch (sortNameOption) {
          case "firstNameAZ":
            return aFirst.localeCompare(bFirst);
          case "firstNameZA":
            return bFirst.localeCompare(aFirst);
          case "lastNameAZ":
            return aLast.localeCompare(bLast);
          case "lastNameZA":
            return bLast.localeCompare(aLast);
          default:
            return 0;
        }
      });
    }

    return attendeeArr;
  }, [attendeeData, selectedRole, sortNameOption]);

  const getNameFromId = useCallback(
    (id: number) => {
      const person = attendeeData?.find((a) => a.attendeeId === id);
      if (!person) return null;
      return `${person.snapshot.name.firstName} ${person.snapshot.name.lastName[0]}.`;
    },
    [attendeeData],
  );

  const programAreas = programAreasQuery.data;
  const getProgramAreaName = useCallback(
    (areaId: string) =>
      programAreas?.find((area) => area.id === areaId)?.name ??
      (programAreas ? "Unknown area" : "Loading..."),
    [programAreas],
  );

  const sessionStartDate = sessionQuery.data?.startDate;
  const daysOffByCounselorId = daysOffScheduleQuery.data?.daysOffByCounselorId;

  const columns = useMemo<ColumnDef<Attendee>[]>(() => {
    const render = (v: unknown) => (
      <AttendeesTableCell data={v != null ? String(v) : "N/A"} />
    );

    const renderIdListAsNames = (ids: number[]) => {
      if (!ids || ids.length === 0) return render("N/A");

      const names = ids.map((id) => getNameFromId(id)).filter(Boolean);

      return render(names.length ? names.join(", ") : "N/A");
    };

    const nameColumns: ColumnDef<Attendee>[] = [
      {
        accessorFn: (row) => row.snapshot.name.firstName,
        header: "FIRST NAME",
        cell: (info) => render(info.getValue()),
      },
      {
        accessorFn: (row) => row.snapshot.name.lastName,
        header: "LAST NAME",
        cell: (info) => render(info.getValue()),
      },
    ];
    const bunkColumn: ColumnDef<Attendee> = {
      accessorKey: "bunk",
      header: "BUNK",
      cell: (info) => render(info.getValue()),
    };
    const genderColumn: ColumnDef<Attendee> = {
      accessorFn: (row) => row.snapshot.gender,
      header: "GENDER",
      cell: (info) => render(info.getValue()),
    };
    const nonoListColumn: ColumnDef<Attendee> = {
      accessorFn: (row) => row.snapshot.nonoList,
      header: "NO-NO LIST",
      cell: (info) => renderIdListAsNames(info.getValue<number[]>()),
    };
    const yesyesListColumn: ColumnDef<Attendee> = {
      accessorFn: (row) =>
        row.role === "CAMPER" ? [] : row.snapshot.yesyesList,
      header: "YES-YES LIST",
      cell: (info) => renderIdListAsNames(info.getValue<number[]>()),
    };
    const daysOffColumn: ColumnDef<Attendee> = {
      accessorFn: (row) =>
        daysOffByCounselorId?.[row.attendeeId]
          ?.map((day) => day.format("MM-DD-YYYY"))
          .join(", ") || "N/A",
      header: "DAYS OFF",
      // Lines break between dates, not at the hyphens inside them
      cell: (info) => (
        <AttendeesTableCell
          data={info
            .getValue<string>()
            .split(", ")
            .map((day, index, days) => (
              <Fragment key={day}>
                <span className="whitespace-nowrap">
                  {day}
                  {index < days.length - 1 && ","}
                </span>{" "}
              </Fragment>
            ))}
        />
      ),
    };
    const actionsColumns: ColumnDef<Attendee>[] = canEdit
      ? [
          {
            id: "actions",
            header: "ACTIONS",
            cell: (info) => (
              <AttendeeRowActions
                attendee={info.row.original}
                attendees={attendeeData ?? []}
              />
            ),
          },
        ]
      : [];

    switch (selectedRole) {
      case "CAMPER":
        return [
          ...nameColumns,
          {
            accessorKey: "ageGroup",
            header: "AGE GROUP",
            cell: (info) => render(info.getValue()),
          },
          bunkColumn,
          genderColumn,
          nonoListColumn,
          {
            accessorFn: (row) =>
              sessionStartDate?.diff(row.snapshot.dateOfBirth, "years"),
            header: "AGE AT SESSION START",
            cell: (info) => render(info.getValue()),
          },
          {
            accessorKey: "level",
            header: "SWIM LEVEL",
            cell: (info) => render(info.getValue()),
          },
          ...actionsColumns,
        ];
      case "STAFF":
        return [
          ...nameColumns,
          bunkColumn,
          genderColumn,
          nonoListColumn,
          yesyesListColumn,
          {
            // The area's name, so that's what search matches
            accessorFn: (row) => {
              if (row.role !== "STAFF" || !row.programCounselorFor) return "N/A";
              return getProgramAreaName(row.programCounselorFor);
            },
            header: "PROGRAM COUNSELOR",
            cell: (info) => {
              const { original: attendee } = info.row;
              if (!canEdit || attendee.role !== "STAFF") {
                return render(info.getValue());
              }
              const areaId = attendee.programCounselorFor ?? null;
              const options = (programAreas ?? []).map((area) => ({
                value: area.id,
                label: area.name,
              }));
              // Keep showing an assigned area that can no longer be picked (e.g. it was deleted)
              if (areaId && !options.some((option) => option.value === areaId)) {
                options.push({
                  value: areaId,
                  label: getProgramAreaName(areaId),
                });
              }
              return (
                <Select
                  aria-label="Program area"
                  value={areaId}
                  data={options}
                  placeholder="N/A"
                  clearable
                  onChange={(programAreaId) =>
                    setProgramCounselorArea(
                      {
                        sessionId,
                        stafferId: attendee.attendeeId,
                        programAreaId,
                      },
                      {
                        onError: (error) =>
                          notifyError(
                            error.message,
                            "Failed to update program counselor",
                          ),
                      },
                    )
                  }
                />
              );
            },
          },
          {
            accessorFn: (row) =>
              row.role === "STAFF" && row.isLeadBunkCounselor ? "Yes" : "No",
            header: "LEAD BUNK COUNSELOR",
            cell: (info) => render(info.getValue()),
          },
          daysOffColumn,
          ...actionsColumns,
        ];
      case "ADMIN":
        return [
          ...nameColumns,
          genderColumn,
          nonoListColumn,
          yesyesListColumn,
          daysOffColumn,
          ...actionsColumns,
        ];
    }
  }, [
    selectedRole,
    attendeeData,
    getNameFromId,
    daysOffByCounselorId,
    sessionStartDate,
    programAreas,
    getProgramAreaName,
    sessionId,
    setProgramCounselorArea,
    notifyError,
    canEdit,
  ]);

  const table = useReactTable({
    data,
    columns,
    state: {
      globalFilter,
      pagination,
      columnVisibility: {
        "AGE AT SESSION START": sessionQuery.isSuccess,
      },
    },
    onGlobalFilterChange: setGlobalFilter,
    getCoreRowModel: getCoreRowModel(),
    onPaginationChange: setPagination,
    getFilteredRowModel: getFilteredRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    // Would jump back to the first page whenever attendees refetch, e.g. after editing one. Filters reset the page themselves.
    autoResetPageIndex: false,
  });

  const resetPage = () => setPagination((prev) => ({ ...prev, pageIndex: 0 }));

  // The last page can disappear when attendees are removed
  const pageCount = Math.max(table.getPageCount(), 1);
  if (pagination.pageIndex >= pageCount) {
    setPagination((prev) => ({ ...prev, pageIndex: pageCount - 1 }));
  }

  const handleClearFilters = () => {
    setSelectedRole(DEFAULT_ROLE);
    setSortNameOption(null);
    setGlobalFilter("");
    resetPage();
  };

  const filtersActive =
    selectedRole !== DEFAULT_ROLE || !!sortNameOption || !!globalFilter;

  if (isPending) {
    return <LoadingPage />;
  }

  // A failed refetch keeps showing the attendees already loaded
  if (isError && !attendeeData) {
    return (
      <Alert
        color="error"
        title="Failed to load attendees"
        className="w-full"
      >
        <div className="flex flex-col items-start gap-sm">
          <Text>Check your connection and try again.</Text>
          <Button onClick={() => refetch()} loading={isFetching}>
            Try Again
          </Button>
        </div>
      </Alert>
    );
  }

  const detailsFailedToLoad =
    sessionQuery.isError ||
    daysOffScheduleQuery.isError ||
    programAreasQuery.isError;
  const rows = table.getRowModel().rows;

  return (
    <Paper
      withBorder
      radius="lg"
      shadow="xs"
      p="lg"
      className="w-full min-w-0"
    >
      <Flex justify="space-between" align="center" gap="md" mb="lg">
        <Group gap="lg" wrap="wrap">
          <TextInput
            placeholder="Search attendees..."
            value={globalFilter}
            onChange={(e) => {
              setGlobalFilter(e.target.value);
              resetPage();
            }}
            leftSection={<MdSearch size={16} />}
            w={280}
          />
          <Radio.Group
            value={selectedRole}
            onChange={(value) => {
              setSelectedRole(value);
              resetPage();
            }}
            name="role-group"
            aria-label="Filter by role"
          >
            <Group gap="md">
              {ATTENDEE_ROLES.map((role) => (
                <Radio key={role} value={role} label={toNormalCase(role)} />
              ))}
            </Group>
          </Radio.Group>
          <Select
            aria-label="Sort by"
            value={sortNameOption}
            onChange={(v) => {
              setSortNameOption(v);
              resetPage();
            }}
            placeholder="Sort by"
            data={[
              { value: "firstNameAZ", label: "First Name (A → Z)" },
              { value: "firstNameZA", label: "First Name (Z → A)" },
              { value: "lastNameAZ", label: "Last Name (A → Z)" },
              { value: "lastNameZA", label: "Last Name (Z → A)" },
            ]}
          />
          {filtersActive && (
            <Button color="red" variant="light" onClick={handleClearFilters}>
              Clear
            </Button>
          )}
        </Group>
        {canEdit && (
          <Group gap="xs" wrap="nowrap">
            <Tooltip label="Add Bunk">
              <ActionIcon
                color="aqua"
                aria-label="Add Bunk"
                disabled={!bunks}
                onClick={() => bunks && openAddBunkModal({ sessionId, bunks })}
              >
                <MdBed size={30} />
              </ActionIcon>
            </Tooltip>
            <Tooltip label="Add Attendees">
              <ActionIcon
                color="aqua"
                aria-label="Add Attendees"
                onClick={() => openAddAttendeesModal(sessionId)}
              >
                <MdPersonAdd size={30} />
              </ActionIcon>
            </Tooltip>
          </Group>
        )}
      </Flex>

      {detailsFailedToLoad && (
        <Alert color="warning" mb="md">
          Some attendee details couldn&apos;t be loaded, so parts of this table
          may be missing. Refresh the page to try again.
        </Alert>
      )}

      <ScrollArea>
        <Table
          highlightOnHover
          withTableBorder
          withColumnBorders
          verticalSpacing="sm"
          className="[&_td]:text-center [&_th]:text-center"
        >
          <Table.Thead className="bg-gray-1">
            {table.getHeaderGroups().map((hg) => (
              <Table.Tr key={hg.id}>
                {hg.headers.map((header) => (
                  <Table.Th key={header.id}>
                    <Text size="sm" fw={600}>
                      {flexRender(
                        header.column.columnDef.header,
                        header.getContext(),
                      )}
                    </Text>
                  </Table.Th>
                ))}
              </Table.Tr>
            ))}
          </Table.Thead>
          <Table.Tbody>
            {rows.length === 0 && (
              <Table.Tr>
                <Table.Td
                  colSpan={table.getVisibleLeafColumns().length}
                  className="p-8"
                >
                  <Text c="dimmed">
                    {globalFilter
                      ? `No ${getPluralRole(selectedRole).toLowerCase()} match your search.`
                      : `No ${getPluralRole(selectedRole).toLowerCase()} in this session yet.`}
                  </Text>
                </Table.Td>
              </Table.Tr>
            )}
            {rows.map((row) => (
              <Table.Tr key={row.id}>
                {row.getVisibleCells().map((cell) => (
                  <Table.Td
                    key={cell.id}
                    className="whitespace-normal wrap-break-word"
                  >
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </Table.Td>
                ))}
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </ScrollArea>

      <TablePagination table={table} />
    </Paper>
  );
}
