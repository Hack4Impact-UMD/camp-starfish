import { PDFDownloadLink } from "@react-pdf/renderer";
import DaySchedulePDF from "./DaySchedulePDF";
import useAttendeeList from "@/hooks/attendees/useAttendeeList";
import useSection from "@/hooks/sections/useSection";
import { cloneElement, useMemo } from "react";
import useSectionSchedule, {
  ScheduleVersion,
} from "@/hooks/schedules/useSectionSchedule";
import {
  Attendee,
  Bunk,
  Freeplay,
  Section,
} from "@/types/sessions/sessionTypes";
import {
  ProgramArea,
  SectionSchedule,
} from "@/types/scheduling/schedulingTypes";
import { Button } from "@mantine/core";
import useNotifications from "@/features/notifications/useNotifications";
import { MdOpenInNew } from "react-icons/md";
import { isBundleSectionSchedule } from "@/types/scheduling/schedulingTypeGuards";
import useProgramAreaBatch from "@/hooks/programAreas/useProgramAreaBatch";
import { Moment } from "moment";
import useBunkList from "@/hooks/bunks/useBunkList";
import freeplayListQueryOptions from "@/features/scheduling/freeplays/hooks/freeplayListQueryOptions";
import { useInfiniteQuery } from "@tanstack/react-query";

const baseExportButton = <Button rightSection={<MdOpenInNew />}>EXPORT</Button>;

interface DownloadDaySchedulePDFButtonProps {
  sessionId: string;
  sectionId: string;
  date: Moment;
  /** Disables the export, e.g. while there are unsaved edits, since the PDF is built from the saved schedule. */
  disabled?: boolean;
  /** Which saved schedule to export: STAFF can only read the published one. */
  scheduleVersion?: ScheduleVersion;
}

export default function DownloadDaySchedulePDFButton(
  props: DownloadDaySchedulePDFButtonProps,
) {
  const {
    sessionId,
    sectionId,
    date,
    disabled = false,
    scheduleVersion = "draft",
  } = props;

  const attendeesQuery = useAttendeeList(sessionId);
  const sectionQuery = useSection(sessionId, sectionId);
  const scheduleQuery = useSectionSchedule(
    sessionId,
    sectionId,
    true,
    scheduleVersion,
  );
  const freeplayQuery = useInfiniteQuery(
    freeplayListQueryOptions(sessionId, {
      where: [
        {
          fieldPath: "date",
          operation: ">=",
          value: date.clone().startOf("day"),
        },
        {
          fieldPath: "date",
          operation: "<=",
          value: date.clone().endOf("day"),
        },
      ],
    }),
  );
  const bunksQuery = useBunkList(sessionId);

  const programAreaIds = useMemo(() => {
    if (!scheduleQuery.data || !isBundleSectionSchedule(scheduleQuery.data))
      return [];
    const programAreaIds = new Set<string>();
    Object.values(scheduleQuery.data.blocks).forEach((block) =>
      Object.values(block.activities).forEach((activity) =>
        programAreaIds.add(activity.programAreaId),
      ),
    );
    return Array.from(programAreaIds);
  }, [scheduleQuery.data]);
  const programAreasQuery = useProgramAreaBatch(programAreaIds);

  const notifications = useNotifications();

  if (disabled) {
    // A plain button, not wrapped in the download link, so clicking can't download
    return cloneElement(baseExportButton, { disabled: true });
  } else if (
    attendeesQuery.status === "error" ||
    freeplayQuery.status === "error" ||
    sectionQuery.status === "error" ||
    scheduleQuery.status === "error" ||
    programAreasQuery.status === "error" ||
    bunksQuery.status === "error"
  ) {
    return cloneElement(baseExportButton, {
      onClick: () =>
        notifications.error("Failed to generate PDF. Please try again later."),
    });
  } else if (scheduleQuery.data === null) {
    // No published copy to export (section published before published copies existed)
    return cloneElement(baseExportButton, { disabled: true });
  } else if (
    attendeesQuery.status === "pending" ||
    freeplayQuery.status === "pending" ||
    sectionQuery.status === "pending" ||
    scheduleQuery.status === "pending" ||
    // Without program areas to load, the query is disabled and stays pending
    (programAreaIds.length > 0 && programAreasQuery.status === "pending") ||
    bunksQuery.status === "pending"
  ) {
    return cloneElement(baseExportButton, { loading: true });
  }
  return (
    <DownloadDaySchedulePDFButtonContent
      attendees={attendeesQuery.data}
      section={sectionQuery.data}
      schedule={scheduleQuery.data}
      freeplay={freeplayQuery.data[0] ?? null}
      programAreas={programAreasQuery.data}
      bunks={bunksQuery.data}
    />
  );
}

interface DownloadDaySchedulePDFButtonContentProps {
  attendees: Attendee[];
  section: Section;
  schedule: SectionSchedule;
  freeplay: Freeplay | null;
  programAreas?: ProgramArea[];
  bunks: Bunk[];
}

function DownloadDaySchedulePDFButtonContent(
  props: DownloadDaySchedulePDFButtonContentProps,
) {
  const { attendees, section, schedule, freeplay, programAreas, bunks } = props;

  const { admins, staff, campers } = useMemo(
    () => ({
      staff: attendees.filter((att) => att.role === "STAFF"),
      admins: attendees.filter((att) => att.role === "ADMIN"),
      campers: attendees.filter((att) => att.role === "CAMPER"),
    }),
    [attendees],
  );

  return (
    <PDFDownloadLink
      document={
        <DaySchedulePDF
          admins={admins}
          campers={campers}
          freeplay={freeplay}
          schedule={schedule}
          sectionName={section.name}
          staff={staff}
          programAreas={programAreas}
          bunks={bunks}
        />
      }
      fileName={`${section.name}.pdf`}
    >
      {baseExportButton}
    </PDFDownloadLink>
  );
}
