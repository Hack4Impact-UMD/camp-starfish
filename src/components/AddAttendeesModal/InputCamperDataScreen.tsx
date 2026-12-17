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
import { Button, NumberInput, Select, Table } from "@mantine/core";
import { objectKeysAsNumbers } from "@/utils/stringUtils";
import { useMemo } from "react";
import { Name } from "@/types/people/personTypes";
import {
  useSuspenseInfiniteQuery,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { UUIDV4 } from "@/types/utils/idTypes";
import { bunkListQueryOptions } from "@/hooks/bunks/useBunkList";
import { toRecord } from "@/utils/data/toRecord";

interface InputCamperDataTableRow {
  camperId: number;
  name: Name;
  ageGroup: AgeGroup | undefined;
  bunkId: UUIDV4 | undefined;
}

interface InputCamperDataScreenProps {
  sessionId: string;
}

export default function InputCamperDataScreen(props: InputCamperDataScreenProps) {
  const { sessionId } = props;

  const additionalCamperData = useAdditionalCamperData();
  const { prevStep, nextStep, setAgeGroup, setBunk } =
    useAddAttendeesModalActions();

  const personDirectoryQuery = useSuspenseQuery(personDirectoryQueryOptions());
  // @ts-expect-error - sessionId is never undefined
  const bunks = useSuspenseInfiniteQuery(bunkListQueryOptions(sessionId));
  const bunksByNum = toRecord(bunks.data, bunk => bunk.bunkNum)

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
              setAgeGroup(row.original.camperId, val ?? undefined)
            }
          />
        ),
      }),
      columnHelper.accessor("bunkId", {
        header: "Bunk",
        cell: ({ cell, row }) => (
          <NumberInput
            value={cell.getValue()}
            onChange={(val) => setBunk(row.original.camperId, bunksByNum[Number(val)].bunkId)}
          />
        ),
      }),
    ];
  }, [setAgeGroup, setBunk, bunksByNum]);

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
