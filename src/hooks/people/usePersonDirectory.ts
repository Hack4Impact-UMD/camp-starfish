import { executePersonDirectoryQuery } from "@/data/firestore/personDirectory";
import { PersonDirectory } from "@/types/sessions/sessionTypes";
import { queryOptions, useQuery } from "@tanstack/react-query";

export async function getFullPersonDirectory(): Promise<Omit<PersonDirectory, 'page'>> {
  const pages = await executePersonDirectoryQuery();
  const fullDirectory = pages.reduce((acc, page) => ({ ...acc, ...page }), {});
  // @ts-expect-error - Typescript doesn't recognize arbitrary keys
  delete fullDirectory.page;
  return fullDirectory;
}

export function personDirectoryQueryOptions() {
  return queryOptions({
    queryKey: ['person-directory'],
    queryFn: getFullPersonDirectory,
    // Cloud Functions update the directory shortly after people change, so a refetch right after a change can still be old
    staleTime: 0,
  })
}

export default function usePersonDirectory() {
  return useQuery(personDirectoryQueryOptions());
}