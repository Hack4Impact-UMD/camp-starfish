import { accountManagementCloudFunctions } from "./features/accountManagement";
import { personDirectoryCloudFunctions } from "./features/personDirectory";
import { processCamperCsv, processCounselorCsv } from "./features/personCsvProcessing";
import createActivity from "./features/scheduling/activities/createActivity"
import createBlock from "./features/scheduling/blocks/createBlock";
import { createAttendees, removeAttendee, updateAttendee } from "./features/sessions/attendees/attendeeManagement";
import { deleteSession } from "./features/sessions/sessionManagement";

module.exports = {
  ...accountManagementCloudFunctions,
  ...personDirectoryCloudFunctions,
  processCamperCsv,
  processCounselorCsv,
  createAttendees,
  createActivity,
  createBlock,
  removeAttendee,
  updateAttendee,
  deleteSession
}