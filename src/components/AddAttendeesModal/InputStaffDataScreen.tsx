import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  useReactTable,
} from "@tanstack/react-table";
import {
  AdditionalStaffDataSchema,
  useAddAttendeesModalActions,
  useAdditionalStaffData,
} from "./AddAttendeesModalStore";
import { personDirectoryQueryOptions } from "@/hooks/people/usePersonDirectory";
import { getFullName } from "@/types/people/personUtils";
import { Button, Checkbox, Select, Table } from "@mantine/core";
import { objectKeysAsNumbers } from "@/utils/stringUtils";
import { useMemo } from "react";
import { Name } from "@/types/people/personTypes";
import {
  useSuspenseInfiniteQuery,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { UUIDV4 } from "@/types/utils/idTypes";
import { bunkListQueryOptions } from "@/hooks/bunks/useBunkList";

interface InputStaffDataScreen {
  sessionId: string;
}

interface InputStaffTableRow {
  stafferId: number;
  name: Name;
  bunkId: UUIDV4 | null;
  isLeadBunkCounselor: boolean;
}

export default function InputStaffDataScreen(props: InputStaffDataScreen) {
  const { sessionId } = props;
  const additionalStaffData = useAdditionalStaffData();
  const {
    prevStep,
    nextStep,
    setBunkId,
    setIsLeadBunkCounselor,
  } = useAddAttendeesModalActions();

  const personDirectoryQuery = useSuspenseQuery(personDirectoryQueryOptions());

  // @ts-expect-error - sessionId is never undefined
  const bunksQuery = useSuspenseInfiniteQuery(bunkListQueryOptions(sessionId));
  const bunks = bunksQuery.data;

  const data = useMemo(() => {
    const staffIds = objectKeysAsNumbers(additionalStaffData);
    return staffIds.map((stafferId) => ({
      stafferId,
      name: personDirectoryQuery.data[stafferId].name,
      bunkId: additionalStaffData[stafferId].bunkId,
      isLeadBunkCounselor: additionalStaffData[stafferId].isLeadBunkCounselor,
    }));
  }, [additionalStaffData, personDirectoryQuery.data]);

  const additionalStaffDataValidationResult =
    AdditionalStaffDataSchema.safeParse(additionalStaffData);

  const columns = useMemo(() => {
    const columnHelper = createColumnHelper<InputStaffTableRow>();
    return [
      columnHelper.accessor("stafferId", { header: "ID" }),
      columnHelper.accessor((row) => getFullName(row.name), { header: "Name" }),
      columnHelper.accessor("bunkId", {
        header: "Bunk",
        cell: ({ cell, row }) => (
          <Select
            data={bunks.sort((a, b) => a.bunkNum - b.bunkNum).map(bunk => ({ value: bunk.bunkId, label: `Bunk ${bunk.bunkNum}` }))}
            placeholder={bunks.length === 0 ? "No bunks yet" : undefined}
            disabled={bunks.length === 0}
            value={cell.getValue()}
            onChange={(val) => setBunkId(row.original.stafferId, val)}
          />
        ),
      }),
      columnHelper.accessor("isLeadBunkCounselor", {
        header: "Is Lead Bunk Counselor",
        cell: ({ cell, row }) => (
          <Checkbox
            key={cell.id}
            checked={row.original.isLeadBunkCounselor}
            onChange={(event) =>
              setIsLeadBunkCounselor(
                row.original.stafferId,
                event.currentTarget.checked,
              )
            }
          />
        ),
      }),
    ];
  }, [setBunkId, setIsLeadBunkCounselor, bunks]);

  const table = useReactTable({
    data,
    columns,
    getCoreRowModel: getCoreRowModel(),
  });

  return (
    <div className="flex flex-col gap-sm">
      <Table>
        <Table.Thead>
          {table.getHeaderGroups().map((headerGroup) => (
            <Table.Tr key={headerGroup.id}>
              {headerGroup.headers.map((header) => (
                <Table.Th key={header.id}>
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
          {table.getRowModel().rows.map((row) => (
            <Table.Tr key={row.id}>
              {row.getAllCells().map((cell) => (
                <Table.Td key={cell.id}>
                  {flexRender(cell.column.columnDef.cell, cell.getContext())}
                </Table.Td>
              ))}
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
      <div className="flex flex-row justify-around w-full">
        <Button onClick={prevStep}>Previous</Button>
        <Button
          onClick={nextStep}
          disabled={!additionalStaffDataValidationResult.success}
        >
          Next
        </Button>
      </div>
    </div>
  );
}
