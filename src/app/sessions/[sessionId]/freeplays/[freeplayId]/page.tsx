import FreeplayPage from "@/components/FreeplayPage";
import { UUIDV4 } from "@/types/utils/idTypes";

interface FreeplayRouteParams {
  sessionId: string;
  freeplayId: UUIDV4;
}

export default async function FreeplayRoute(props: {
  params: Promise<FreeplayRouteParams>;
}) {
  const { sessionId, freeplayId } = await props.params;
  return <FreeplayPage sessionId={sessionId} freeplayId={freeplayId} />;
}
