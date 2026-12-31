import { DaysOffWarning } from "@/features/scheduling/generation/generateDaysOffSchedule";
import { UUIDV4 } from "@/types/utils/idTypes";

const DAY_FORMAT = "ddd, MMM D";

export function getDaysOffWarningMessage(warning: DaysOffWarning, getName: (counselorId: number) => string, getBunkNum: (bunkId: UUIDV4) => number): string {
  const getNames = (counselorIds: number[]) => counselorIds.map(getName).join(", ");
  switch (warning.code) {
    case "NO_SESSION_DAYS":
      return "The session has no days. Check its start and end dates.";
    case "NO_COUNSELORS":
      return "The session has no staff or admins to give days off to.";
    case "COUNSELORS_WITHOUT_ANY_DAY_OFF":
      return `No day off in the whole session: ${getNames(warning.counselorIds)}.`;
    case "COUNSELORS_WITHOUT_DAY_OFF": {
      const { days, isPartial } = warning.week;
      const range = days.length === 1 ? days[0].format(DAY_FORMAT) : `${days[0].format(DAY_FORMAT)} – ${days[days.length - 1].format(DAY_FORMAT)}`;
      return `No day off in the ${isPartial ? "partial week" : "week"} of ${range}: ${getNames(warning.counselorIds)}.`;
    }
    case "BUNK_WITHOUT_COUNSELORS":
      return `All staff in bunk ${getBunkNum(warning.bunkId)} are off on ${warning.day.format(DAY_FORMAT)}.`;
    case "SECTION_WITHOUT_COUNSELORS":
      return `Every counselor has a day off during ${warning.section.name}, so nobody can be scheduled for it. A day off makes a counselor unavailable for the whole section.`;
    case "SECTION_WITHOUT_ADMINS":
      return `Every admin has a day off during ${warning.section.name}, so its activities won't have an administrator.`;
    case "PROGRAM_AREA_WITHOUT_COUNSELORS":
      return `All program counselors for ${warning.programAreaId} have a day off during ${warning.section.name}, so none can be scheduled for it: ${getNames(warning.counselorIds)}.`;
    case "YES_YES_DAYS_OFF_DIFFER":
      return `These counselors are on each other's yes-yes lists but have different days off: ${getNames(warning.counselorIds)}.`;
    case "YES_YES_NOT_MUTUAL":
      return `${getName(warning.counselorId)} has ${getName(warning.listedCounselorId)} on their yes-yes list, but not the other way around, so their days off aren't matched.`;
  }
}
