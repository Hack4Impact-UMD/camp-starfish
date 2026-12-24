import { accountManagementCloudFunctions } from "./features/accountManagement";
import { personDirectoryCloudFunctions } from "./features/personDirectory";
import { processCamperCsv, processCounselorCsv } from "./features/personCsvProcessing";
import { createAttendees, removeAttendee, updateAttendee } from "./features/sessions/attendeeManagement";
import { deleteSession } from "./features/sessions/sessionManagement";

module.exports = {
  ...accountManagementCloudFunctions,
  ...personDirectoryCloudFunctions,
  processCamperCsv,
  processCounselorCsv,
  createAttendees,
  removeAttendee,
  updateAttendee,
  deleteSession
}