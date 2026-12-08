import { flexRender } from "@tanstack/react-table";
import { useCallback, useMemo, useState } from "react";
import {
  Attendee,
  AttendeeRole,
  StaffAttendee,
} from "@/types/sessions/sessionTypes";
import {
  Button,
  Container,
  Flex,
  Radio,
  Select,
  ScrollArea,
  Table,
  TextInput,
  Group,
  Text,
  Title,
  ActionIcon,
  Tooltip,
} from "@mantine/core";
import useAttendeeList from "@/hooks/attendees/useAttendeeList";
import { DirectoryTableCell } from "./DirectoryTableCell";
import moment from "moment";
import {
  getCoreRowModel,
  getFilteredRowModel,
  getSortedRowModel,
  useReactTable,
  ColumnDef,
  getPaginationRowModel,
} from "@tanstack/react-table";
import { MdPersonAdd, MdSearch } from "react-icons/md";
import LoadingPage from "@/app/loading";
import useDaysOffSchedule from "@/hooks/daysOffSchedules/useDaysOffSchedule";
import useSession from "@/hooks/sessions/useSession";
import openAddAttendeesModal from "@/components/AddAttendeesModal/AddAttendeesModal";
import { programAreaListQueryOptions } from "@/hooks/programAreas/useProgramAreaList";
import { useInfiniteQuery } from "@tanstack/react-query";
import useSetProgramCounselorArea from "@/features/sessions/attendees/hooks/useSetProgramCounselorArea";
import PageContainer from "@/components/PageContainer";
import { useAuth } from "@/features/auth/useAuth";

