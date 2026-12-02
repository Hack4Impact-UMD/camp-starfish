import { personDirectoryQueryOptions } from "@/hooks/people/usePersonDirectory";
import { sessionQueryOptions } from "@/hooks/sessions/useSession";
import { attendeeIds } from "@/types/sessions/sessionUtils";
import { combineQueries, queriesOptions } from "@/utils/queryUtils";
import { objectEntriesWithNumberKeys } from "@/utils/stringUtils";
import { Mutable } from "@/utils/types/typeUtils";
import { QueriesResults } from "@tanstack/react-query";

const attendeeDirectoryQueries = (sessionId: string) => [personDirectoryQueryOptions(), sessionQueryOptions(sessionId)] as const;

type AttendeeDirectoryQueriesResults = QueriesResults<Mutable<ReturnType<typeof attendeeDirectoryQueries>>>;

const attendeeDirectoryCombine = (results: AttendeeDirectoryQueriesResults) => combineQueries(results, ([personDirectory, session]) => {
  const sessionAttendeeIds = attendeeIds(session);
  return Object.fromEntries(objectEntriesWithNumberKeys(personDirectory).filter(([personId, _personDirectoryEntry]) => sessionAttendeeIds.includes(personId)))
})

export default function attendeeDirectoryQueriesOptions(sessionId: string) {
  return queriesOptions({
    queries: attendeeDirectoryQueries(sessionId),
    combine: attendeeDirectoryCombine
  });
}