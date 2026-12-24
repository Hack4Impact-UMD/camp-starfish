import { attendeeListQueryOptions } from "@/hooks/attendees/useAttendeeList";
import { isAdminAttendee, isStaffAttendee } from "@/types/sessions/sessionTypeGuards";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useMemo } from "react";

/** The session's attendees who can have days off (STAFF and ADMINs). */
export function counselorListQueryOptions(sessionId: string) {
  return attendeeListQueryOptions(sessionId, {
    where: [{ fieldPath: "role", operation: "in", value: ["STAFF", "ADMIN"] }],
  });
}

export default function useCounselorList(sessionId: string) {
  const { data, isPending, isError, refetch } = useInfiniteQuery(counselorListQueryOptions(sessionId));
  const counselors = useMemo(
    () => data?.filter(attendee => isStaffAttendee(attendee) || isAdminAttendee(attendee)),
    [data]
  );
  return { data: counselors, isPending, isError, refetch };
}
