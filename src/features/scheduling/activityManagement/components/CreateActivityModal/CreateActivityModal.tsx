import useCreateActivity from "@/features/scheduling/activityManagement/hooks/createActivity/useCreateActivity";
import { CreateBundleActivityRequestSchema, CreateJamboreeActivityRequestSchema } from "@/features/scheduling/activityManagement/hooks/createActivity/createActivityValidators";
import { sectionScheduleQueryOptions } from "@/hooks/schedules/useSectionSchedule";
import { AGE_GROUPS, AgeGroup } from "@/types/sessions/sessionTypes";
import { Button, Radio, Select, Textarea, TextInput } from "@mantine/core";
import { modals, openModal } from "@mantine/modals";
import {
  useSuspenseInfiniteQuery,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { useForm } from "@tanstack/react-form";
import z from "zod";
import useNotifications from "@/features/notifications/useNotifications";
import { programAreaListQueryOptions } from "@/hooks/programAreas/useProgramAreaList";
import { ErrorBoundary } from "react-error-boundary";
import { Suspense } from "react";
import LoadingPage from "@/app/loading";
import ErrorPage from "@/app/error";
import { UUIDV4 } from "@/types/utils/idTypes";

interface CreateActivityModalProps {
  sessionId: string;
  sectionId: string;
  blockId: UUIDV4;
}

const CreateBundleActivityFormDataSchema =
  CreateBundleActivityRequestSchema.omit({
    sessionId: true,
    sectionId: true,
    blockId: true,
  });

const CreateJamboreeActivityFormDataSchema =
  CreateJamboreeActivityRequestSchema.omit({
    sessionId: true,
    sectionId: true,
    blockId: true,
  });

const CreateActivityFormDataSchema = z.union([
  CreateJamboreeActivityFormDataSchema,
  CreateBundleActivityFormDataSchema,
]);

function CreateActivityModal(props: CreateActivityModalProps) {
  const { sessionId, sectionId, blockId } = props;

  const sectionScheduleQuery = useSuspenseQuery(
    sectionScheduleQueryOptions(sessionId, sectionId),
  );
  const programAreasQuery = useSuspenseInfiniteQuery(
    programAreaListQueryOptions({
      where: [{ fieldPath: "isDeleted", operation: "==", value: false }],
    }),
  );

  // Areas saved without age groups are available to everyone
  const getProgramAreasForAgeGroup = (ageGroup: AgeGroup) =>
    programAreasQuery.data.filter(
      (area) => area.ageGroups?.includes(ageGroup) !== false,
    );

  const createActivityMutation = useCreateActivity();
  const notifications = useNotifications();

  const validationSchema =
    sectionScheduleQuery.data.type === "BUNDLE"
      ? CreateBundleActivityRequestSchema
      : CreateJamboreeActivityRequestSchema;

  const form = useForm({
    defaultValues:
      sectionScheduleQuery.data.type === "BUNDLE"
        ? {
            name: "",
            description: "",
            ageGroup: "NAV" as AgeGroup,
            programAreaId: null as string | null,
          }
        : {
            name: "",
            description: "",
          },
    validators: {
      onSubmit: CreateActivityFormDataSchema,
    },
    onSubmit: ({ value }) => {
      const validationResult = CreateActivityFormDataSchema.safeParse(value);
      if (!validationResult.success) {
        return;
      }
      createActivityMutation
        .mutateAsync(
          {
            sessionId,
            sectionId,
            blockId,
            ...validationResult.data,
          },
          { onSuccess: () => modals.close(createActivityModalId(props)) },
        )
        // Not in onError, which is skipped if the modal was closed in the meantime
        .catch((error: Error) =>
          notifications.error(error.message, "Failed to create activity"),
        );
    },
  });

  return (
    <div className="flex flex-col gap-sm">
      <form.Field
        name="name"
        key="name"
        validators={{
          onBlur: ({ value }) => {
            const validationResult =
              validationSchema.shape.name.safeParse(value);
            if (validationResult.success) return;
            return validationResult.error.issues
              .map((issue) => issue.message)
              .join(", ");
          },
        }}
      >
        {(field) => (
          <TextInput
            name={field.name}
            label="Name"
            value={field.state.value}
            onChange={(e) => field.handleChange(e.target.value)}
            onBlur={field.handleBlur}
            error={field.state.meta.errors.join(", ")}
            required
          />
        )}
      </form.Field>
      <form.Field
        name="description"
        key="description"
        validators={{
          onBlur: ({ value }) => {
            const validationResult =
              validationSchema.shape.description.safeParse(value);
            if (validationResult.success) return;
            return validationResult.error.issues
              .map((issue) => issue.message)
              .join(", ");
          },
        }}
      >
        {(field) => (
          <Textarea
            name={field.name}
            label="Description"
            value={field.state.value}
            onChange={(e) => field.handleChange(e.target.value)}
            onBlur={field.handleBlur}
            error={field.state.meta.errors.join(", ")}
            required
          />
        )}
      </form.Field>
      {sectionScheduleQuery.data.type === "BUNDLE" && (
        <>
          <form.Field name="ageGroup" key="ageGroup">
            {(field) => (
              <Radio.Group
                label="Age Group"
                value={field.state.value}
                onChange={(value: AgeGroup) => {
                  field.handleChange(value);
                  const programAreaId = form.getFieldValue("programAreaId");
                  if (
                    !getProgramAreasForAgeGroup(value).some(
                      (area) => area.id === programAreaId,
                    )
                  ) {
                    form.setFieldValue("programAreaId", null);
                  }
                }}
                onBlur={field.handleBlur}
                required
              >
                <div className="flex flex-col gap-xs">
                  {AGE_GROUPS.map((ageGroup) => (
                    <Radio key={ageGroup} value={ageGroup} label={ageGroup} />
                  ))}
                </div>
              </Radio.Group>
            )}
          </form.Field>
          <form.Field
            name="programAreaId"
            key="programAreaId"
            validators={{
              onSubmit: ({ value }) => {
                const validationResult =
                  CreateBundleActivityFormDataSchema.shape.programAreaId.safeParse(
                    value,
                  );
                if (validationResult.success) return;
                return validationResult.error.issues
                  .map((issue) => issue.message)
                  .join(", ");
              },
            }}
          >
            {(field) => (
              <form.Subscribe selector={(state) => state.values.ageGroup}>
                {(ageGroup) => (
                  <Select
                    label="Program Area"
                    data={getProgramAreasForAgeGroup(ageGroup ?? "NAV").map(
                      (programArea) => ({
                        value: programArea.id,
                        label: `${programArea.id}: ${programArea.name}`,
                      }),
                    )}
                    value={field.state.value}
                    onChange={(value) => field.handleChange(value)}
                    onBlur={field.handleBlur}
                    error={field.state.meta.errors.join(", ")}
                    required
                  />
                )}
              </form.Subscribe>
            )}
          </form.Field>
        </>
      )}
      <Button
        color="green"
        onClick={form.handleSubmit}
        loading={createActivityMutation.isPending}
      >
        Submit
      </Button>
    </div>
  );
}

function createActivityModalId(props: CreateActivityModalProps) {
  return `create-activity-modal-${props.sessionId}-${props.sectionId}-${props.blockId}`;
}

export default function openCreateActivityModal(
  props: CreateActivityModalProps,
) {
  openModal({
    title: "Create Activity",
    modalId: createActivityModalId(props),
    children: (
      <ErrorBoundary
        fallbackRender={({ error }) => (
          <ErrorPage
            error={error instanceof Error ? error : Error("Unknown Error")}
          />
        )}
      >
        <Suspense fallback={<LoadingPage />}>
          <CreateActivityModal {...props} />
        </Suspense>
      </ErrorBoundary>
    ),
  });
}
