import { batchGetProgramAreaDocs } from "@/data/firestore/programAreas";
import { ProgramArea } from "@/types/scheduling/schedulingTypes";
import { skipToken, useQuery, useQueryClient } from "@tanstack/react-query";

export default function useProgramAreaBatch(ids: string[]) {
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: ['programAreas', ids],
    queryFn: ids.length > 0 ? (async ({ signal }) => {
      const queryIds = ids.filter(id => !queryClient.getQueryData(['programAreas', id]));
      const programAreas = await batchGetProgramAreaDocs(queryIds);
      // A cancelled request may be older than the data that's cached by now
      if (!signal.aborted) programAreas.forEach(programArea => queryClient.setQueryData(['programAreas', programArea.id], programArea));
      // Areas without a document are left out
      return ids.map(id => queryClient.getQueryData<ProgramArea>(['programAreas', id])).filter(programArea => !!programArea);
    }) : skipToken
  })
}