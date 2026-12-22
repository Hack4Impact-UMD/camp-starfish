import { sectionQueryOptions } from "@/hooks/sections/useSection";
import { isSchedulingSection } from "@/types/sessions/sessionTypeGuards";
import { QueryClient, useMutation } from "@tanstack/react-query";
import { generateBundleSchedule } from "../generateBundleSchedule";
import { BundleSectionSchedule, BunkJamboreeSectionSchedule, NonBunkJamboreeSectionSchedule, SectionSchedule } from "@/types/scheduling/schedulingTypes";
import { generateBunkJamboreeSchedule } from "../generateBunkJamboreeSchedule";
import { generateNonBunkJamboreeSchedule } from "../generateNonBunkJamboreeSchedule";
import { attendeeListQueryOptions } from "@/hooks/attendees/useAttendeeList";
import { getUseActivityPreferencesOptions } from "@/hooks/activityPreferences/useActivityPreferences";
import { getSectionScheduleDoc } from "@/data/firestore/sectionSchedules";
import { getUseDaysOffScheduleOptions } from "@/hooks/daysOffSchedules/useDaysOffSchedule";
import { Section } from "@/types/sessions/sessionTypes";
import { getUseSectionListOptions } from "@/hooks/sections/useSectionList";
import { getUseBunkListOptions } from "@/hooks/bunks/useBunkList";
import { isNotFoundError } from "@/data/firestore/firestoreClientOperations";

interface GenerateSectionScheduleRequest {
  sessionId: string;
  sectionId: string;
}

/** Thrown when trying again won't help. The message explains why and is ready to display. */
export class ScheduleGenerationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ScheduleGenerationError";
  }
}

async function generateSectionSchedule(req: GenerateSectionScheduleRequest, client: QueryClient): Promise<{ schedule: SectionSchedule; baseline: SectionSchedule }> {
  const { sessionId, sectionId } = req;
  const section = await client.ensureQueryData(sectionQueryOptions(sessionId, sectionId));

  if (!isSchedulingSection(section)) {
    throw new ScheduleGenerationError("This is a common section, so it doesn't have a schedule to generate.");
  }

  const baseline = await getSectionScheduleDoc(sessionId, sectionId);
  let schedule: SectionSchedule;
  switch (section.type) {
    case "BUNDLE":
      const firstBundleOfSession = (await client.ensureInfiniteQueryData(getUseSectionListOptions(sessionId, {
        where: [{ fieldPath: "type", operation: "==", value: "BUNDLE" }],
        orderBy: [{ fieldPath: "startDate", direction: "asc" }],
        limit: 1
      }))).pages[0].docs[0] as Section;
      const isFirstBundleOfSession = firstBundleOfSession.id === sectionId;
      schedule = generateBundleSchedule({
        attendees: (await client.ensureInfiniteQueryData(attendeeListQueryOptions(sessionId))).pages.flatMap(page => page.docs),
        camperActivityPreferences: await client.ensureQueryData(getUseActivityPreferencesOptions(req)),
        currentSchedule: baseline as BundleSectionSchedule,
        daysOffSchedule: await client.ensureQueryData(getUseDaysOffScheduleOptions(sessionId)),
        section,
        isFirstBundleOfSession
      });
      break;
    case "BUNK-JAMBO":
      schedule = generateBunkJamboreeSchedule({
        attendees: (await client.ensureInfiniteQueryData(attendeeListQueryOptions(sessionId))).pages.flatMap(page => page.docs),
        bunkActivityPreferences: await client.ensureQueryData(getUseActivityPreferencesOptions(req)),
        bunks: (await client.ensureInfiniteQueryData(getUseBunkListOptions(sessionId))).pages.flatMap(page => page.docs),
        currentSchedule: baseline as BunkJamboreeSectionSchedule,
        daysOffSchedule: await client.ensureQueryData(getUseDaysOffScheduleOptions(sessionId)),
        section
      });
      break;
    case "NON-BUNK-JAMBO":
      schedule = generateNonBunkJamboreeSchedule({
        attendees: (await client.ensureInfiniteQueryData(attendeeListQueryOptions(sessionId))).pages.flatMap(page => page.docs),
        currentSchedule: baseline as NonBunkJamboreeSectionSchedule,
        sectionActivityPreferences: await client.ensureQueryData(getUseActivityPreferencesOptions(req)),
        daysOffSchedule: await client.ensureQueryData(getUseDaysOffScheduleOptions(sessionId)),
        section
      });
      break;
  }
  return { schedule, baseline };
}

export default function useGenerateSectionSchedule() {
  return useMutation({
    mutationFn: async (req: GenerateSectionScheduleRequest, { client }) => {
      try {
        return await generateSectionSchedule(req, client);
      } catch (error) {
        if (isNotFoundError(error)) {
          throw new ScheduleGenerationError("The schedule can't be generated because some of the section's or session's saved data is missing. Reload the page to check that the section still exists.");
        }
        throw error;
      }
    }
  })
}