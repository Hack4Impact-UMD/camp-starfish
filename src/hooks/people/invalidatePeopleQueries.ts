import { QueryClient } from "@tanstack/react-query";

/** Cloud Functions update the directory after people change, so refetching it right away can still return the old one. */
const DIRECTORY_UPDATE_DELAY_MS = 10_000;

/** Every query that shows data from people: lists and batches, single people (usePerson), and the directory of names and roles. */
export async function invalidatePeopleQueries(client: QueryClient): Promise<void> {
  setTimeout(() => void client.invalidateQueries({ queryKey: ["person-directory"] }), DIRECTORY_UPDATE_DELAY_MS);
  await Promise.all([["people"], ["person"], ["person-directory"]].map((queryKey) => client.invalidateQueries({ queryKey })));
}
