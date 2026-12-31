import { Button, Checkbox, Select, Text } from "@mantine/core";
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
import { useSuspenseInfiniteQuery } from "@tanstack/react-query";
import { bunkListQueryOptions } from "@/hooks/bunks/useBunkList";
import { toRecord } from "@/utils/data/toRecord";
import { UUIDV4 } from "@/types/utils/idTypes";

const EDIT_ATTENDEE_MODAL_ID = "edit-attendee";

interface EditAttendeeModalProps {
  attendee: CamperAttendee | StaffAttendee;
  /** Everyone in the session, used to find who leads the chosen bunk */
  attendees: Attendee[];
}

function EditAttendeeModal(props: EditAttendeeModalProps) {
  const { attendee, attendees } = props;
  const isCamper = attendee.role === "CAMPER";

  // @ts-expect-error - sessionId is never undefined
  const bunksQuery = useSuspenseInfiniteQuery(bunkListQueryOptions(attendee.sessionId));
  const bunks = bunksQuery.data;
  const bunksById = toRecord(bunks, bunk => bunk.bunkId);

  const [bunkId, setBunkId] = useState<UUIDV4 | null>(attendee.bunkId);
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
    bunkId,
    ...(isCamper
      ? { ageGroup, level: Number(level) }
      : { isLeadBunkCounselor: isLead }),
  });

  const replacedLead = isLead
    ? attendees.find(
        (other) =>
          other.role === "STAFF" &&
          other.attendeeId !== attendee.attendeeId &&
          other.bunkId === bunkId &&
          other.isLeadBunkCounselor,
      )
    : undefined;

  const hasMoved =
    bunkId !== attendee.bunkId || (isCamper && ageGroup !== attendee.ageGroup);

  const handleSave = () => {
    if (!request.success) return;
    updateAttendeeMutation.mutate(request.data, {
      onSuccess: () => modals.close(EDIT_ATTENDEE_MODAL_ID),
    });
  };

  return (
    <div className="flex flex-col gap-md">
      <Text>{getFullName(attendee.snapshot.name)}</Text>
        <Select
          data={bunks.sort((a, b) => a.bunkNum - b.bunkNum).map(bunk => ({ value: bunk.bunkId, label: `Bunk ${bunk.bunkNum}` }))}
          value={bunkId}
          onChange={(val) => setBunkId(val)}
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
          {bunkId && `${getFullName(replacedLead.snapshot.name)} currently leads bunk ${bunksById[bunkId].bunkNum} and will no longer be its lead.`}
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
