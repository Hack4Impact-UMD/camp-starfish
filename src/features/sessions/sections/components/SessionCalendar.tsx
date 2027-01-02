import { Moment } from "moment";
import { useMemo, useState } from "react";
import {
  ActionIcon,
  getDefaultZIndex,
  Paper,
  Title,
  Tooltip,
  UnstyledButton,
} from "@mantine/core";
import { Section, SectionType, Session } from "@/types/sessions/sessionTypes";
import moment from "moment";
import classNames from "classnames";
import openEditSectionModal from "@/components/EditSectionModal";
import {
  MonthView,
  MonthViewProps,
  ScheduleHeader,
  ScheduleSingleEventData,
} from "@mantine/schedule";
import { MdChevronLeft, MdChevronRight, MdEdit } from "react-icons/md";
import { momentRangesOverlap } from "@/utils/timeUtils";
import useSectionList from "@/hooks/sections/useSectionList";
import LoadingAnimation from "@/components/LoadingAnimation";
import { useRouter } from "next/navigation";
import useSession from "@/hooks/sessions/useSession";
import ErrorPage from "@/app/error";
import { useAuth } from "@/features/auth/useAuth";

interface SessionCalendarProps {
  sessionId: string;
}

export default function SessionCalendar(props: SessionCalendarProps) {
  const { sessionId } = props;
  const sessionQuery = useSession(sessionId);
  const sectionsQuery = useSectionList(sessionId, {
    orderBy: [{ fieldPath: "startDate", direction: "asc" }],
  });

  if (sessionQuery.isPending || sectionsQuery.isPending) {
    return <LoadingAnimation />;
  } else if (sessionQuery.isError) {
    return <ErrorPage error={sessionQuery.error} />;
  } else if (sectionsQuery.isError) {
    return <ErrorPage error={sectionsQuery.error} />;
  } else {
    return (
      <SessionCalendarContent
        session={sessionQuery.data}
        sections={sectionsQuery.data}
      />
    );
  }
}

const sectionTypeToEventColor: Record<
  SectionType,
  ScheduleSingleEventData["color"]
> = {
  COMMON: "blue",
  BUNDLE: "orange",
  "BUNK-JAMBO": "green",
  "NON-BUNK-JAMBO": "aqua",
};

interface SessionCalendarContentProps {
  session: Session;
  sections: Section[];
}

