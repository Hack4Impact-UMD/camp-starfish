import { SectionAvailability } from "@/features/scheduling/generation/generateDaysOffSchedule";
import { Paper, Table, Text } from "@mantine/core";
import { Moment } from "moment";

interface SectionAvailabilityTableProps {
  sectionAvailability: SectionAvailability[];
}

function formatDates(startDate: Moment, endDate: Moment): string {
  const start = startDate.format("ddd, MMM D");
  return startDate.isSame(endDate, "day")
    ? start
    : `${start} – ${endDate.format("ddd, MMM D")}`;
}

export default function SectionAvailabilityTable(
  props: SectionAvailabilityTableProps,
) {
  const { sectionAvailability } = props;

  return (
    <Paper
      withBorder
      radius="lg"
      shadow="xs"
      p="lg"
      className="flex flex-col gap-sm"
    >
      <Text>
        A day off makes someone unavailable for the whole section.
      </Text>
      <Table.ScrollContainer minWidth={0}>
        <Table withTableBorder withColumnBorders verticalSpacing="sm">
          <Table.Thead className="bg-gray-1">
            <Table.Tr>
              <Table.Th>Section</Table.Th>
              <Table.Th>Dates</Table.Th>
              <Table.Th>Counselors available (including admins)</Table.Th>
              <Table.Th>Admins available</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {sectionAvailability.map((availability) => {
              const { section } = availability;
              return (
                <Table.Tr key={section.id}>
                  <Table.Th scope="row">{section.name}</Table.Th>
                  <Table.Td className="whitespace-nowrap">
                    {formatDates(section.startDate, section.endDate)}
                  </Table.Td>
                  <Table.Td>
                    {availability.numCounselorsAvailable} of{" "}
                    {availability.numCounselors}
                  </Table.Td>
                  <Table.Td>
                    {availability.numAdminsAvailable} of{" "}
                    {availability.numAdmins}
                  </Table.Td>
                </Table.Tr>
              );
            })}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
    </Paper>
  );
}
