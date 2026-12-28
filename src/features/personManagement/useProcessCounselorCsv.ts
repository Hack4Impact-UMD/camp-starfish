import { httpsCallable } from "firebase/functions";
import { functions } from "@/config/firebase";
import { useMutation } from "@tanstack/react-query";
import { ProcessPeopleCsvResponse } from "@/hooks/people/types";
import { invalidatePeopleQueries } from "@/hooks/people/invalidatePeopleQueries";
import { Counselor } from "@/types/people/personTypes";

export interface ProcessCounselorCsvRequest {
  counselors: Pick<Counselor, "id" | "name" | "email" | "role" | "gender" | "dateOfBirth">[];
}

async function processCounselorCsv(req: ProcessCounselorCsvRequest): Promise<ProcessPeopleCsvResponse> {
  const response = await httpsCallable<string, ProcessPeopleCsvResponse>(functions, "processCounselorCsv")(JSON.stringify(req));
  return response.data;
}

export default function useProcessCounselorCsv() {
  return useMutation({
    mutationFn: (req: ProcessCounselorCsvRequest) => processCounselorCsv(req),
    // Even after an error, since the request may still have gone through. Not awaited, so the upload finishes first.
    onSettled: (_data, _error, _vars, _result, { client }) => {
      void invalidatePeopleQueries(client);
    },
  })
}