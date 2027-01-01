import {
  BunkActivityPreferences,
  BunkJamboreeSectionSchedule,
} from "@/types/scheduling/schedulingTypes";
import { UUIDV4 } from "@/types/utils/idTypes";
import { ActivityPreferencesFormValueSchema, BunkAssignmentsActivityPreferencesFormKey } from "./formValidators";
import { useSuspenseInfiniteQuery } from "@tanstack/react-query";
import { bunkListQueryOptions } from "@/hooks/bunks/useBunkList";
import { useMemo } from "react";
import { objectEntries, objectKeys, objectValues } from "@/utils/types/typeUtils";
import { useForm } from "@tanstack/react-form";
import useUpdateActivityPreferences from "../../hooks/useUpdateActivityPreferences";
import {
  createColumnHelper,
  getCoreRowModel,
  useReactTable,
} from "@tanstack/react-table";
import * as SchedulingUtils from "@/types/scheduling/schedulingUtils";
import { NumberInput } from "@mantine/core";
import ActivityPreferencesTableContent from "./ActivityPreferencesTableContent";
import { BunkAssignmentsActivityPreferencesFormDataSchema } from "./formValidators";

type BunkAssignmentsActivityPreferencesTableProps = {
  sessionId: string;
  sectionId: string;
  sectionSchedule: BunkJamboreeSectionSchedule;
  activityPreferences: BunkActivityPreferences;
};

interface BunkAssignmentsActivityPreferencesTableRow {
  bunkId: UUIDV4;
  bunkNum: number;
}

export default function BunkActivityActivityPreferencesTable(
  props: BunkAssignmentsActivityPreferencesTableProps,
) {
  const { sessionId, sectionId, sectionSchedule, activityPreferences } = props;

  // @ts-expect-error - this call site never uses the fields that are on useInfiniteQuery, but not useSuspenseInfiniteQuery
  const bunksQuery = useSuspenseInfiniteQuery(bunkListQueryOptions(sessionId));
  const bunks = bunksQuery.data;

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
    BunkAssignmentsActivityPreferencesFormKey,
    number | string
  > = {};
  // Bunks without saved preferences still need a valid (empty) value, or the form can't be saved
  bunks.forEach((bunk) =>
    objectKeys(blockIdByActivityId).forEach(
      (activityId) => (defaultValues[`${bunk.bunkId}_${activityId}`] = ""),
    ),
  );
  objectValues(activityPreferences.blocks).forEach((blockPrefs) =>
    objectEntries(blockPrefs).forEach(([bunkId, bunkPrefs]) =>
      objectEntries(bunkPrefs).forEach(
        ([activityId, pref]) =>
          (defaultValues[`${bunkId}_${activityId}`] =
            pref === Infinity ? "" : pref),
      ),
    ),
  );

  const updateActivityPreferencesMutation = useUpdateActivityPreferences();

  const form = useForm({
    defaultValues,
    validators: {
      onSubmit: BunkAssignmentsActivityPreferencesFormDataSchema,
    },
    onSubmit: async ({ value, formApi }) => {
      const valResult =
        BunkAssignmentsActivityPreferencesFormDataSchema.safeParse(value);
      if (!valResult.success) {
        throw new Error("Invalid input");
      }
      const data = valResult.data;

      const updates: Record<`${UUIDV4}.${UUIDV4}.${UUIDV4}`, number> = {};
      objectEntries(data).forEach(([key, pref]) => {
        const parts = key.split("_");
        const bunkId = parts[0] as UUIDV4;
        const activityId = parts[1] as UUIDV4;
        if (!formApi.getFieldMeta(key)?.isDefaultValue) {
          updates[
            `${blockIdByActivityId[activityId]}.${bunkId}.${activityId}`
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

  const data: BunkAssignmentsActivityPreferencesTableRow[] = useMemo(
    () =>
      bunks.map((bunk) => ({
        bunkId: bunk.bunkId,
        bunkNum: bunk.bunkNum
      })),
    [bunks],
  );

  const columns = useMemo(() => {
    const columnHelper =
      createColumnHelper<BunkAssignmentsActivityPreferencesTableRow>();
    return [
      columnHelper.accessor((row) => `Bunk ${row.bunkNum}`, {
        id: "bunk",
        header: "Bunk",
      }),
      ...SchedulingUtils.getBlocksInOrder(sectionSchedule.blocks).map(
        ([blockId, block], i) => {
          const activities = SchedulingUtils.getActivitiesInOrder(
            block.activities,
          );
          return columnHelper.group({
            header: `Block ${SchedulingUtils.getBlockIndexFromNum(i)}`,
            id: blockId,
            columns: activities.map(([activityId, activity]) =>
              columnHelper.accessor(
                (row) => form.getFieldValue(`${row.bunkId}_${activityId}`),
                {
                  id: activityId,
                  header: SchedulingUtils.getActivityName(activity),
                  cell: (props) => (
                    <form.Field
                      name={props.cell.id as `${UUIDV4}_${UUIDV4}`}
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
                          placeholder={`1-${activities.length}`}
                          onChange={field.handleChange}
                          min={1}
                          max={activities.length}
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
  }, [sectionSchedule, form]);

  const table = useReactTable({
    data,
    columns,
    getCoreRowModel: getCoreRowModel(),
    getRowId: (row) => row.bunkId,
  });

  return <ActivityPreferencesTableContent table={table} form={form} />;
}
