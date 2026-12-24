import { Button, Checkbox, NumberInput, Select, Text } from "@mantine/core";
import { modals } from "@mantine/modals";
import { useState } from "react";
import useUpdateAttendee from "@/hooks/attendees/useUpdateAttendee";
import { UpdateAttendeeRequestSchema } from "@/hooks/attendees/types";
import { getFullName } from "@/types/people/personUtils";
import {
  AGE_GROUPS,
  Attendee,
  CamperAttendee,
  StaffAttendee,
  SWIM_LEVELS,
} from "@/types/sessions/sessionTypes";

const EDIT_ATTENDEE_MODAL_ID = "edit-attendee";

interface EditAttendeeModalProps {
  attendee: CamperAttendee | StaffAttendee;
  /** Everyone in the session, used to find who leads the chosen bunk */
  attendees: Attendee[];
}

function EditAttendeeModal(props: EditAttendeeModalProps) {
  const { attendee, attendees } = props;
  const isCamper = attendee.role === "CAMPER";

  const [bunk, setBunk] = useState<number | string>(attendee.bunk);
  const [ageGroup, setAgeGroup] = useState<string | null>(
    isCamper ? attendee.ageGroup : null,
  );
  const [level, setLevel] = useState<string | null>(
    isCamper ? String(attendee.level) : null,
  );
  const [isLead, setIsLead] = useState(
    !isCamper && attendee.isLeadBunkCounselor,
  );

  const updateAttendeeMutation = useUpdateAttendee();

  const request = UpdateAttendeeRequestSchema.safeParse({
    sessionId: attendee.sessionId,
    attendeeId: attendee.attendeeId,
    role: attendee.role,
    bunk,
    ...(isCamper
      ? { ageGroup, level: Number(level) }
      : { isLeadBunkCounselor: isLead }),
  });

  const replacedLead = isLead
    ? attendees.find(
        (other) =>
          other.role === "STAFF" &&
          other.attendeeId !== attendee.attendeeId &&
          other.bunk === bunk &&
          other.isLeadBunkCounselor,
      )
    : undefined;

  const hasMoved =
    bunk !== attendee.bunk || (isCamper && ageGroup !== attendee.ageGroup);

  const handleSave = () => {
    if (!request.success) return;
    updateAttendeeMutation.mutate(request.data, {
      onSuccess: () => modals.close(EDIT_ATTENDEE_MODAL_ID),
    });
  };

  return (
    <div className="flex flex-col gap-md">
      <Text>{getFullName(attendee.snapshot.name)}</Text>
      <NumberInput
        label="Bunk"
        value={bunk}
        onChange={setBunk}
        min={1}
        allowDecimal={false}
        allowNegative={false}
      />
      {isCamper ? (
        <>
          <Select
            label="Age Group"
            value={ageGroup}
            onChange={setAgeGroup}
            data={AGE_GROUPS}
            allowDeselect={false}
          />
          <Select
            label="Swim Level"
            value={level}
            onChange={setLevel}
            data={SWIM_LEVELS.map(String)}
            allowDeselect={false}
          />
        </>
      ) : (
        <Checkbox
          label="Lead bunk counselor"
          checked={isLead}
          onChange={(e) => setIsLead(e.currentTarget.checked)}
        />
      )}
      {replacedLead && (
        <Text size="sm">
          {getFullName(replacedLead.snapshot.name)} currently leads bunk {bunk}{" "}
          and will no longer be its lead.
        </Text>
      )}
      {hasMoved && (
        <Text size="sm">
          Existing schedules won&apos;t be regenerated. Review them after
          saving, including bunk jamboree sections, which list whoever is
          currently in each bunk.
        </Text>
      )}
      <div className="flex flex-row justify-center gap-md">
        <Button
          color="neutral"
          onClick={() => modals.close(EDIT_ATTENDEE_MODAL_ID)}
        >
          Cancel
        </Button>
        <Button
          color="green"
          onClick={handleSave}
          disabled={!request.success}
          loading={updateAttendeeMutation.isPending}
        >
          Save
        </Button>
      </div>
    </div>
  );
}

export default function openEditAttendeeModal(props: EditAttendeeModalProps) {
  modals.open({
    modalId: EDIT_ATTENDEE_MODAL_ID,
    title: "Edit Attendee",
    children: <EditAttendeeModal {...props} />,
    classNames: {
      body: "p-sm",
    },
  });
}
