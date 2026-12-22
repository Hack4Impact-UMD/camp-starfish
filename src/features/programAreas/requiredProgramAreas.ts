import { OCP_CHAT_PROGRAM_AREA_ID, SWIM_PROGRAM_AREA_ID } from "@/features/scheduling/validation/constants";
import { ProgramArea } from "@/types/scheduling/schedulingTypes";
import { AgeGroup } from "@/types/sessions/sessionTypes";

export interface RequiredProgramArea {
  id: string;
  /** Name given to the area when it's created. Admins can rename it. */
  defaultName: string;
  /** Fixed, because schedule generation assigns exactly these age groups to the area. */
  ageGroups: AgeGroup[];
  purpose: string;
}

/** Program areas that bundle schedule generation and validation look up by ID, so they can't be deleted. */
export const REQUIRED_PROGRAM_AREAS: RequiredProgramArea[] = [
  {
    id: SWIM_PROGRAM_AREA_ID,
    defaultName: "Waterfront",
    ageGroups: ["NAV", "OCP"],
    purpose: "Bundle swim blocks",
  },
  {
    id: OCP_CHAT_PROGRAM_AREA_ID,
    defaultName: "Teens",
    ageGroups: ["OCP"],
    purpose: "OCP chat",
  },
];

export function getRequiredProgramArea(id: string): RequiredProgramArea | undefined {
  return REQUIRED_PROGRAM_AREAS.find((area) => area.id === id);
}

/** Required areas that have no document yet, or whose document is marked as deleted. */
export function getMissingRequiredProgramAreas(programAreas: ProgramArea[]): RequiredProgramArea[] {
  const activeIds = new Set(programAreas.filter((area) => !area.isDeleted).map((area) => area.id));
  return REQUIRED_PROGRAM_AREAS.filter((area) => !activeIds.has(area.id));
}
