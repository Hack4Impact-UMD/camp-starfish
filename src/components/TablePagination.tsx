import { Box, Flex, Group, Text, UnstyledButton } from "@mantine/core";
import { Table } from "@tanstack/react-table";
import { MdChevronLeft, MdChevronRight } from "react-icons/md";

interface TablePaginationProps<T> {
  table: Table<T>;
}

export default function TablePagination<T>(props: TablePaginationProps<T>) {
  const { table } = props;

  const totalRows = table.getFilteredRowModel().rows.length;
  const { pageIndex, pageSize } = table.getState().pagination;
  const start = totalRows === 0 ? 0 : pageIndex * pageSize + 1;
  const end = Math.min((pageIndex + 1) * pageSize, totalRows);

  return (
    <Flex
      align="center"
      justify="space-between"
      mt="lg"
      gap="sm"
      wrap="wrap"
    >
      {/* Same width as the entry count, so the buttons stay centered */}
      <Box className="flex-1" visibleFrom="sm" />
      <Group gap="md" justify="center">
        <UnstyledButton
          onClick={() => table.previousPage()}
          disabled={!table.getCanPreviousPage()}
          className="flex items-center gap-1 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-40"
        >
          <MdChevronLeft size={18} />
          Previous
        </UnstyledButton>
        <Box className="rounded-md border bg-gray-3" px="sm" py={4}>
          <Text size="sm" fw={600}>
            {pageIndex + 1}
          </Text>
        </Box>
        <UnstyledButton
          onClick={() => table.nextPage()}
          disabled={!table.getCanNextPage()}
          className="flex items-center gap-1 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-40"
        >
          Next
          <MdChevronRight size={18} />
        </UnstyledButton>
      </Group>
      <Text
        size="sm"
        c="dimmed"
        ta="right"
        className="flex-1 whitespace-nowrap"
      >
        {totalRows === 0
          ? "No entries"
          : `Showing ${start}–${end} out of ${totalRows} entries`}
      </Text>
    </Flex>
  );
}
