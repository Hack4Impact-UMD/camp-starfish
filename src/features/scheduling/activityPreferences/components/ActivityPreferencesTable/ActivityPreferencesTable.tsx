"use client";

import { activityPreferencesQueryOptions } from "@/hooks/activityPreferences/useActivityPreferences";
import { AgeGroup } from "@/types/sessions/sessionTypes";
import { useSuspenseQueries } from "@tanstack/react-query";
import { sectionScheduleQueryOptions } from "@/hooks/schedules/useSectionSchedule";
import {
  BunkActivityPreferences,
  IndividualActivityPreferences,
} from "@/types/scheduling/schedulingTypes";
import IndividualAssignmentsActivityPreferencesTable from "./IndividualAssignmentsActivityPreferencesTable";
import BunkAssignmentsActivityPreferencesTable from "./BunkAssignmentsActivityPreferencesTable";

interface ActivityPreferencesTableProps {
  sessionId: string;
  sectionId: string;
  ageGroup?: AgeGroup; // only required for Bundle sections
}

export default function ActivityPreferencesTable(
  props: ActivityPreferencesTableProps,
) {
  const { sessionId, sectionId, ageGroup } = props;

  const [activityPreferencesQuery, sectionScheduleQuery] =
    useSuspenseQueries({
      queries: [
        activityPreferencesQueryOptions({ sessionId, sectionId }),
        sectionScheduleQueryOptions(sessionId, sectionId),
      ],
    });
  const activityPreferences = activityPreferencesQuery.data;
  const sectionSchedule = sectionScheduleQuery.data;

  if (sectionSchedule.type === "BUNDLE" && !ageGroup) {
    throw new Error("Missing age group");
  }

  switch (sectionSchedule.type) {
    case "BUNDLE":
    case "NON-BUNK-JAMBO":
      return <IndividualAssignmentsActivityPreferencesTable sessionId={sessionId} sectionId={sectionId} sectionSchedule={sectionSchedule} activityPreferences={activityPreferences as IndividualActivityPreferences} ageGroup={ageGroup} />;
    case "BUNK-JAMBO":
      return <BunkAssignmentsActivityPreferencesTable sessionId={sessionId} sectionId={sectionId} sectionSchedule={sectionSchedule} activityPreferences={activityPreferences as BunkActivityPreferences} />;
    default:
      throw new Error("Invalid section schedule type");
  }
}
