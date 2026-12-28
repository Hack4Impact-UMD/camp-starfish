import { Session } from "@/types/sessions/sessionTypes";
import { Flex, Title, Text, Tabs, Anchor } from "@mantine/core";
import moment from "moment";
import PageContainer from "@/components/PageContainer";
import { MdBeachAccess, MdCalendarMonth, MdNightsStay, MdPeople } from "react-icons/md";
import { usePathname } from "next/navigation";
import { useAuth } from "@/features/auth/useAuth";

interface SessionLayoutProps {
  session: Session;
  children: React.ReactNode;
}

export default function SessionLayout(props: SessionLayoutProps) {
  const { session, children } = props;

  // Only ADMINs manage days off; the route itself is gated too
  const { role } = useAuth();

  const pathSegments = usePathname().split('/');
  const tabName = pathSegments[pathSegments.length - 1];

  const sessionStartDate = moment(session.startDate);
  const sessionEndDate = moment(session.endDate);

  const sessionTabLink = (tabName: string) =>
    `/sessions/${session.id}/${tabName}`;

  return (
    <PageContainer>
      <Flex className="flex-row items-center gap-lg">
        <Title
          order={1}
          className="font-black bg-none cursor-pointer hover:bg-[url(../assets/underline.svg)] hover:bg-no-repeat hover:bg-bottom hover:bg-contain"
        >
          {session.name}
        </Title>
        <Text className="text-lg text-neutral-5 font-semibold">
          {sessionStartDate.format("MMMM YYYY")}
          {sessionStartDate.isSame(sessionEndDate, "month")
            ? ""
            : `-${sessionEndDate.format("MMMM YYYY")}`}
        </Text>
      </Flex>
      <Tabs value={tabName}>
        <Tabs.List>
          <Tabs.Tab
            value="schedule"
            leftSection={<MdCalendarMonth size={20} />}
            renderRoot={(props) => (
              <Anchor href={sessionTabLink("schedule")} {...props} />
            )}
          >
            Schedule
          </Tabs.Tab>
          <Tabs.Tab
            value="attendees"
            leftSection={<MdPeople size={20} />}
            renderRoot={(props) => (
              <Anchor href={sessionTabLink("attendees")} {...props} />
            )}
          >
            Attendees
          </Tabs.Tab>
          {role === "ADMIN" && (
            <Tabs.Tab
              value="days-off"
              leftSection={<MdBeachAccess size={20} />}
              renderRoot={(props) => (
                <Anchor href={sessionTabLink("days-off")} {...props} />
              )}
            >
              Days Off
            </Tabs.Tab>
          )}
          <Tabs.Tab
            value="night-schedules"
            leftSection={<MdNightsStay size={20} />}
            renderRoot={(props) => (
              <Anchor href={sessionTabLink("night-schedules")} {...props} />
            )}
          >
            Night Schedules
          </Tabs.Tab>
        </Tabs.List>
      </Tabs>
      <div className="flex flex-row w-full gap-lg">{children}</div>
    </PageContainer>
  );
}
