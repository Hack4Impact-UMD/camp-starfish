import { batchGetPersonDocs } from "@/data/firestore/people";
import { useQuery } from "@tanstack/react-query";
import { getUsePersonOptions } from "@/hooks/people/usePerson";

export default function usePersonBatch(personIds: number[]) {
  return useQuery({
    queryKey: ['people', 'batch', personIds],
    queryFn: async ({ client }) => {
      const people = await batchGetPersonDocs(personIds);
      // Seed the single-person cache under the key usePerson reads
      people.forEach(person => client.setQueryData(getUsePersonOptions(person.id).queryKey, person));
      return people;
    },
  })
}
