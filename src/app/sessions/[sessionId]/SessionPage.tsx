import { Session } from "@/types/sessions/sessionTypes";
import { Flex, Title, Text } from "@mantine/core";
import moment from "moment";
import SessionCalendar from "./SessionCalendar";
import { SmallDirectoryBlock } from "@/components/SmallDirectoryBlock";
import PageContainer from "@/components/PageContainer";

interface SessionPageProps {
  session: Session;
}

export default function SessionPage(props: SessionPageProps) {
  const { session } = props;

  const sessionStartDate = moment(session.startDate);
  const sessionEndDate = moment(session.endDate);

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
      <div className="flex flex-row w-full gap-lg">
        <SessionCalendar sessionId={session.id} />
        <SmallDirectoryBlock sessionId={session.id} />
      </div>
    </PageContainer>
  );
}
