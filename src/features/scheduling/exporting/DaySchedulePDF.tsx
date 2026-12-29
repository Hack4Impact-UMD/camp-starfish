import { Document, Page } from "@react-pdf/renderer";
import {
  AdminAttendee,
  Bunk,
  CamperAttendee,
  Freeplay,
  StaffAttendee,
} from "@/types/sessions/sessionTypes";
import { ProgramArea, SectionSchedule } from "@/types/scheduling/schedulingTypes";
import CamperGrid from "@/features/scheduling/exporting/CamperGrid";
import BlockRatiosGrid from "@/features/scheduling/exporting/BlockRatiosGrid";
import CounselorGrid from "@/features/scheduling/exporting/CounselorGrid";
import ProgramAreaGrid from "@/features/scheduling/exporting/ProgramAreaGrid";
import { isBundleSectionSchedule } from "@/types/scheduling/schedulingTypeGuards";

interface DaySchedulePDFProps {
  schedule: SectionSchedule;
  /** null when no freeplay has been made for the day */
  freeplay: Freeplay | null;
  campers: CamperAttendee[];
  staff: StaffAttendee[];
  admins: AdminAttendee[];
  programAreas?: ProgramArea[];
  sectionName: string;
  bunks: Bunk[];
}

export default function DaySchedulePDF(props: DaySchedulePDFProps) {
  const { schedule, freeplay, campers, staff, admins, sectionName, programAreas, bunks } = props;

  return (
    <Document>
      <Page size="A4">
        <CamperGrid
          schedule={schedule}
          freeplay={freeplay}
          campers={campers}
          staff={staff}
          bunks={bunks}
        />
        <BlockRatiosGrid
          schedule={schedule}
          campers={campers}
          staff={staff}
          admins={admins}
          bunks={bunks}
        />
        <CounselorGrid
          schedule={schedule}
          freeplay={freeplay}
          campers={campers}
          counselors={staff}
        />
        {isBundleSectionSchedule(schedule) && programAreas && <ProgramAreaGrid schedule={schedule} sectionName={sectionName} programAreas={programAreas} />}
      </Page>
    </Document>
  );
}
