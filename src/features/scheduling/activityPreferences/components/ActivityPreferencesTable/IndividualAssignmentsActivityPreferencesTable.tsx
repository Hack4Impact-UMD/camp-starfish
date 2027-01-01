import attendeeDirectoryQueriesOptions from "@/features/sessions/attendees/hooks/attendeeDirectoryQueriesOptions";
import { sessionQueryOptions } from "@/hooks/sessions/useSession";
import {
  BundleSectionSchedule,
  IndividualActivityPreferences,
  NonBunkJamboreeSectionSchedule,
} from "@/types/scheduling/schedulingTypes";
import { AgeGroup, PersonDirectory } from "@/types/sessions/sessionTypes";
import { useSuspenseQueries, useSuspenseQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import * as SessionUtils from "@/types/sessions/sessionUtils";
import {
  isBundleActivity,
  isBundleSectionSchedule,
  isJamboreeActivity,
} from "@/types/scheduling/schedulingTypeGuards";
import { UUIDV4 } from "@/types/utils/idTypes";
import { ActivityPreferencesFormValueSchema, IndividualAssignmentsActivityPreferencesFormDataSchema, IndividualAssignmentsActivityPreferencesFormKey } from "./formValidators";
import { objectEntries, objectKeys, objectValues } from "@/utils/types/typeUtils";
import { objectEntriesWithNumberKeys } from "@/utils/stringUtils";
import useUpdateActivityPreferences from "../../hooks/useUpdateActivityPreferences";
import { useForm } from "@tanstack/react-form";
import * as SchedulingUtils from "@/types/scheduling/schedulingUtils";
import { Name } from "@/types/people/personTypes";
import {
  createColumnHelper,
  getCoreRowModel,
  useReactTable,
} from "@tanstack/react-table";
import { getFullName } from "@/types/people/personUtils";
import { NumberInput } from "@mantine/core";
import ActivityPreferencesTableContent from "./ActivityPreferencesTableContent";

type IndividualAssignmentsActivityPreferencesTableProps = {
  sessionId: string;
  sectionId: string;
  sectionSchedule: BundleSectionSchedule | NonBunkJamboreeSectionSchedule;
  activityPreferences: IndividualActivityPreferences;
  ageGroup?: AgeGroup; // only required for Bundle sections
};

interface IndividualAssignmentsActivityPreferencesTableRow {
  camperId: number;
  name: Name;
}

export default function IndividualAssignmentsActivityPreferencesTable(
  props: IndividualAssignmentsActivityPreferencesTableProps,
) {
  const { sessionId, sectionId, sectionSchedule, activityPreferences } = props;
  const ageGroup = sectionSchedule ? props.ageGroup : undefined;

  const sessionQuery = useSuspenseQuery(sessionQueryOptions(sessionId));
  const session = sessionQuery.data;

  const attendeeDirectoryQuery = useSuspenseQueries(
    // @ts-expect-error - refer to coisBundleSectionSchedulemment in queryUtils.ts
    attendeeDirectoryQueriesOptions(sessionId),
  );
  const attendeeDirectory = attendeeDirectoryQuery.data as Omit<
    PersonDirectory,
    "page"
  >;

  const camperIds = useMemo(
    () => SessionUtils.camperIds(session, ageGroup),
    [session, ageGroup],
  );

  const blockIdByActivityId = useMemo(() => {
    const blockIdByActivityId: Record<UUIDV4, UUIDV4> = {};
    objectEntries(sectionSchedule.blocks).forEach(([blockId, block]) => {
      objectKeys(block.activities).forEach(
        (activityId) => (blockIdByActivityId[activityId] = blockId),
      );
    });
    return blockIdByActivityId;
  }, [sectionSchedule]);

  const defaultValues: Record<
    IndividualAssignmentsActivityPreferencesFormKey,
    number | string
  > = {};
  // Campers without saved preferences still need a valid (empty) value, or the form can't be saved
  objectValues(sectionSchedule.blocks).forEach((block) =>
    objectEntries(block.activities).forEach(([activityId, activity]) => {
      if (isBundleActivity(activity) && activity.ageGroup !== ageGroup) return;
      camperIds.forEach(
        (camperId) => (defaultValues[`${camperId}_${activityId}`] = ""),
      );
    }),
  );
  objectEntries(activityPreferences.blocks).forEach(([blockId, blockPrefs]) =>
    objectEntriesWithNumberKeys(blockPrefs).forEach(
      ([camperId, camperPrefs]) => {
        if (
          isBundleSectionSchedule(sectionSchedule) &&
          !camperIds.includes(camperId)
        ) {
          return;
        }
        objectEntries(camperPrefs).forEach(([activityId, pref]) => {
          const activity =
            sectionSchedule.blocks[blockId].activities[activityId];
          if (isJamboreeActivity(activity) || activity.ageGroup === ageGroup) {
            defaultValues[`${camperId}_${activityId}`] =
              pref === Infinity ? "" : pref;
          }
        });
      },
    ),
  );

  const updateActivityPreferencesMutation = useUpdateActivityPreferences();

  const form = useForm({
    defaultValues,
    validators: {
      onSubmit: IndividualAssignmentsActivityPreferencesFormDataSchema,
    },
    onSubmit: async ({ value, formApi }) => {
      const valResult =
        IndividualAssignmentsActivityPreferencesFormDataSchema.safeParse(value);
      if (!valResult.success) {
        throw new Error("Invalid input");
      }
      const data = valResult.data;

      const updates: Record<`${UUIDV4}.${number}.${UUIDV4}`, number> = {};
      objectEntries(data).forEach(([key, pref]) => {
        const parts = key.split("_");
        const camperId = Number(parts[0]);
        const activityId = parts[1] as UUIDV4;
        if (!formApi.getFieldMeta(key)?.isDefaultValue) {
          updates[
            `${blockIdByActivityId[activityId]}.${camperId}.${activityId}`
          ] = typeof pref === "number" ? pref : Infinity;
        }
      });
      await updateActivityPreferencesMutation.mutateAsync({
        sessionId,
        sectionId,
        updates,
      });
    },
  });

  const data: IndividualAssignmentsActivityPreferencesTableRow[] = useMemo(
    () =>
      camperIds.map((camperId) => ({
        camperId,
        name: attendeeDirectory[camperId].name,
      })),
    [attendeeDirectory, camperIds],
  );

  const columns = useMemo(() => {
    const columnHelper =
      createColumnHelper<IndividualAssignmentsActivityPreferencesTableRow>();
    return [
      columnHelper.accessor((row) => getFullName(row.name), {
        id: "name",
        header: "Name",
      }),
      ...SchedulingUtils.getBlocksInOrder(sectionSchedule.blocks).map(
        ([blockId, block], i) => {
          const filteredActivities = SchedulingUtils.getActivitiesInOrder(
            block.activities,
          ).filter(([_activityId, activity]) =>
            isBundleActivity(activity) ? activity.ageGroup === ageGroup : true,
          );
          if (filteredActivities.length === 0) {
            return null;
          }

          return columnHelper.group({
            header: `Block ${SchedulingUtils.getBlockIndexFromNum(i)}`,
            id: blockId,
            columns: filteredActivities.map(([activityId, activity]) =>
              columnHelper.accessor(
                (row) => form.getFieldValue(`${row.camperId}_${activityId}`),
                {
                  id: activityId,
                  header: SchedulingUtils.getActivityName(activity),
                  cell: (props) => (
                    <form.Field
                      name={props.cell.id as `${number}_${UUIDV4}`}
                      validators={{
                        onBlur: ActivityPreferencesFormValueSchema,
                      }}
                    >
                      {(field) => (
                        <NumberInput
                          classNames={{ input: "rounded-none" }}
                          variant="transparent"
                          name={field.name}
                          value={field.state.value}
                          placeholder={`1-${filteredActivities.length}`}
                          onChange={field.handleChange}
                          min={1}
                          max={filteredActivities.length}
                          error={field.state.meta.errorMap.onBlur
                            ?.map((err) => err?.message)
                            .join(", ")}
                        />
                      )}
                    </form.Field>
                  ),
                },
              ),
            ),
          });
        },
      ),
    ].filter((val) => !!val);
  }, [sectionSchedule, ageGroup, form]);

  const table = useReactTable({
    data,
    columns,
    getCoreRowModel: getCoreRowModel(),
    getRowId: (row) => String(row.camperId),
  });

  return <ActivityPreferencesTableContent table={table} form={form} />;
}
