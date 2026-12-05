import { getDaysOffScheduleDoc } from "@/data/firestore/daysOffSchedules";
import { isNotFoundError } from "@/data/firestore/firestoreClientOperations";
import { queryOptions, skipToken, useQuery } from "@tanstack/react-query";

export function getUseDaysOffScheduleOptions(sessionId: string) {
  return queryOptions({
    queryKey: ['sessions', sessionId, 'daysOffSchedule'],
    queryFn: async () => {
      try {
        return await getDaysOffScheduleDoc(sessionId);
      } catch (error) {
        if (isNotFoundError(error)) return { sessionId, daysOffInSession: [], daysOffByCounselorId: {} };
        throw error;
      }
    },
  });
}

export default function useDaysOffSchedule(sessionId: string, enabled: boolean = true) {
  const defaultOptions = getUseDaysOffScheduleOptions(sessionId);
  return useQuery({
    ...defaultOptions,
    queryFn: enabled ? defaultOptions.queryFn : skipToken
  });
}