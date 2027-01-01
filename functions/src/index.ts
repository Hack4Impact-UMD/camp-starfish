import { accountManagementCloudFunctions } from "./features/accountManagement";
import { personDirectoryCloudFunctions } from "./features/personDirectory";
import { processCamperCsv, processCounselorCsv } from "./features/personCsvProcessing";
import createActivity from "./features/scheduling/activities/createActivity"
import createBlock from "./features/scheduling/blocks/createBlock";
import { createAttendees, removeAttendee, updateAttendee } from "./features/sessions/attendees/attendeeManagement";
import createBunk from "./features/sessions/bunks/createBunk";
import { deleteSession } from "./features/sessions/sessionManagement";

module.exports = {
  ...accountManagementCloudFunctions,
  ...personDirectoryCloudFunctions,
  processCamperCsv,
  processCounselorCsv,
  createAttendees,
  createActivity,
  createBlock,
  createBunk,
  removeAttendee,
  updateAttendee,
  deleteSession
}