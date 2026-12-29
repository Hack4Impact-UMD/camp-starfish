import useCreateProgramArea from "@/hooks/programAreas/useCreateProgramArea";
import useUpdateProgramArea from "@/hooks/programAreas/useUpdateProgramArea";
import {
  CreateProgramAreaSchema,
  ProgramAreaFormData,
  UpdateProgramAreaSchema,
} from "@/features/programAreas/programAreaSchemas";
import { getRequiredProgramArea } from "@/features/programAreas/requiredProgramAreas";
import { ProgramArea } from "@/types/scheduling/schedulingTypes";
import { AGE_GROUPS, AgeGroup } from "@/types/sessions/sessionTypes";
import { Button, Checkbox, Group, Textarea, TextInput } from "@mantine/core";
import { modals } from "@mantine/modals";
import { useForm, useSelector } from "@tanstack/react-form";

const PROGRAM_AREA_MODAL_ID = "program-area-modal";

interface ProgramAreaModalProps {
  /** The area to edit. Leave out to create a new one. */
  programArea?: ProgramArea;
}

function ProgramAreaModal({ programArea }: ProgramAreaModalProps) {
  const createProgramAreaMutation = useCreateProgramArea();
  const updateProgramAreaMutation = useUpdateProgramArea();
  const mutation = programArea
    ? updateProgramAreaMutation
    : createProgramAreaMutation;
  const schema = programArea ? UpdateProgramAreaSchema : CreateProgramAreaSchema;

  const defaultValues: ProgramAreaFormData = {
    id: programArea?.id ?? "",
    name: programArea?.name ?? "",
    description: programArea?.description ?? "",
    ageGroups:
      getRequiredProgramArea(programArea?.id ?? "")?.ageGroups ??
      programArea?.ageGroups ?? [...AGE_GROUPS],
  };
  const form = useForm({
    defaultValues,
    validators: { onSubmit: schema },
    onSubmit: ({ value }) => {
      const options = { onSuccess: () => modals.close(PROGRAM_AREA_MODAL_ID) };
      if (programArea) {
        updateProgramAreaMutation.mutate({ original: programArea, ...value }, options);
      } else {
        createProgramAreaMutation.mutate(value, options);
      }
    },
  });

  // Also follows the code typed for a new area
  const requiredArea = useSelector(form.store, (state) =>
    getRequiredProgramArea(state.values.id.trim()),
  );

  return (
    <form
      className="flex flex-col gap-sm"
      onSubmit={(e) => {
        e.preventDefault();
        form.handleSubmit();
      }}
    >
      <form.Field name="id">
        {(field) => (
          <TextInput
            name={field.name}
            label="Code"
            description={
              programArea
                ? "The code can't be changed because schedules refer to it."
                : "Short code shown on schedules, e.g. A&C. It can't be changed later."
            }
            value={field.state.value}
            onChange={(e) => {
              const id = e.target.value.toUpperCase();
              field.handleChange(id);
              // The boxes are fixed for a required area, so an empty selection couldn't be corrected
              if (
                getRequiredProgramArea(id.trim()) &&
                form.getFieldValue("ageGroups").length === 0
              ) {
                form.setFieldValue("ageGroups", [...AGE_GROUPS]);
              }
            }}
            onBlur={field.handleBlur}
            error={field.state.meta.errors.map((err) => err?.message).join(", ")}
            disabled={!!programArea}
            withAsterisk
            aria-required
          />
        )}
      </form.Field>
      <form.Field name="name">
        {(field) => (
          <TextInput
            name={field.name}
            label="Name"
            value={field.state.value}
            onChange={(e) => field.handleChange(e.target.value)}
            onBlur={field.handleBlur}
            error={field.state.meta.errors.map((err) => err?.message).join(", ")}
            withAsterisk
            aria-required
          />
        )}
      </form.Field>
      <form.Field name="description">
        {(field) => (
          <Textarea
            name={field.name}
            label="Description"
            value={field.state.value}
            onChange={(e) => field.handleChange(e.target.value)}
            onBlur={field.handleBlur}
            error={field.state.meta.errors.map((err) => err?.message).join(", ")}
          />
        )}
      </form.Field>
      <form.Field name="ageGroups">
        {(field) => (
          <Checkbox.Group
            label="Age Groups"
            description={
              requiredArea
                ? "Fixed for this area because schedule generation relies on them."
                : "Pick at least one. New activities in this area can only be created for these age groups."
            }
            // Shown without changing the field, so the selection comes back if the code changes again
            value={requiredArea?.ageGroups ?? field.state.value}
            onChange={(value) => field.handleChange(value as AgeGroup[])}
            error={field.state.meta.errors.map((err) => err?.message).join(", ")}
            withAsterisk
          >
            <Group gap="md" className="py-xs">
              {AGE_GROUPS.map((ageGroup) => (
                <Checkbox
                  key={ageGroup}
                  value={ageGroup}
                  label={ageGroup}
                  disabled={!!requiredArea}
                />
              ))}
            </Group>
          </Checkbox.Group>
        )}
      </form.Field>
      <Button type="submit" color="green" loading={mutation.isPending}>
        {programArea ? "Save" : "Create"}
      </Button>
    </form>
  );
}

export default function openProgramAreaModal(props: ProgramAreaModalProps = {}) {
  modals.open({
    modalId: PROGRAM_AREA_MODAL_ID,
    title: props.programArea ? "Edit Program Area" : "Create Program Area",
    children: <ProgramAreaModal {...props} />,
  });
}
