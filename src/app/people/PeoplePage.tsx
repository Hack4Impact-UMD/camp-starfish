"use client";

import { useMemo, useState } from "react";
import {
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
  ColumnDef,
  SortingState,
} from "@tanstack/react-table";
import {
  Button,
  Group,
  Paper,
  Radio,
  Select,
  Table,
  Text,
  TextInput,
  Title,
  ScrollArea,
  Badge,
  ActionIcon,
  Flex,
  Tooltip,
} from "@mantine/core";
import { MdSearch, MdUploadFile } from "react-icons/md";
import { Person, Role } from "@/types/people/personTypes";
import { ALL_ROLES } from "@/types/people/personUtils";
import { toNormalCase } from "@/utils/stringUtils";
import usePersonList from "@/hooks/people/usePersonList";
import LoadingPage from "../loading";
import ErrorPage from "../error";
import openUploadPeopleCsvModal from "@/components/UploadPeopleCsvModal/UploadPeopleCsvModal";
import PageContainer from "@/components/PageContainer";
import TablePagination from "@/components/TablePagination";
import PersonRowActions from "@/features/personManagement/components/PersonRowActions";

const ROLE_COLORS: Record<Role, string> = {
  ADMIN: "error",
  STAFF: "blue",
  CAMPER: "orange",
};

export default function PeoplePage() {
  const peopleQuery = usePersonList();
  switch (peopleQuery.status) {
    case "pending":
      return <LoadingPage />;
    case "error":
      return <ErrorPage error={new Error("Error loading people")} />;
    case "success":
      return <PeoplePageContent people={peopleQuery.data} />;
  }
}

interface PeoplePageContentProps {
  people: Person[];
}

export function PeoplePageContent({ people }: PeoplePageContentProps) {
  const [globalFilter, setGlobalFilter] = useState("");
  const [roleFilter, setRoleFilter] = useState<string | null>(null);
  const [sorting, setSorting] = useState<SortingState>([
    { id: "firstName", desc: false },
  ]);
  const [pagination, setPagination] = useState({ pageIndex: 0, pageSize: 10 });

  const data = useMemo(() => {
    if (!roleFilter) return people;
    return people.filter((person) => person.role === roleFilter);
  }, [people, roleFilter]);

  const columns = useMemo<ColumnDef<Person>[]>(
    () => [
      {
        id: "firstName",
        accessorFn: (row) => row.name.firstName,
        header: "FIRST NAME",
        cell: (info) => <Text size="sm">{info.getValue<string>() || "—"}</Text>,
      },
      {
        id: "middleName",
        // Never undefined, since search only covers columns whose first row holds text
        accessorFn: (row) => row.name.middleName ?? "",
        header: "MIDDLE NAME",
        cell: (info) => <Text size="sm">{info.getValue<string>() || "—"}</Text>,
      },
      {
        id: "lastName",
        accessorFn: (row) => row.name.lastName,
        header: "LAST NAME",
        cell: (info) => <Text size="sm">{info.getValue<string>() || "—"}</Text>,
      },
      {
        id: "email",
        accessorFn: (row) => ("email" in row ? row.email : "N/A"),
        header: "EMAIL",
        cell: (info) => <Text size="sm">{info.getValue<string>() || "—"}</Text>,
      },
      {
        id: "role",
        accessorFn: (row) => row.role,
        header: "ROLE",
        cell: (info) => {
          const role = info.getValue<Role>();
          return (
            <Badge color={ROLE_COLORS[role]} variant="light" radius="sm">
              {toNormalCase(role)}
            </Badge>
          );
        },
        enableSorting: false,
      },
      {
        id: "actions",
        header: "ACTIONS",
        cell: (info) => <PersonRowActions person={info.row.original} />,
      },
    ],
    [],
  );

  const table = useReactTable({
    data,
    columns,
    state: { globalFilter, sorting, pagination },
    onGlobalFilterChange: setGlobalFilter,
    onSortingChange: setSorting,
    onPaginationChange: setPagination,
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    // Would jump back to the first page whenever people refetch, e.g. after editing one. Filters reset the page themselves.
    autoResetPageIndex: false,
  });

  const resetPage = () => setPagination((prev) => ({ ...prev, pageIndex: 0 }));

  // The last page can disappear when people are deleted
  const pageCount = Math.max(table.getPageCount(), 1);
  if (pagination.pageIndex >= pageCount) {
    setPagination((prev) => ({ ...prev, pageIndex: pageCount - 1 }));
  }

  const sortValue = sorting[0]?.id ?? "";
  const hasFilters = !!globalFilter || !!roleFilter;

  return (
    <PageContainer>
      <div className="flex items-center justify-between">
        <Title order={1}>People</Title>
        <Tooltip label="Upload People CSV">
          <ActionIcon color="aqua" onClick={() => openUploadPeopleCsvModal()}>
            <MdUploadFile size={30} />
          </ActionIcon>
        </Tooltip>
      </div>
      <Paper withBorder radius="lg" shadow="xs" p="lg">
        <Flex
          justify="space-between"
          align="center"
          gap="md"
          mb="lg"
          wrap="wrap"
        >
          <Group gap="lg" wrap="wrap">
            <TextInput
              placeholder="Search people..."
              value={globalFilter}
              onChange={(e) => {
                setGlobalFilter(e.target.value);
                resetPage();
              }}
              leftSection={<MdSearch size={16} />}
              w={280}
            />
            <Radio.Group
              value={roleFilter ?? ""}
              onChange={(v) => {
                setRoleFilter(v || null);
                resetPage();
              }}
              aria-label="Filter by role"
            >
              <Group gap="md">
                <Radio value="" label="All" />
                {ALL_ROLES.map((r) => (
                  <Radio key={r} value={r} label={toNormalCase(r)} />
                ))}
              </Group>
            </Radio.Group>
          </Group>
          <Group gap="sm">
            <Group gap="xs" wrap="nowrap">
              <Text size="sm" c="dimmed">
                Sort by
              </Text>
              <Select
                aria-label="Sort by"
                data={[
                  { value: "firstName", label: "First Name" },
                  { value: "lastName", label: "Last Name" },
                  { value: "email", label: "Email" },
                ]}
                defaultValue={"firstName"}
                value={sortValue}
                onChange={(v) => {
                  setSorting(v ? [{ id: v, desc: false }] : []);
                  resetPage();
                }}
                w={150}
                allowDeselect={false}
              />
            </Group>
            {hasFilters && (
              <Button
                variant="light"
                color="red"
                onClick={() => {
                  setGlobalFilter("");
                  setRoleFilter(null);
                  resetPage();
                }}
              >
                Clear
              </Button>
            )}
          </Group>
        </Flex>

        {/* Table */}
        <ScrollArea>
          <Table
            striped={false}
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
                    <Table.Th key={header.id} className="whitespace-nowrap">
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
              {table.getRowModel().rows.length === 0 ? (
                <Table.Tr>
                  <Table.Td
                    colSpan={columns.length}
                    className="text-center p-8"
                  >
                    <Text c="dimmed">No people found.</Text>
                  </Table.Td>
                </Table.Tr>
              ) : (
                table.getRowModel().rows.map((row) => (
                  <Table.Tr key={row.id}>
                    {row.getVisibleCells().map((cell) => (
                      <Table.Td key={cell.id}>
                        {flexRender(
                          cell.column.columnDef.cell,
                          cell.getContext(),
                        )}
                      </Table.Td>
                    ))}
                  </Table.Tr>
                ))
              )}
            </Table.Tbody>
          </Table>
        </ScrollArea>

        <TablePagination table={table} />
      </Paper>
    </PageContainer>
  );
}
