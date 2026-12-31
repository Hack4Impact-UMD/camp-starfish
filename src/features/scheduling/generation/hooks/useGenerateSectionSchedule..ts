import { sectionQueryOptions } from "@/hooks/sections/useSection";
import { isSchedulingSection } from "@/types/sessions/sessionTypeGuards";
import { QueryClient, useMutation } from "@tanstack/react-query";
import { generateBundleSchedule } from "../generateBundleSchedule";
import { BundleSectionSchedule, BunkActivityPreferences, BunkJamboreeSectionSchedule, IndividualActivityPreferences, NonBunkJamboreeSectionSchedule, SectionSchedule } from "@/types/scheduling/schedulingTypes";
import { generateBunkJamboreeSchedule } from "../generateBunkJamboreeSchedule";
import { generateNonBunkJamboreeSchedule } from "../generateNonBunkJamboreeSchedule";
import { attendeeListQueryOptions } from "@/hooks/attendees/useAttendeeList";
import { activityPreferencesQueryOptions } from "@/hooks/activityPreferences/useActivityPreferences";
import { getSectionScheduleDoc } from "@/data/firestore/sectionSchedules";
import { getUseDaysOffScheduleOptions } from "@/hooks/daysOffSchedules/useDaysOffSchedule";
import { Section } from "@/types/sessions/sessionTypes";
import { getUseSectionListOptions } from "@/hooks/sections/useSectionList";
import { bunkListQueryOptions } from "@/hooks/bunks/useBunkList";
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
  // Always refetch: preferences, days off, attendees or bunks may have been changed by another admin since they were cached
  const section = await client.fetchQuery({ ...sectionQueryOptions(sessionId, sectionId), staleTime: 0 });

  if (!isSchedulingSection(section)) {
    throw new ScheduleGenerationError("This is a common section, so it doesn't have a schedule to generate.");
  }

  const baseline = await getSectionScheduleDoc(sessionId, sectionId);
  let schedule: SectionSchedule;
  switch (section.type) {
    case "BUNDLE":
      const firstBundleOfSession = (await client.fetchInfiniteQuery({
        ...getUseSectionListOptions(sessionId, {
          where: [{ fieldPath: "type", operation: "==", value: "BUNDLE" }],
          orderBy: [{ fieldPath: "startDate", direction: "asc" }],
          limit: 1
        }),
        staleTime: 0
      })).pages[0].docs[0] as Section;
      const isFirstBundleOfSession = firstBundleOfSession.id === sectionId;
      schedule = generateBundleSchedule({
        attendees: (await client.fetchInfiniteQuery({ ...attendeeListQueryOptions(sessionId), staleTime: 0 })).pages.flatMap(page => page.docs),
        camperActivityPreferences: await client.fetchQuery({ ...activityPreferencesQueryOptions(req), staleTime: 0 }) as IndividualActivityPreferences,
        currentSchedule: baseline as BundleSectionSchedule,
        daysOffSchedule: await client.fetchQuery({ ...getUseDaysOffScheduleOptions(sessionId), staleTime: 0 }),
        section,
        isFirstBundleOfSession
      });
      break;
    case "BUNK-JAMBO":
      schedule = generateBunkJamboreeSchedule({
        attendees: (await client.fetchInfiniteQuery({ ...attendeeListQueryOptions(sessionId), staleTime: 0 })).pages.flatMap(page => page.docs),
        bunkActivityPreferences: await client.fetchQuery({ ...activityPreferencesQueryOptions(req), staleTime: 0 }) as BunkActivityPreferences,
        bunks: (await client.fetchInfiniteQuery({ ...bunkListQueryOptions(sessionId), staleTime: 0 })).pages.flatMap(page => page.docs),
        currentSchedule: baseline as BunkJamboreeSectionSchedule,
        daysOffSchedule: await client.fetchQuery({ ...getUseDaysOffScheduleOptions(sessionId), staleTime: 0 }),
        section
      });
      break;
    case "NON-BUNK-JAMBO":
      schedule = generateNonBunkJamboreeSchedule({
        attendees: (await client.fetchInfiniteQuery({ ...attendeeListQueryOptions(sessionId), staleTime: 0 })).pages.flatMap(page => page.docs),
        currentSchedule: baseline as NonBunkJamboreeSectionSchedule,
        sectionActivityPreferences: await client.fetchQuery({ ...activityPreferencesQueryOptions(req), staleTime: 0 }) as IndividualActivityPreferences,
        daysOffSchedule: await client.fetchQuery({ ...getUseDaysOffScheduleOptions(sessionId), staleTime: 0 }),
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