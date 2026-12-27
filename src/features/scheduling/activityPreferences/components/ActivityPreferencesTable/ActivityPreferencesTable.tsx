"use client";

import attendeeDirectoryQueriesOptions from "@/features/sessions/attendees/hooks/attendeeDirectoryQueriesOptions";
import { activityPreferencesQueryOptions } from "@/hooks/activityPreferences/useActivityPreferences";
import { Name } from "@/types/people/personTypes";
import { AgeGroup, PersonDirectory } from "@/types/sessions/sessionTypes";
import { UUIDV4, UUIDV4Schema } from "@/types/utils/idTypes";
import { objectEntries, objectKeys } from "@/utils/types/typeUtils";
import { useSuspenseQueries } from "@tanstack/react-query";
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  useReactTable,
} from "@tanstack/react-table";
import { useMemo } from "react";
import * as SchedulingUtils from "@/types/scheduling/schedulingUtils";
import * as SessionUtils from "@/types/sessions/sessionUtils";
import { sectionScheduleQueryOptions } from "@/hooks/schedules/useSectionSchedule";
import { ActionIcon, NumberInput, ScrollArea, Table, Text, Tooltip } from "@mantine/core";
import { sessionQueryOptions } from "@/hooks/sessions/useSession";
import { useForm } from "@tanstack/react-form";
import { getFullName } from "@/types/people/personUtils";
import {
  isBundleActivity,
  isBundleSectionSchedule,
  isIndividualActivityAssignments,
  isJamboreeActivity,
  isNonBunkJamboreeSectionSchedule,
} from "@/types/scheduling/schedulingTypeGuards";
import {
  BunkActivityPreferences,
  IndividualActivityPreferences,
} from "@/types/scheduling/schedulingTypes";
import { objectEntriesWithNumberKeys } from "@/utils/stringUtils";
import classNames from "classnames";
import z from "zod";
import useUpdateActivityPreferences from "../../hooks/useUpdateActivityPreferences";
import { MdSave } from "react-icons/md";
import ActivityPreferencesTableContent from "./ActivityPreferencesTableContent";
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
