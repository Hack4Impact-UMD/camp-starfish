import { ActionIcon, ScrollArea, Table, Text, Tooltip } from "@mantine/core";
import { FormAsyncValidateOrFn, FormValidateOrFn, ReactFormExtendedApi } from "@tanstack/react-form";
import { flexRender, Table as TanstackTable } from "@tanstack/react-table";
import classNames from "classnames";
import { MdSave } from "react-icons/md";

interface ActivityPreferencesTableContentProps<F1, F2 extends FormValidateOrFn<F1> | undefined, F3 extends FormValidateOrFn<F1> | undefined, F4 extends FormAsyncValidateOrFn<F1> | undefined, F5 extends FormValidateOrFn<F1> | undefined, F6 extends FormAsyncValidateOrFn<F1> | undefined, F7 extends FormValidateOrFn<F1> | undefined, F8 extends FormAsyncValidateOrFn<F1> | undefined, F9 extends FormValidateOrFn<F1> | undefined, F10 extends FormAsyncValidateOrFn<F1> | undefined, F11 extends FormAsyncValidateOrFn<F1> | undefined, F12, T> {
  form: ReactFormExtendedApi<F1, F2, F3, F4, F5, F6, F7, F8, F9, F10, F11, F12>;
  table: TanstackTable<T>;
}

export default function ActivityPreferencesTableContent<F1, F2 extends FormValidateOrFn<F1> | undefined, F3 extends FormValidateOrFn<F1> | undefined, F4 extends FormAsyncValidateOrFn<F1> | undefined, F5 extends FormValidateOrFn<F1> | undefined, F6 extends FormAsyncValidateOrFn<F1> | undefined, F7 extends FormValidateOrFn<F1> | undefined, F8 extends FormAsyncValidateOrFn<F1> | undefined, F9 extends FormValidateOrFn<F1> | undefined, F10 extends FormAsyncValidateOrFn<F1> | undefined, F11 extends FormAsyncValidateOrFn<F1> | undefined, F12, T>(props: ActivityPreferencesTableContentProps<F1, F2, F3, F4, F5, F6, F7, F8, F9, F10, F11, F12, T>) {
  const { form, table } = props;
  return (
    <>
      <div className="flex flex-row justify-end">
        <form.Subscribe
          selector={(state) => [state.canSubmit, state.isSubmitting]}
        >
          {([canSubmit, isSubmitting]) => (
            <Tooltip label="Save">
              <ActionIcon color="aqua" disabled={!canSubmit || isSubmitting} loading={isSubmitting} onClick={form.handleSubmit}>
                <MdSave size={30} />
              </ActionIcon>
            </Tooltip>
          )}  
        </form.Subscribe>
      </div>
      <ScrollArea h={2000}>
        <Table.ScrollContainer minWidth={1000}>
          <Table
            striped={false}
            highlightOnHover
            withTableBorder
            withColumnBorders
            verticalSpacing="sm"
          >
            <Table.Thead className="bg-gray-1">
              {table.getHeaderGroups().map((hg, rowIndex, allRows) => (
                <Table.Tr key={hg.id}>
                  {hg.headers.map((header) => {
                    if (!header.isPlaceholder && rowIndex > header.column.depth)
                      return null;
                    return (
                      <Table.Th
                        key={header.id}
                        colSpan={header.colSpan}
                        rowSpan={
                          header.isPlaceholder ? allRows.length - rowIndex : 1
                        }
                        className="whitespace-nowrap text-center"
                      >
                        <Text size="sm" fw={600}>
                          {flexRender(
                            header.column.columnDef.header,
                            header.getContext(),
                          )}
                        </Text>
                      </Table.Th>
                    );
                  })}
                </Table.Tr>
              ))}
            </Table.Thead>
            <Table.Tbody>
              {table.getRowModel().rows.length === 0 ? (
                <Table.Tr>
                  <Table.Td
                    colSpan={table.getVisibleLeafColumns().length}
                    className="text-center p-8"
                  >
                    <Text c="dimmed">No people found.</Text>
                  </Table.Td>
                </Table.Tr>
              ) : (
                table.getRowModel().rows.map((row) => (
                  <Table.Tr key={row.id}>
                    {row.getVisibleCells().map((cell) => (
                      <Table.Td
                        key={cell.id}
                        classNames={{
                          td: classNames("text-center", {
                            "p-0": !cell.id.endsWith("name"),
                          }),
                        }}
                      >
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
        </Table.ScrollContainer>
      </ScrollArea>
    </>
  );
}