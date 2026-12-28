import { QueryClient } from "@tanstack/react-query";

/** Every query that shows data from people: lists and batches, single people (usePerson), and the directory of names and roles. */
export async function invalidatePeopleQueries(client: QueryClient): Promise<void> {
  await Promise.all([["people"], ["person"], ["person-directory"]].map((queryKey) => client.invalidateQueries({ queryKey })));
}
