"use client";

import { Box } from "@mantine/core";
import { Attendee } from "@/types/sessions/sessionTypes";
import { isIndividualActivityAssignments } from "@/types/scheduling/schedulingTypeGuards";
import { getActivityName } from "@/types/scheduling/schedulingUtils";
import { getFullName } from "@/types/people/personUtils";
import {
  getAttendeeGroups,
  getAttendeeName,
} from "@/features/scheduling/generation/schedulingUtils";
import { ActivityWithAssignments } from "@/types/scheduling/schedulingTypes";
import { UUIDV4 } from "@/types/utils/idTypes";
import {
  useSuspenseInfiniteQuery,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { attendeeListQueryOptions } from "@/hooks/attendees/useAttendeeList";
import activityQueryOptions from "@/features/scheduling/activityManagement/hooks/activityQueryOptions";

interface ActivityGridCellProps {
  sessionId: string;
  sectionId: string;
  blockId: UUIDV4;
  activityId: UUIDV4;
  draftActivity?: ActivityWithAssignments;
}

interface BunkRosterProps {
  bunkNums: number[];
  attendeesByBunk: Record<number, Attendee[]>;
}

function BunkRoster(props: BunkRosterProps) {
  const { bunkNums, attendeesByBunk } = props;
  return (
    <>
      {bunkNums.map((bunkNum) => (
        <div key={bunkNum}>
          <p className="font-semibold">Bunk {bunkNum}</p>
          <ul>
            {(attendeesByBunk[bunkNum] ?? []).map((attendee) => (
              <li key={attendee.attendeeId}>
                {getFullName(attendee.snapshot.name)}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </>
  );
}

export default function ActivityGridCell(props: ActivityGridCellProps) {
  if (props.draftActivity) return <ActivityGridCellContent {...props} activity={props.draftActivity} />;
  return <SavedActivityGridCell {...props} />;
}

function SavedActivityGridCell(props: ActivityGridCellProps) {
  const { sessionId, sectionId, blockId, activityId } = props;
  const activityQuery = useSuspenseQuery(activityQueryOptions({ sessionId, sectionId, blockId, activityId }));
  return <ActivityGridCellContent {...props} activity={activityQuery.data} />;
}

function ActivityGridCellContent(props: ActivityGridCellProps & { activity: ActivityWithAssignments }) {
  const { sessionId, activity } = props;

  const attendeesQuery = useSuspenseInfiniteQuery(
    attendeeListQueryOptions(sessionId),
  );
  const attendeeGroups = getAttendeeGroups(attendeesQuery.data);
  const { attendeesById, campersByBunk, staffByBunk } =
    attendeeGroups;

  return (
    <>
      <Box className="col-start-1 col-end-3 text-center font-bold bg-[#FFF7D5] p-[6px] text-[0.9rem] tracking-[0.3px] border border-[#001B2A]">
        {getActivityName(activity)}
      </Box>
      <div className="font-bold bg-[#DEE1E3] px-2 py-1 text-center border border-[#001B2A]">
        {isIndividualActivityAssignments(activity) ? "CAMPERS" : "BUNKS"}
      </div>
      <div className="font-bold bg-[#DEE1E3] px-2 py-1 text-center border border-[#001B2A]">
        STAFF
      </div>
      <div className="px-2 py-1 text-[0.9rem] text-center border border-[#001B2A]">
        {isIndividualActivityAssignments(activity) ? (
          <ul>
            {activity.camperIds.map((camperId) => (
              <li key={camperId}>{getAttendeeName(attendeesById, camperId)}</li>
            ))}
          </ul>
        ) : (
          <BunkRoster
            bunkNums={activity.bunkNums}
            attendeesByBunk={campersByBunk}
          />
        )}
      </div>
      <div className="px-2 py-1 text-[0.9rem] text-center border border-[#001B2A]">
        {isIndividualActivityAssignments(activity) ? (
          <ul>
            {activity.staffIds.map((staffId) => (
              <li key={staffId}>{getAttendeeName(attendeesById, staffId)}</li>
            ))}
            {activity.adminIds.map((adminId) => (
              <li key={adminId} className="font-bold">
                {getAttendeeName(attendeesById, adminId)}
              </li>
            ))}
          </ul>
        ) : (
          <>
            <BunkRoster
              bunkNums={activity.bunkNums}
              attendeesByBunk={staffByBunk}
            />
            <ul>
              {activity.adminIds.map((adminId) => (
                <li key={adminId} className="font-bold">
                  {getAttendeeName(attendeesById, adminId)}
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </>
  );
}