type LargeDirectoryBlockProps = {
  sessionId: string;
};
export default function DirectoryTableView({
  sessionId,
}: LargeDirectoryBlockProps) {
  const { data: attendeeData, isLoading, isError } = useAttendeeList(sessionId);
  const daysOffScheduleQuery = useDaysOffSchedule(sessionId);
  const sessionQuery = useSession(sessionId);
  const programAreasQuery = useInfiniteQuery(
    programAreaListQueryOptions({
      where: [{ fieldPath: "isDeleted", operation: "==", value: false }],
    }),
  );

  const setProgramCounselorAreaMutation = useSetProgramCounselorArea();
  // Only ADMINs can change attendees (enforced by firestore.rules); everyone else gets a view-only directory
  const { role } = useAuth();
  const canEdit = role === "ADMIN";

  const [selectedRole, setSelectedRole] = useState<AttendeeRole>("CAMPER");
  const [sortNameOption, setSortNameOption] = useState<string | null>(null);

  // table filter/pagination options
  const [globalFilter, setGlobalFilter] = useState("");
  const [pagination, setPagination] = useState({ pageIndex: 0, pageSize: 10 });

  const data: Attendee[] = useMemo(() => {
    if (!attendeeData) return [];

    let attendeeArr = [...attendeeData];

    if (selectedRole) {
      attendeeArr = attendeeArr.filter((a) => a.role === selectedRole);
    }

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

  const columns = useMemo<ColumnDef<Attendee>[]>(() => {
    const render = (v: unknown) => (
      <DirectoryTableCell data={v != null ? String(v) : "N/A"} />
    );

    const renderIdListAsNames = (ids: number[]) => {
      if (!ids || ids.length === 0) return render("N/A");

      const names = ids.map((id) => getNameFromId(id)).filter(Boolean);

      return render(names.length ? names.join(", ") : "N/A");
    };

    if (selectedRole === "CAMPER") {
      return [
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
        {
          accessorKey: "ageGroup",
          header: "AGE GROUP",
          cell: (info) => render(info.getValue()),
        },
        {
          accessorKey: "bunk",
          header: "BUNK",
          cell: (info) => render(info.getValue()),
        },
        {
          accessorKey: "health",
          header: "HEALTH",
          cell: (info) => render(info.getValue()),
        },
        {
          accessorKey: "gender",
          header: "GENDER",
          cell: (info) => render(info.getValue()),
        },
        {
          accessorKey: "nonoList",
          header: "NO-NO LIST",
          cell: (info) => renderIdListAsNames(info.getValue<number[]>()),
        },
        {
          accessorFn: (row) =>
            sessionQuery.data?.startDate.diff(
              row.snapshot.dateOfBirth,
              "years",
            ),
          header: "AGE AT SESSION START",
          cell: (info) => render(info.getValue()),
        },
        {
          accessorKey: "level",
          header: "SWIM LEVEL",
          cell: (info) => render(info.getValue()),
        },
      ];
    }

    if (selectedRole === "STAFF") {
      return [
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
        {
          accessorKey: "bunk",
          header: "BUNK",
          cell: (info) => render(info.getValue()),
        },
        {
          accessorKey: "gender",
          header: "GENDER",
          cell: (info) => render(info.getValue()),
        },
        {
          accessorKey: "nonoList",
          header: "NO-NO LIST",
          cell: (info) => renderIdListAsNames(info.getValue<number[]>()),
        },
        {
          accessorKey: "yesyesList",
          header: "YES-YES LIST",
          cell: (info) => renderIdListAsNames(info.getValue<number[]>()),
        },
        {
          accessorFn: (row) =>
            (row as StaffAttendee).programCounselorFor ?? "N/A",
          header: "Program Counselor",
          cell: (info) => (
            <Select
              value={info.getValue() as string | null}
              data={programAreasQuery.data?.map((area) => area.id)}
              placeholder="N/A"
              readOnly={!canEdit}
              onChange={(val) =>
                setProgramCounselorAreaMutation.mutate({
                  sessionId,
                  stafferId: info.row.original.attendeeId,
                  programAreaId: val,
                })
              }
            />
          ),
        },
        {
          accessorKey: "leadBunkCounselor",
          header: "Lead Bunk Counselor",
          cell: (info) => {
            const val = info.getValue<boolean>();
            return render(val ? "Yes" : "No");
          },
        },
        {
          accessorFn: (row) =>
            daysOffScheduleQuery.data?.daysOffByCounselorId[
              row.attendeeId
            ]?.map((d) => d.format("YYYY-MM-DD")),
          header: "Days Off",
          cell: (info) => {
            const dates = info.getValue<string[]>();
            if (!dates || dates.length === 0) return render("N/A");
            return render(
              dates.map((d) => moment(d).format("MM-YYYY")).join(", "),
            );
          },
        },
      ];
    }

    if (selectedRole === "ADMIN") {
      return [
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
        {
          accessorKey: "gender",
          header: "GENDER",
          cell: (info) => render(info.getValue()),
        },

        {
          accessorKey: "nonoList",
          header: "NO-NO LIST",
          cell: (info) => renderIdListAsNames(info.getValue<number[]>()),
        },

        {
          accessorKey: "yesyesList",
          header: "YES-YES LIST",
          cell: (info) => renderIdListAsNames(info.getValue<number[]>()),
        },

        {
          accessorFn: (row) =>
            daysOffScheduleQuery.data?.daysOffByCounselorId[
              row.attendeeId
            ]?.map((d) => d.format("YYYY-MM-DD")),
          header: "Days Off",
          cell: (info) => {
            const dates = info.getValue<string[]>();
            if (!dates || dates.length === 0) return render("N/A");
            return render(
              dates.map((d) => moment(d).format("MM-YYYY")).join(", "),
            );
          },
        },
      ];
    }

    return [];
  }, [
    selectedRole,
    getNameFromId,
    daysOffScheduleQuery,
    sessionQuery.data?.startDate,
    programAreasQuery.data,
    sessionId,
    setProgramCounselorAreaMutation,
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
  });

  const handleClearFilters = () => {
    setSelectedRole("CAMPER");
    setSortNameOption(null);
    setGlobalFilter("");
  };

  const filtersActive =
    !!selectedRole || !!sortNameOption || !!table.getState().globalFilter;

  if (isLoading) {
    return <LoadingPage />;
  }

  if (isError) {
    return <p>Error loading attendees.</p>;
  }

  return (
    <PageContainer>
      <div className="border border-black bg-[#F7F7F7] w-full py-5">
        <div className="flex flex-row justify-between px-sm">
          <div></div>
          <Title order={3}>DIRECTORY</Title>
          {canEdit ? (
            <ActionIcon
              color="aqua"
              onClick={() => openAddAttendeesModal(sessionId)}
            >
              <Tooltip label="Add Attendees">
                <MdPersonAdd size={30} />
              </Tooltip>
            </ActionIcon>
          ) : (
            <div></div>
          )}
        </div>

        <Container size="90%">
          <Flex direction={"column"}>
            <Flex direction={"row"} gap="md" align="center" mb="md">
              <TextInput
                placeholder="Search directory..."
                value={globalFilter}
                onChange={(e) => setGlobalFilter(e.target.value)}
                classNames={{
                  input:
                    "w-[342px] bg-white! border! border-neutral-4! text-neutral-7",
                }}
                leftSection={<MdSearch size={16} className="text-neutral-5" />}
              />

              <Flex gap="sm" direction="row">
                <Radio.Group
                  value={selectedRole}
                  onChange={(value) => setSelectedRole(value)}
                  name="role-group"
                >
                  <Flex direction="row" gap="sm">
                    {["CAMPER", "STAFF", "ADMIN"].map((role) => (
                      <Radio
                        key={role}
                        value={role}
                        label={role.charAt(0) + role.slice(1).toLowerCase()}
                      />
                    ))}
                  </Flex>
                </Radio.Group>
              </Flex>

              <Select
                value={sortNameOption}
                onChange={(v) => setSortNameOption(v)}
                placeholder="Sort By:"
                data={[
                  { value: "firstNameAZ", label: "First Name (A → Z)" },
                  { value: "firstNameZA", label: "First Name (Z → A)" },
                  { value: "lastNameAZ", label: "Last Name (A → Z)" },
                  { value: "lastNameZA", label: "Last Name (Z → A)" },
                ]}
              />

              {filtersActive && (
                <Button
                  color="red"
                  variant="light"
                  onClick={handleClearFilters}
                >
                  Clear Filters
                </Button>
              )}
            </Flex>

            <ScrollArea>
              <Table
                striped
                highlightOnHover
                className="w-full border-collapse"
              >
                <thead>
                  {table.getHeaderGroups().map((hg) => (
                    <tr key={hg.id}>
                      {hg.headers.map((header) => (
                        <th
                          key={header.id}
                          className="border border-black text-center bg-neutral-3 px-[11px] py-[10px]"
                        >
                          {flexRender(
                            header.column.columnDef.header,
                            header.getContext(),
                          )}
                        </th>
                      ))}
                    </tr>
                  ))}
                </thead>

                <tbody>
                  {table.getRowModel().rows.map((row) => (
                    <tr key={row.id}>
                      {row.getVisibleCells().map((cell) => (
                        <td
                          key={cell.id}
                          className="text-center border border-black p-1 whitespace-normal wrap-break-word bg-white"
                        >
                          {flexRender(
                            cell.column.columnDef.cell,
                            cell.getContext(),
                          )}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </Table>
            </ScrollArea>
          </Flex>

          <Group
            mt="md"
            align="center"
            className="flex flex-row justify-center align-center"
          >
            <Button
              onClick={() => table.previousPage()}
              disabled={!table.getCanPreviousPage()}
            >
              Previous
            </Button>

            <Text>
              Page {table.getState().pagination.pageIndex + 1} of{" "}
              {table.getPageCount()}
            </Text>

            <Button
              onClick={() => table.nextPage()}
              disabled={!table.getCanNextPage()}
            >
              Next
            </Button>
          </Group>
        </Container>
      </div>
    </PageContainer>
  );
}
