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
  isJamboreeActivity,
} from "@/types/scheduling/schedulingTypeGuards";
import {
  IndividualActivityPreferences,
} from "@/types/scheduling/schedulingTypes";
import { objectEntriesWithNumberKeys } from "@/utils/stringUtils";
import classNames from "classnames";
import z from "zod";
import useUpdateActivityPreferences from "../../hooks/useUpdateActivityPreferences";
import { MdSave } from "react-icons/md";

interface ActivityPreferencesTableProps {
  sessionId: string;
  sectionId: string;
  ageGroup?: AgeGroup; // only required for Bundle sections
}

interface IndividualAssignmentsActivityPreferencesTableRow {
  assigneeId: number;
  name: Name;
}
//interface BunkAssignmentsActivityPreferencesTableRow {
//  assigneeId: UUIDV4;
//}
type ActivityPreferencesTableRow =
  IndividualAssignmentsActivityPreferencesTableRow; // | BunkAssignmentsActivityPreferencesTableRow;

const ActivityPreferencesFormKeySchema = z.templateLiteral([
  z.number(),
  "_",
  UUIDV4Schema,
]);
type ActivityPreferencesFormKey = z.infer<
  typeof ActivityPreferencesFormKeySchema
>;
const ActivityPreferencesFormValueSchema = z.union([
  z.number().int().min(1),
  z.string().length(0),
]);
const ActivityPreferenceFormDataSchema = z.record(
  ActivityPreferencesFormKeySchema,
  ActivityPreferencesFormValueSchema,
);

export default function ActivityPreferencesTable(
  props: ActivityPreferencesTableProps,
) {
  const { sessionId, sectionId } = props;

  const [activityPrefsQuery, sectionScheduleQuery, sessionQuery] =
    useSuspenseQueries({
      queries: [
        activityPreferencesQueryOptions({ sessionId, sectionId }),
        sectionScheduleQueryOptions(sessionId, sectionId),
        sessionQueryOptions(sessionId),
      ],
    });
  const activityPrefs =
    activityPrefsQuery.data as IndividualActivityPreferences;
  const sectionSchedule = sectionScheduleQuery.data;
  const session = sessionQuery.data;

  const blockIdByActivityId = useMemo(() => {
    const blockIdByActivityId: Record<UUIDV4, UUIDV4> = {};
    objectEntries(sectionSchedule.blocks).forEach(([blockId, block]) => {
      objectKeys(block.activities).forEach((activityId) => blockIdByActivityId[activityId] = blockId);
    })
    return blockIdByActivityId;
  }, [sectionSchedule]);

  const attendeeDirectoryQuery = useSuspenseQueries(
    // @ts-expect-error - refer to comment in queryUtils.ts
    attendeeDirectoryQueriesOptions(sessionId),
  );
  const attendeeDirectory = attendeeDirectoryQuery.data as Omit<
    PersonDirectory,
    "page"
  >;

  if (sectionSchedule.type === "BUNDLE" && !props.ageGroup) {
    throw new Error("Missing age group");
  }
  const ageGroup =
    sectionSchedule.type === "BUNDLE" ? props.ageGroup : undefined;
  const camperIds = useMemo(
    () => SessionUtils.camperIds(session, ageGroup),
    [session, ageGroup],
  );

  const defaultValues: Record<ActivityPreferencesFormKey, number | string> = {};
  objectEntries(activityPrefs.blocks).forEach(([blockId, blockPrefs]) =>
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
      onSubmit: ActivityPreferenceFormDataSchema,
    },
    onSubmit: async ({ value, formApi }) => {
      const valResult = ActivityPreferenceFormDataSchema.safeParse(value);
      if (!valResult.success) { throw new Error("Invalid input"); }
      const data = valResult.data;

      const updates: Record<`${UUIDV4}.${number}.${UUIDV4}`, number> = {};
      objectEntries(data).forEach(([key, pref]) => {
        const parts = key.split('_');
        const camperId = Number(parts[0]);
        const activityId = parts[1] as UUIDV4;
        if (!formApi.getFieldMeta(key)?.isDefaultValue) {
          updates[`${blockIdByActivityId[activityId]}.${camperId}.${activityId}`] = typeof pref === "number" ? pref : Infinity;
        }
      });
      await updateActivityPreferencesMutation.mutateAsync({
        sessionId,
        sectionId,
        updates
      });
    },
  });

  const data: IndividualAssignmentsActivityPreferencesTableRow[] =
    useMemo(() => {
      const data: IndividualAssignmentsActivityPreferencesTableRow[] =
        camperIds.map((camperId) => {
          return {
            assigneeId: camperId,
            name: attendeeDirectory[camperId].name,
          };
        });
      return data;
    }, [attendeeDirectory, camperIds]);

  const columns = useMemo(() => {
    const columnHelper = createColumnHelper<ActivityPreferencesTableRow>();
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
                (row) => form.getFieldValue(`${row.assigneeId}_${activityId}`),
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
    getRowId: (row) => String(row.assigneeId),
  });

  return (
    <>
      <div className="flex flex-row justify-end">
        <form.Subscribe
          selector={(state) => [state.canSubmit, state.isSubmitting]}
        >
          {([canSubmit, isSubmitting]) => (
            <Tooltip label="Save">
              <ActionIcon color="aqua" disabled={!canSubmit || isSubmitting} loading={isSubmitting} onClick={form.handleSubmit}>
                <MdSave size={30} />
              </ActionIcon>
            </Tooltip>
          )}  
        </form.Subscribe>
      </div>
      <ScrollArea h={2000}>
        <Table.ScrollContainer minWidth={1000}>
          <Table
            striped={false}
            highlightOnHover
            withTableBorder
            withColumnBorders
            verticalSpacing="sm"
          >
            <Table.Thead className="bg-gray-1">
              {table.getHeaderGroups().map((hg, rowIndex, allRows) => (
                <Table.Tr key={hg.id}>
                  {hg.headers.map((header) => {
                    if (!header.isPlaceholder && rowIndex > header.column.depth)
                      return null;
                    return (
                      <Table.Th
                        key={header.id}
                        colSpan={header.colSpan}
                        rowSpan={
                          header.isPlaceholder ? allRows.length - rowIndex : 1
                        }
                        className="whitespace-nowrap text-center"
                      >
                        <Text size="sm" fw={600}>
                          {flexRender(
                            header.column.columnDef.header,
                            header.getContext(),
                          )}
                        </Text>
                      </Table.Th>
                    );
                  })}
                </Table.Tr>
              ))}
            </Table.Thead>
            <Table.Tbody>
              {table.getRowModel().rows.length === 0 ? (
                <Table.Tr>
                  <Table.Td
                    colSpan={columns.length}
                    className="text-center p-8"
                  >
                    <Text c="dimmed">No people found.</Text>
                  </Table.Td>
                </Table.Tr>
              ) : (
                table.getRowModel().rows.map((row) => (
                  <Table.Tr key={row.id}>
                    {row.getVisibleCells().map((cell) => (
                      <Table.Td
                        key={cell.id}
                        classNames={{
                          td: classNames("text-center", {
                            "p-0": !cell.id.endsWith("name"),
                          }),
                        }}
                      >
                        {flexRender(
                          cell.column.columnDef.cell,
                          cell.getContext(),
                        )}
                      </Table.Td>
                    ))}
                  </Table.Tr>
                ))
              )}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      </ScrollArea>
    </>
  );
}
