import { sectionQueryOptions } from "@/hooks/sections/useSection";
import { sessionQueryOptions } from "@/hooks/sessions/useSession";
import { SchedulingSection } from "@/types/sessions/sessionTypes";
import { useSuspenseQueries } from "@tanstack/react-query";
import PageContainer from "./PageContainer";
import { Anchor, Tabs, Text, Title } from "@mantine/core";
import moment from "moment";
import { isCommonSection } from "@/types/sessions/sessionTypeGuards";
import { usePathname } from "next/navigation";
import { Md123, MdCalendarMonth } from "react-icons/md";

interface SectionLayoutProps {
  sessionId: string;
  sectionId: string;
  children: React.ReactNode;
}

export default function SectionLayout(props: SectionLayoutProps) {
  const { sessionId, sectionId, children } = props;

  const [sessionQuery, sectionQuery] = useSuspenseQueries({
    queries: [
      sessionQueryOptions(sessionId),
      sectionQueryOptions(sessionId, sectionId),
    ],
  });
  const session = sessionQuery.data;
  const section = sectionQuery.data as SchedulingSection;

  const pathSegments = usePathname().split('/');
  const tabName = pathSegments[pathSegments.length - 1];
  const sectionTabLink = (tabName: string) =>
    `/sessions/${sessionId}/sections/${sectionId}/${tabName}`;

  if (isCommonSection(sectionQuery.data)) return <p>Common Section provided</p>;

  return (
    <PageContainer>
      <Title order={1} className="text-2xl font-bold">
        {session.name}
      </Title>
      <Text className="text-sm text-primary-5 mb-4 italic">
        {`Last published: ${
          section.publishedAt
            ? moment(section.publishedAt).format("MM/DD/YYYY hh:mm:ss A")
            : "N/A"
        }`}
      </Text>
      <Tabs value={tabName}>
        <Tabs.List>
          <Tabs.Tab
            value="schedule"
            leftSection={<MdCalendarMonth size={20} />}
            renderRoot={(props) => (
              <Anchor href={sectionTabLink("schedule")} {...props} />
            )}
          >
            Schedule
          </Tabs.Tab>
          <Tabs.Tab
            value="preferences"
            leftSection={<Md123 size={20} />}
            renderRoot={(props) => (
              <Anchor href={sectionTabLink("preferences")} {...props} />
            )}
          >
            Preferences
          </Tabs.Tab>
        </Tabs.List>
      </Tabs>
      {children}
    </PageContainer>
  );
}
