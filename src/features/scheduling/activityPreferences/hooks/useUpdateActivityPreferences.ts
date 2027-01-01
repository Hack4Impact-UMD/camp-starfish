import { updateActivityPreferencesDoc } from "@/data/firestore/activityPreferences";
import { UUIDV4Schema } from "@/types/utils/idTypes";
import { objectEntries } from "@/utils/types/typeUtils";
import { hashKey, useMutation } from "@tanstack/react-query";
import z from "zod";

const IndividualAssignmentsUpdateActivityPreferencesKey = z.templateLiteral([UUIDV4Schema, '.', z.number(), '.', UUIDV4Schema]);
const BunkAssignmentsUpdateActivityPreferencesKey = z.templateLiteral([UUIDV4Schema, '.', UUIDV4Schema, '.', UUIDV4Schema]);

// Infinity means unranked, which z.number() doesn't accept
const RankSchema = z.union([z.number(), z.literal(Infinity)]);

const UpdateActivityPreferencesRequestSchema = z.object({
  sessionId: z.string(),
  sectionId: z.string(),
  updates: z.union([z.record(IndividualAssignmentsUpdateActivityPreferencesKey, RankSchema), z.record(BunkAssignmentsUpdateActivityPreferencesKey, RankSchema)])
});
type UpdateActivityPreferencesRequest = z.infer<typeof UpdateActivityPreferencesRequestSchema>;

async function updateActivityPreferences(req: UpdateActivityPreferencesRequest) {
  const valResult = UpdateActivityPreferencesRequestSchema.safeParse(req);
  if (!valResult.success) { throw new Error("Invalid input"); }
  const { sessionId, sectionId, updates } = valResult.data;
  // @ts-expect-error - TypeScript issue, it's fine
  await updateActivityPreferencesDoc(sessionId, sectionId, Object.fromEntries(objectEntries(updates).map(([key, value]) => [`blocks.${key}`, value])));
}

export default function useUpdateActivityPreferences() {
  return useMutation({
    mutationKey: ['update-activity-preferences'],
    mutationFn: updateActivityPreferences,
    onSuccess: (_data, variables, _onMutateResult, context) => {
      const { client } = context;
      const { sessionId, sectionId } = variables;
      client.invalidateQueries({ predicate: (query) => query.queryHash === hashKey(['sessions', sessionId, 'sections', sectionId, 'activityPreferences']) })
    }
  })
}