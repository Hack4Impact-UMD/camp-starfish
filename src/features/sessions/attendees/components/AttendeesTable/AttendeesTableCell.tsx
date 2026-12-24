import { Text } from "@mantine/core";
import { ReactNode } from "react";

interface AttendeesTableCellProps {
  data: ReactNode;
}

export const AttendeesTableCell: React.FC<AttendeesTableCellProps> = ({
  data,
}) => {
  return <Text size="sm">{data}</Text>;
};
