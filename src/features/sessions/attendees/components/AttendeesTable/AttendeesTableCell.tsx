import { Text } from "@mantine/core";

interface AttendeesTableCellProps {
  data: string;
}

export const AttendeesTableCell: React.FC<AttendeesTableCellProps> = ({
  data,
}) => {
  return <Text size="sm">{data}</Text>;
};
