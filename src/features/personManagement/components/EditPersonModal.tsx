import { useAuth } from "@/features/auth/useAuth";
import {
  PersonFormData,
  PersonFormSchema,
} from "@/features/personManagement/personFormSchema";
import { UpdatePersonRequest } from "@/hooks/people/types";
import useUpdatePerson from "@/hooks/people/useUpdatePerson";
import { isAdmin, isCamper } from "@/types/people/personTypeGuards";
import { Person } from "@/types/people/personTypes";
import {
  COUNSELOR_ROLES,
  GENDERS,
  isCounselorRole,
  isSameEmail,
} from "@/types/people/personUtils";
import { toNormalCase } from "@/utils/stringUtils";
import { parseTypedDate } from "@/utils/timeUtils";
import { Alert, Button, Select, Text, TextInput } from "@mantine/core";
import { DateInput } from "@mantine/dates";
import { modals } from "@mantine/modals";
import { useForm, useSelector } from "@tanstack/react-form";
import moment from "moment";
import { useState } from "react";

const EDIT_PERSON_MODAL_ID = "edit-person";

const NAME_FIELDS = [
  { name: "firstName", label: "First Name", required: true },
  { name: "middleName", label: "Middle Name", required: false },
  { name: "lastName", label: "Last Name", required: true },
  { name: "preferredName", label: "Preferred Name", required: false },
] as const;

/** Only includes what changed, so saving doesn't undo another admin's changes to the other fields. */
function getUpdateRequest(
  person: Person,
  values: PersonFormData,
): UpdatePersonRequest {
  const { firstName, middleName, lastName, preferredName } = values;
  const { gender, dateOfBirth, email, role } = values;
  const isNewName = NAME_FIELDS.some(
    ({ name }) => values[name].trim() !== (person.name[name] ?? "").trim(),
  );
  const isNewEmail = !isCamper(person) && !isSameEmail(email, person.email);
  return {
    personId: person.id,
    ...(isNewName && {
      name: { firstName, middleName, lastName, preferredName },
    }),
    ...(gender !== person.gender && { gender }),
    ...(!person.dateOfBirth.isSame(dateOfBirth, "day") && {
      dateOfBirth: moment(dateOfBirth).toISOString(),
    }),
    ...(isNewEmail && { email }),
    ...(role !== person.role && isCounselorRole(role) && { role }),
  };
}

interface EditPersonModalProps {
  person: Person;
}

function EditPersonModal({ person }: EditPersonModalProps) {
  const { token } = useAuth();
  const updatePersonMutation = useUpdatePerson();
  // DateInput keeps its last valid value while other text is typed, so saving would silently use the old date
  const [isDateTextInvalid, setIsDateTextInvalid] = useState(false);

  const defaultValues: PersonFormData = {
    firstName: person.name.firstName,
    middleName: person.name.middleName ?? "",
    lastName: person.name.lastName,
    preferredName: person.name.preferredName ?? "",
    gender: person.gender,
    dateOfBirth: person.dateOfBirth.format("YYYY-MM-DD"),
    email: isCamper(person) ? "" : person.email,
    role: person.role,
  };
  const form = useForm({
    defaultValues,
    validators: { onSubmit: PersonFormSchema },
    onSubmit: ({ value }) =>
      updatePersonMutation.mutate(getUpdateRequest(person, value), {
        onSuccess: () => modals.close(EDIT_PERSON_MODAL_ID),
      }),
  });
  const { email, role } = useSelector(form.store, (state) => state.values);

  // Also enforced by updatePerson
  let lockedReason: string | undefined;
  if (token?.claims.campminderId === person.id) {
    lockedReason = "You can't change your own email or role.";
  } else if (isAdmin(person) && person.isSuperAdmin) {
    lockedReason = "A super admin's email and role can't be changed.";
  }

  const replacesAccount =
    !isCamper(person) && !!person.uid && !isSameEmail(email, person.email);

  return (
    <form
      className="flex flex-col gap-sm"
      onSubmit={(e) => {
        e.preventDefault();
        if (!isDateTextInvalid) form.handleSubmit();
      }}
    >
      {NAME_FIELDS.map(({ name, label, required }) => (
        <form.Field key={name} name={name}>
          {(field) => (
            <TextInput
              name={field.name}
              label={label}
              value={field.state.value}
              onChange={(e) => field.handleChange(e.target.value)}
              onBlur={field.handleBlur}
              error={field.state.meta.errors.map((err) => err?.message).join(", ")}
              withAsterisk={required}
              aria-required={required}
            />
          )}
        </form.Field>
      ))}
      <form.Field name="gender">
        {(field) => (
          <Select
            label="Gender"
            data={GENDERS}
            value={field.state.value}
            onChange={(value) => value && field.handleChange(value)}
            allowDeselect={false}
          />
        )}
      </form.Field>
      <form.Field name="dateOfBirth">
        {(field) => (
          <DateInput
            label="Date of Birth"
            value={field.state.value}
            onChange={(value) => {
              setIsDateTextInvalid(false);
              field.handleChange(value ?? "");
            }}
            onInput={(e) => {
              const date = parseTypedDate(e.currentTarget.value);
              setIsDateTextInvalid(!date || moment(date).isAfter());
            }}
            fixOnBlur={false}
            maxDate={new Date()}
            error={
              isDateTextInvalid
                ? "Enter a past date as MM/DD/YYYY"
                : field.state.meta.errors.map((err) => err?.message).join(", ")
            }
          />
        )}
      </form.Field>
      {!isCamper(person) && (
        <>
          <form.Field name="email">
            {(field) => (
              <TextInput
                name={field.name}
                label="Email"
                description={lockedReason}
                value={field.state.value}
                onChange={(e) => field.handleChange(e.target.value)}
                onBlur={field.handleBlur}
                error={field.state.meta.errors.map((err) => err?.message).join(", ")}
                disabled={!!lockedReason}
                withAsterisk
                aria-required
              />
            )}
          </form.Field>
          <form.Field name="role">
            {(field) => (
              <Select
                label="Role"
                data={COUNSELOR_ROLES.map((counselorRole) => ({
                  value: counselorRole,
                  label: toNormalCase(counselorRole),
                }))}
                value={field.state.value}
                onChange={(value) => value && field.handleChange(value)}
                allowDeselect={false}
                disabled={!!lockedReason}
              />
            )}
          </form.Field>
        </>
      )}
      {role !== person.role && (
        <Alert color="warning">
          {role === "ADMIN"
            ? "They will be able to view and change everything in the app. If they're signed in, they need to sign out and back in first."
            : "They will only be able to view the sessions they're in, and only published schedules. If they're signed in, they can keep admin access for up to an hour."}{" "}
          Sessions they&apos;re already in keep scheduling them as{" "}
          {person.role === "ADMIN" ? "an admin" : "staff"}. To change that,
          remove them from the session and add them again.
        </Alert>
      )}
      {replacesAccount && (
        <Alert color="warning">
          They will need to sign in again with the new email. If they&apos;re
          signed in with the current one, they can keep access for up to an
          hour.
        </Alert>
      )}
      <Text size="sm" c="dimmed">
        Sessions they&apos;re already in keep the name, gender and date of
        birth they were added with.
      </Text>
      <Button
        type="submit"
        color="green"
        loading={updatePersonMutation.isPending}
      >
        Save
      </Button>
    </form>
  );
}

export default function openEditPersonModal(props: EditPersonModalProps) {
  modals.open({
    modalId: EDIT_PERSON_MODAL_ID,
    title: "Edit Person",
    children: <EditPersonModal {...props} />,
  });
}