function SessionCalendarContent(props: SessionCalendarContentProps) {
  const { session, sections } = props;

  const [selectedMonth, setSelectedMonth] = useState<Moment>(
    moment(session.startDate).startOf("month"),
  );
  const [firstSelectedDate, setFirstSelectedDate] = useState<Moment | null>(
    null,
  );
  const [secondSelectedDate, setSecondSelectedDate] = useState<Moment | null>(
    null,
  );

  const selectedDates = useMemo(() => {
    if (!firstSelectedDate || !secondSelectedDate) {
      return null;
    }
    const startDate = firstSelectedDate.isBefore(secondSelectedDate)
      ? firstSelectedDate
      : secondSelectedDate;
    const endDate =
      startDate === firstSelectedDate ? secondSelectedDate : firstSelectedDate;
    return [startDate.clone().startOf("day"), endDate.clone().endOf("day")];
  }, [firstSelectedDate, secondSelectedDate]);

  const router = useRouter();
  // Only ADMINs can create, edit or delete sections (enforced by firestore.rules)
  const { role } = useAuth();
  const canEdit = role === "ADMIN";

  const events: ScheduleSingleEventData[] = sections.map((section) => ({
    id: section.id,
    title: section.name,
    start: section.startDate.toDate(),
    end: section.endDate.toDate(),
    payload: section,
    color: sectionTypeToEventColor[section.type],
    variant: "filled",
  }));

  const handlePointerDown = (date: Moment) => {
    setFirstSelectedDate(date);
    setSecondSelectedDate(date);
  };

  const handlePointerEnter = (date: Moment) => {
    if (firstSelectedDate !== null && secondSelectedDate !== null) {
      setSecondSelectedDate(date);
    }
  };

  const openCreateSectionModal = (startDate: Moment, endDate: Moment) => {
    setFirstSelectedDate(null);
    setSecondSelectedDate(null);
    openEditSectionModal({
      sessionId: session.id,
      initialStartDate: startDate,
      initialEndDate: endDate,
    });
  };

  const openUpdateSectionModal = (sectionId: string) =>
    openEditSectionModal({ sessionId: session.id, sectionId });

  // The edit button sits beside the event's own button, not inside it, so both can be reached by keyboard
  const renderEditableEvent: MonthViewProps["renderEvent"] = (
    event,
    eventProps,
  ) => {
    const { style, className, ...buttonProps } = eventProps;
    return (
      <div style={{ position: "relative", ...style }}>
        <UnstyledButton
          {...buttonProps}
          className={classNames(className, "w-full h-full")}
        />
        <ActionIcon
          variant="transparent"
          size="xs"
          className="absolute z-10 right-1 top-1/2 -translate-y-1/2 pointer-events-auto text-(--event-color)"
          onClick={() => openUpdateSectionModal((event.payload as Section).id)}
          aria-label={`Edit section ${event.title}`}
        >
          <MdEdit size={14} />
        </ActionIcon>
      </div>
    );
  };

  return (
    <Paper
      withBorder
      radius="lg"
      shadow="xs"
      p="lg"
      className="w-full min-w-0"
    >
      <ScheduleHeader className="flex items-center">
        <Tooltip label="Previous month">
          <ActionIcon
            variant="outline"
            size="md"
            onClick={() =>
              setSelectedMonth((prev) => prev.clone().subtract(1, "month"))
            }
            disabled={selectedMonth.isSame(session.startDate, "month")}
            aria-label="Previous month"
          >
            <MdChevronLeft size={20} />
          </ActionIcon>
        </Tooltip>
        <Tooltip label="Next month">
          <ActionIcon
            variant="outline"
            size="md"
            onClick={() =>
              setSelectedMonth((prev) => prev.clone().add(1, "month"))
            }
            disabled={selectedMonth.isSame(session.endDate, "month")}
            aria-label="Next month"
          >
            <MdChevronRight size={20} />
          </ActionIcon>
        </Tooltip>
        <Title order={4}>{selectedMonth.format("MMMM YYYY")}</Title>
      </ScheduleHeader>
      <MonthView
        date={selectedMonth.toDate()}
        events={events}
        classNames={{
          monthViewInner: "rounded-none",
          monthViewWeek: "rounded-none",
          monthViewWeekday:
            "rounded-none border border-solid border-neutral-3 bg-gray-1",
        }}
        getDayProps={(date) => {
          const isInSession = moment(date).isBetween(
            session.startDate,
            session.endDate,
            "day",
            "[]",
          );
          const isInSelection =
            isInSession &&
            selectedDates &&
            moment(date).isBetween(
              selectedDates[0],
              selectedDates[1],
              "day",
              "[]",
            );
          const isInWeekWithSessionDate = momentRangesOverlap(
            [moment(session.startDate), moment(session.endDate)],
            [moment(date).startOf("week"), moment(date).endOf("week")],
          );
          return {
            className: classNames(
              "rounded-none border border-solid border-neutral-3",
              {
                "bg-neutral-2": isInSession && !isInSelection,
                "cursor-pointer": canEdit && isInSession,
                "bg-neutral-3 cursor-default text-transparent pointer-events-none":
                  !isInSession,
                "bg-aqua-1 cursor-pointer": isInSelection,
                hidden: !isInWeekWithSessionDate,
                "text-black":
                  moment(date).isSame(selectedMonth, "month") && isInSession,
              },
            ),
            onMouseDown: canEdit
              ? () => handlePointerDown(moment(date))
              : undefined,
            onPointerEnter: canEdit
              ? () => handlePointerEnter(moment(date))
              : undefined,
          };
        }}
        consistentWeeks={false}
        withHeader={false}
        highlightToday={false}
        firstDayOfWeek={0}
        withDragSlotSelect={canEdit}
        onDayClick={
          canEdit
            ? (date) =>
                openCreateSectionModal(
                  moment(date).startOf("day"),
                  moment(date).endOf("day"),
                )
            : undefined
        }
        onSlotDragEnd={
          canEdit
            ? (rangeStart, rangeEnd) =>
                openCreateSectionModal(
                  moment(rangeStart).startOf("day"),
                  moment(rangeEnd).endOf("day"),
                )
            : undefined
        }
        onEventClick={(event) => {
          const section = event.payload as Section;
          if (section.type !== "COMMON") {
            router.push(`/sessions/${session.id}/sections/${section.id}`);
          } else if (canEdit) {
            // COMMON sections have no schedule page to open
            openUpdateSectionModal(section.id);
          }
        }}
        renderEvent={canEdit ? renderEditableEvent : undefined}
        // Leaves room for the edit button, so it doesn't cover the end of long names
        renderEventBody={
          canEdit
            ? (event) => (
                <span className="block min-w-0 truncate mr-5">{event.title}</span>
              )
            : undefined
        }
        moreEventsProps={{
          classNames: {
            moreEventsDropdown: "rounded-sm",
          },
          // Keeps the dropdown below the edit modal opened from it
          popoverProps: { zIndex: getDefaultZIndex("app") },
        }}
      />
    </Paper>
  );
}
