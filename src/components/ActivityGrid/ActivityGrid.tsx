"use client";

import { ActionIcon, Box, SimpleGrid } from "@mantine/core";
import { sectionScheduleQueryOptions } from "@/hooks/schedules/useSectionSchedule";
import { sectionQueryOptions } from "@/hooks/sections/useSection";
import { isCommonSection } from "@/types/sessions/sessionTypeGuards";
import {
  getBlockIndexFromNum,
  getBlocksInOrder,
} from "@/types/scheduling/schedulingUtils";
import { MdAdd } from "react-icons/md";
import openEditBlockModal from "@/features/scheduling/blockManagement/components/EditBlockModal";
import { useSuspenseQuery } from "@tanstack/react-query";
import ActivityGridRow from "./ActivityGridRow";
import { ErrorBoundary } from "react-error-boundary";
import ErrorPage from "@/app/error";
import { Suspense } from "react";
import LoadingPage from "@/app/loading";

interface ActivityGridProps {
  sessionId: string;
  sectionId: string;
}

export default function ActivityGrid(props: ActivityGridProps) {
  return <ErrorBoundary
    fallbackRender={({ error }) => (
      <ErrorPage
        error={error instanceof Error ? error : Error("Unknown Error")}
      />
    )}
  >
    <Suspense fallback={<LoadingPage />}>
      <ActivityGridContent {...props} />
    </Suspense>
  </ErrorBoundary>;
}

function ActivityGridContent(props: ActivityGridProps) {
  const { sessionId, sectionId } = props;
  const sectionQuery = useSuspenseQuery(
    sectionQueryOptions(sessionId, sectionId),
  );
  if (isCommonSection(sectionQuery.data)) {
    return <p>Not a scheduling section</p>;
  }
  return <ActivityGridSchedule sessionId={sessionId} sectionId={sectionId} />;
}

function ActivityGridSchedule(props: ActivityGridProps) {
  const { sessionId, sectionId } = props;

  const scheduleQuery = useSuspenseQuery(
    sectionScheduleQueryOptions(sessionId, sectionId),
  );
  const schedule = scheduleQuery.data;

  return (
    <SimpleGrid className="grid-cols-[auto_20px_20px_minmax(0px,3fr)_20px] gap-0 border border-neutral-5">
      <Box className="col-start-1 col-end-6 bg-neutral-3 border border-neutral-5">
        Options
      </Box>
      {getBlocksInOrder(schedule.blocks).map(([blockId, _block], i) => (
        <ActivityGridRow
          key={i}
          index={getBlockIndexFromNum(i)}
          sessionId={sessionId}
          sectionId={sectionId}
          blockId={blockId}
        />
      ))}
      <div className="col-start-1 col-end-6">
        <ActionIcon
          classNames={{
            root: "w-full h-full rounded-none border border-solid border-neutral-5",
          }}
          variant="subtle"
          size="xs"
          onClick={() =>
            openEditBlockModal({
              sessionId,
              sectionId,
              mode: "CREATE",
            })
          }
          aria-label="Create new block"
        >
          <MdAdd size={20} />
        </ActionIcon>
      </div>
    </SimpleGrid>
  );
}
