import { getActivityPreferencesDocIfExists } from "@/data/firestore/activityPreferences";
import { ActivityPreferences } from "@/types/scheduling/schedulingTypes";
import { getEmptyActivityPreferencesDoc } from "@/types/scheduling/schedulingUtils";
import { queryOptions, useQuery } from "@tanstack/react-query";

interface UseActivityPreferencesRequest {
  sessionId: string;
  sectionId: string;
}

export function getUseActivityPreferencesOptions(req: UseActivityPreferencesRequest) {
  const { sessionId, sectionId } = req;
  return queryOptions({
    queryKey: ['sessions', sessionId, 'sections', sectionId, 'activityPreferences'],
    // A missing document means nothing is ranked yet. It can't be an error, because refetching a query
    // that has no data goes back to pending, which would unmount the preferences page and lose unsaved edits
    queryFn: async (): Promise<ActivityPreferences> =>
      await getActivityPreferencesDocIfExists(sessionId, sectionId) ?? { sessionId, sectionId, ...getEmptyActivityPreferencesDoc() }
  })
}

export default function useActivityPreferences(req: UseActivityPreferencesRequest) {
  return useQuery(getUseActivityPreferencesOptions(req));
}