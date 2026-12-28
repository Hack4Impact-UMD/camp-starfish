import { NightDuty } from "@/features/scheduling/editing/nightDuties";
import {
  getAttendeeName,
  getAttendeesById,
} from "@/features/scheduling/generation/schedulingUtils";
import { isCounselorOffOnDate } from "@/features/scheduling/validation/validationUtils";
import { getFullName } from "@/types/people/personUtils";
import {
  getNightSchedulePositionFullName,
  NIGHT_SCHEDULE_POSITIONS,
} from "@/types/sessions/nightScheduleUtils";
import {
  isCamperAttendee,
  isStaffAttendee,
} from "@/types/sessions/sessionTypeGuards";
import {
  Attendee,
  DaysOffSchedule,
  NightSchedule,
} from "@/types/sessions/sessionTypes";
import { objectEntriesWithNumberKeys } from "@/utils/stringUtils";
import { Button, MultiSelect, Text } from "@mantine/core";
import { modals } from "@mantine/modals";
import { useState } from "react";

const EDIT_NIGHT_DUTY_MODAL_ID = "edit-night-duty";

interface EditNightDutyModalProps {
  nightSchedule: NightSchedule;
  bunkNum: number;
  duty: NightDuty;
  attendees: Attendee[];
  daysOffSchedule: DaysOffSchedule;
  onApply: (counselorIds: number[]) => void;
}

/** What each person does that night, e.g. "Rover, bunk 2". */
function getRoles(nightSchedule: NightSchedule): Record<number, string> {
  return Object.fromEntries(
    objectEntriesWithNumberKeys(nightSchedule.bunks).flatMap(
      ([bunkNum, assignments]) =>
        NIGHT_SCHEDULE_POSITIONS.flatMap((position) =>
          assignments[position].map((id) => [
            id,
            `${getNightSchedulePositionFullName(position)}, bunk ${bunkNum}`,
          ]),
        ),
    ),
  );
}

function EditNightDutyModal(props: EditNightDutyModalProps) {
  const {
    nightSchedule,
    bunkNum,
    duty,
    attendees,
    daysOffSchedule,
    onApply,
  } = props;

  const assignedIds = nightSchedule.bunks[bunkNum]?.[duty] ?? [];
  const [selectedIds, setSelectedIds] = useState(assignedIds.map(String));

  const counselors = attendees
    .filter((attendee) => !isCamperAttendee(attendee))
    .sort((a, b) =>
      getFullName(a.snapshot.name).localeCompare(getFullName(b.snapshot.name)),
    );
  const attendeesById = getAttendeesById(attendees);
  const roles = getRoles(nightSchedule);
  const isInBunk = (attendee: Attendee) =>
    isStaffAttendee(attendee) && attendee.bunk === bunkNum;
  const toOption = ({ attendeeId, snapshot }: Attendee) => ({
    value: String(attendeeId),
    label: getFullName(snapshot.name),
    disabled:
      !assignedIds.includes(attendeeId) &&
      isCounselorOffOnDate(attendeeId, nightSchedule.date, daysOffSchedule),
  });
  const getDescription = (id: number) =>
    isCounselorOffOnDate(id, nightSchedule.date, daysOffSchedule)
      ? "Day off"
      : (roles[id] ?? "No role that night");

  return (
    <div className="flex flex-col gap-md">
      <Text>
        Bunk {bunkNum}, {nightSchedule.date.format("dddd, MMMM D")}
      </Text>
      <MultiSelect
        label={getNightSchedulePositionFullName(duty)}
        description="Someone with another duty that night is moved here. Everyone left without a duty becomes a rover in their own bunk."
        value={selectedIds}
        onChange={setSelectedIds}
        data={[
          {
            group: `Bunk ${bunkNum}`,
            items: counselors.filter(isInBunk).map(toOption),
          },
          {
            group: "Other bunks",
            items: counselors
              .filter((attendee) => isStaffAttendee(attendee) && !isInBunk(attendee))
              .map(toOption),
          },
          {
            group: "Admins",
            items: counselors
              .filter((attendee) => !isStaffAttendee(attendee))
              .map(toOption),
          },
          {
            // Still listed so that they can be seen and removed
            group: "Can't have a night duty",
            items: assignedIds
              .filter((id) => !counselors.some(({ attendeeId }) => attendeeId === id))
              .map((id) => ({ value: String(id), label: getAttendeeName(attendeesById, id) })),
          },
        ].filter(({ items }) => items.length > 0)}
        renderOption={({ option }) => (
          <div className="flex flex-col">
            <Text className="text-sm">{option.label}</Text>
            <Text className="text-xs">{getDescription(Number(option.value))}</Text>
          </div>
        )}
        searchable
        nothingFoundMessage="Nobody found"
      />
      <div className="flex flex-row justify-center gap-md">
        <Button
          color="neutral"
          onClick={() => modals.close(EDIT_NIGHT_DUTY_MODAL_ID)}
        >
          Cancel
        </Button>
        <Button
          color="green"
          onClick={() => {
            onApply(selectedIds.map(Number));
            modals.close(EDIT_NIGHT_DUTY_MODAL_ID);
          }}
        >
          Apply
        </Button>
      </div>
    </div>
  );
}

export default function openEditNightDutyModal(props: EditNightDutyModalProps) {
  modals.open({
    modalId: EDIT_NIGHT_DUTY_MODAL_ID,
    title: "Edit Night Duty",
    children: <EditNightDutyModal {...props} />,
    classNames: {
      body: "p-sm",
    },
  });
}
