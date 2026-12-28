import { httpsCallable } from "firebase/functions";
import { functions } from "@/config/firebase";
import { useMutation } from "@tanstack/react-query";
import { ProcessPeopleCsvResponse } from "@/hooks/people/types";
import { invalidatePeopleQueries } from "@/hooks/people/invalidatePeopleQueries";
import { Camper } from "@/types/people/personTypes";

export interface ProcessCamperCsvRequest {
  campers: Pick<Camper, "id" | "name" | "gender" | "dateOfBirth">[];
}

async function processCamperCsv(req: ProcessCamperCsvRequest): Promise<ProcessPeopleCsvResponse> {
  const response = await httpsCallable<string, ProcessPeopleCsvResponse>(functions, "processCamperCsv")(JSON.stringify(req));
  return response.data;
}

export default function useProcessCamperCsv() {
  return useMutation({
    mutationFn: (req: ProcessCamperCsvRequest) => processCamperCsv(req),
    // Even after an error, since the request may still have gone through. Not awaited, so the upload finishes first.
    onSettled: (_data, _error, _vars, _result, { client }) => {
      void invalidatePeopleQueries(client);
    },
  })
}