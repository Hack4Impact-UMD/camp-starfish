import { Box } from "@mantine/core";

interface AttendeesTableCellProps {
  data: string;
}

export const AttendeesTableCell: React.FC<AttendeesTableCellProps> = ({
  data,
}) => {
  return <Box className=" text-center py-3 px-2 bg-white">{data}</Box>;
};
