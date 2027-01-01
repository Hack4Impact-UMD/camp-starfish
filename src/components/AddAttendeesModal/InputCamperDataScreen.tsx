import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  useReactTable,
} from "@tanstack/react-table";
import {
  AdditionalCamperDataSchema,
  useAddAttendeesModalActions,
  useAdditionalCamperData,
} from "./AddAttendeesModalStore";
import { AGE_GROUPS, AgeGroup } from "@/types/sessions/sessionTypes";
import { personDirectoryQueryOptions } from "@/hooks/people/usePersonDirectory";
import { getFullName } from "@/types/people/personUtils";
import { Button, Select, Table } from "@mantine/core";
import { objectKeysAsNumbers } from "@/utils/stringUtils";
import { useMemo } from "react";
import { Name } from "@/types/people/personTypes";
import {
  useSuspenseInfiniteQuery,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { UUIDV4 } from "@/types/utils/idTypes";
import { bunkListQueryOptions } from "@/hooks/bunks/useBunkList";

interface InputCamperDataTableRow {
  camperId: number;
  name: Name;
  ageGroup: AgeGroup | null;
  bunkId: UUIDV4 | null;
}

interface InputCamperDataScreenProps {
  sessionId: string;
}

export default function InputCamperDataScreen(
  props: InputCamperDataScreenProps,
) {
  const { sessionId } = props;

  const additionalCamperData = useAdditionalCamperData();
  const { prevStep, nextStep, setAgeGroup, setBunkId } =
    useAddAttendeesModalActions();

  const personDirectoryQuery = useSuspenseQuery(personDirectoryQueryOptions());
  // @ts-expect-error - sessionId is never undefined
  const bunksQuery = useSuspenseInfiniteQuery(bunkListQueryOptions(sessionId));
  const bunks = bunksQuery.data;

  const data: InputCamperDataTableRow[] = useMemo(() => {
    const camperIds = objectKeysAsNumbers(additionalCamperData);
    return camperIds.map((camperId) => ({
      camperId,
      name: personDirectoryQuery.data[camperId].name,
      ageGroup: additionalCamperData[camperId].ageGroup,
      bunkId: additionalCamperData[camperId].bunkId,
    }));
  }, [personDirectoryQuery.data, additionalCamperData]);

  const additionalCamperDataValidationResult =
    AdditionalCamperDataSchema.safeParse(additionalCamperData);

  const columns = useMemo(() => {
    const columnHelper = createColumnHelper<InputCamperDataTableRow>();
    return [
      columnHelper.accessor("camperId", { header: "ID" }),
      columnHelper.accessor((row) => getFullName(row.name), { header: "Name" }),
      columnHelper.accessor("ageGroup", {
        header: "Age Group",
        cell: ({ cell, row }) => (
          <Select
            value={cell.getValue()}
            data={AGE_GROUPS}
            onChange={(val) =>
              setAgeGroup(row.original.camperId, val)
            }
          />
        ),
      }),
      columnHelper.accessor("bunkId", {
        header: "Bunk",
        cell: ({ cell, row }) => (
          <Select
            data={bunks.sort((a, b) => a.bunkNum - b.bunkNum).map(bunk => ({ value: bunk.bunkId, label: `Bunk ${bunk.bunkNum}` }))}
            placeholder={bunks.length === 0 ? "No bunks yet" : undefined}
            disabled={bunks.length === 0}
            value={cell.getValue()}
            onChange={(val) => setBunkId(row.original.camperId, val)}
          />
        ),
      }),
    ];
  }, [setAgeGroup, setBunkId, bunks]);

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
          disabled={!additionalCamperDataValidationResult.success}
        >
          Next
        </Button>
      </div>
    </div>
  );
}
