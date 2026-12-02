import { getSectionScheduleDoc, setSectionScheduleDoc } from "@/data/firestore/sectionSchedules";
import { SectionSchedule } from "@/types/scheduling/schedulingTypes";
import { db } from "@/config/firebase";
import { objectEntries } from "@/utils/types/typeUtils";
import { useMutation } from "@tanstack/react-query";
import { runTransaction, Timestamp } from "firebase/firestore";

interface SaveSectionScheduleRequest {
  sectionSchedule: SectionSchedule;
  baseline: SectionSchedule;
}

export class ScheduleChangedError extends Error {
  constructor(public currentSchedule: SectionSchedule) {
    super("The saved schedule has changed.");
  }
}

function normalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(normalize);
  if (value && typeof value === "object") {
    if ("toJSON" in value && typeof value.toJSON === "function") return value.toJSON();
    return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => [key, normalize(item)]));
  }
  return value;
}

async function saveSectionSchedule(req: SaveSectionScheduleRequest) {
  const { sectionSchedule } = req;
  const { sessionId, sectionId, ...doc } = sectionSchedule;
  await runTransaction(db, async (transaction) => {
    const current = await getSectionScheduleDoc(sessionId, sectionId, transaction);
    if (JSON.stringify(normalize(current)) !== JSON.stringify(normalize(req.baseline))) throw new ScheduleChangedError(current);
    await setSectionScheduleDoc(sessionId, sectionId, {
    ...doc,
    blocks: objectEntries(doc.blocks).reduce((acc, [blockId, block]) => ({
      ...acc,
      [blockId]: {
        ...block,
        startTime: Timestamp.fromDate(block.startTime.toDate()),
        endTime: Timestamp.fromDate(block.endTime.toDate())
      }
    }), {})
    }, transaction);
  });
}

export default function useSaveSectionSchedule() {
  return useMutation({
    mutationFn: (req: SaveSectionScheduleRequest) => saveSectionSchedule(req),
    onSuccess: (_data, { sectionSchedule }, _onMutateResult, { client }) => client.invalidateQueries({ queryKey: ['sessions', sectionSchedule.sessionId, 'sections', sectionSchedule.sectionId, 'schedule'] }),
  })
}