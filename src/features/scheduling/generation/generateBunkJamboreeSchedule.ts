import { compareRanks } from "@/features/scheduling/activityPreferences/activityPreferencesUtils";
import {
  AdminAttendee,
  StaffAttendee,
  CamperAttendee,
  Attendee,
  Bunk,
  DaysOffSchedule,
  Section,
} from "@/types/sessions/sessionTypes";
import { BunkActivityPreferences, BunkJamboreeSectionSchedule } from "@/types/scheduling/schedulingTypes";
import shuffle from "@/utils/data/shuffle";
import { canBeAssignedToBunkAssignments, getYesYesListGroups } from "./schedulingUtils";
import { toRecord } from "@/utils/data/toRecord";
import { objectEntries, objectKeys } from "@/utils/types/typeUtils";
import { isEmptyBunk } from "@/types/sessions/sessionUtils";
import { dayOffsDuringSection } from "@/features/scheduling/validation/validationUtils";

interface GenerateBunkJamboreeScheduleRequest {
  attendees: Attendee[];
  bunks: Bunk[];
  bunkActivityPreferences: BunkActivityPreferences;
  currentSchedule: BunkJamboreeSectionSchedule;
  daysOffSchedule: DaysOffSchedule;
  section: Section;
}

export function generateBunkJamboreeSchedule(req: GenerateBunkJamboreeScheduleRequest): BunkJamboreeSectionSchedule {
  const { attendees, bunks, bunkActivityPreferences, currentSchedule, daysOffSchedule, section } = req;

  const campers: CamperAttendee[] = [];
  const staff: StaffAttendee[] = [];
  const admins: AdminAttendee[] = [];
  for (const attendee of attendees) {
    switch (attendee.role) {
      case "CAMPER":
        campers.push(attendee);
        break;
      case "STAFF":
        staff.push(attendee);
        break;
      case "ADMIN":
        admins.push(attendee);
        break;
      default: throw Error("Unknown attendee role");
    }
  }
  const campersById = toRecord(campers, campers => campers.attendeeId);
  const staffById = toRecord(staff, staff => staff.attendeeId);

  const newSchedule: BunkJamboreeSectionSchedule = {
    sessionId: currentSchedule.sessionId,
    sectionId: currentSchedule.sectionId,
    type: "BUNK-JAMBO",
    blocks: objectEntries(currentSchedule.blocks).reduce((prev, [blockId, block]) => ({
      ...prev,
      [blockId]: {
        ...block,
        activities: objectEntries(block.activities).reduce((prev, [activityId, activity]) => ({
          ...prev,
          [activityId]: {
            ...activity,
            adminIds: [],
            bunkIds: [],
          }
        }), {}),
        periodsOff: []
      }
    }), {}),
    alternatePeriodsOff: objectKeys(currentSchedule.alternatePeriodsOff).reduce((prev, periodId) => ({
      ...prev,
      [periodId]: []
    }), {})
  }

  const bunksById = toRecord(bunks, bunks => bunks.bunkId);
  for (const [blockId, block] of objectEntries(newSchedule.blocks)) {
    if (Object.keys(block.activities).length === 0) continue;
    const shuffledBunks = shuffle(bunks.filter((bunk) => !isEmptyBunk(bunk)));
    const maxBunksPerActivity = Math.ceil(shuffledBunks.length / Object.values(block.activities).length);

    for (const bunk of shuffledBunks) {
      const bunkMembers: (CamperAttendee | StaffAttendee | undefined)[] = [...bunk.camperIds.map((camperId: number) => campersById[camperId]), ...bunk.counselorIds.map((counselorId: number) => staffById[counselorId])];
      const bunkMembersById = toRecord(bunkMembers.filter(bunkMember => bunkMember !== undefined), bunkMember => bunkMember.attendeeId);
      const bunkPrefs = bunkActivityPreferences.blocks[blockId]?.[bunk.bunkId] ?? {};
      let eligibleActivities = objectEntries(block.activities).filter(([_activityId, activity]) => activity.bunkIds.length < maxBunksPerActivity && canBeAssignedToBunkAssignments(bunk, activity, bunksById, bunkMembersById));
      if (eligibleActivities.length === 0) {
        eligibleActivities = objectEntries(block.activities);
      }
      const [_chosenActivityId, chosenActivity] = eligibleActivities.sort(([activityIdA], [activityIdB]) => compareRanks(bunkPrefs, activityIdA, activityIdB))[0];
      chosenActivity.bunkIds.push(bunk.bunkId);
    }
  }

  const yesyesListGroups = getYesYesListGroups([...shuffle(admins), ...shuffle(staff).sort((a, b) => a.bunkId.localeCompare(b.bunkId))]);
  const blocks = objectEntries(newSchedule.blocks);
  const numBlocks = blocks.length;
  let currBlockNum = 0;
  for (const yesyesListGroup of numBlocks === 0 ? [] : yesyesListGroups) {
    blocks[currBlockNum][1].periodsOff.push(...yesyesListGroup);
    currBlockNum = (currBlockNum + 1) % numBlocks;
  }

  for (const [_blockId, block] of Object.entries(newSchedule.blocks)) {
    if (Object.keys(block.activities).length === 0) continue;
    const adminsToAssign = shuffle(admins.filter((admin) => !block.periodsOff.includes(admin.attendeeId) && dayOffsDuringSection(admin.attendeeId, daysOffSchedule, section).length === 0));
    const maxAdminsPerActivity = Math.ceil(adminsToAssign.length / Object.keys(block.activities).length);
    const numAdminsAssigned = Math.min(adminsToAssign.length, Object.keys(block.activities).length);
    const shuffledActivities = shuffle(Object.values(block.activities));
    for (let i = 0; i < numAdminsAssigned; i++) {
      shuffledActivities[i].adminIds.push(adminsToAssign[i].attendeeId);
    }

    if (numAdminsAssigned !== adminsToAssign.length) {
      const remainingAdmins = adminsToAssign.slice(numAdminsAssigned);
      for (const admin of remainingAdmins) {
        let eligibleActivities = Object.values(block.activities).filter((activity) => activity.adminIds.length < maxAdminsPerActivity && canBeAssignedToBunkAssignments(admin, activity, bunksById));
        if (eligibleActivities.length === 0) {
          eligibleActivities = Object.values(block.activities);
        }
        const chosenActivity = shuffle(eligibleActivities)[0];
        chosenActivity.adminIds.push(admin.attendeeId);
      }
    }
  }

  return newSchedule;
}