import { DateInput } from "@mantine/dates";
import DatePickerThemeExtension from "./DatePickerThemeExtension";
import TextInputThemeExtension from "./TextInputThemeExtension";
import moment from "moment";

/** Only full, real dates. The default parser also turns "03/15" into a date in 2001, and "2/30/2012" into March 1. */
function parseTypedDate(value: string): string | null {
  const date = moment(value.trim(), ["MM/DD/YYYY", "M/D/YYYY", "MM/D/YYYY", "M/DD/YYYY"], true);
  return date.isValid() ? date.format("YYYY-MM-DD") : null;
}

const DateInputThemeExtension = DateInput.extend({
  classNames: {
    ...DatePickerThemeExtension.classNames,
    ...TextInputThemeExtension.classNames,
  },
  defaultProps: {
    ...DatePickerThemeExtension.defaultProps,
    valueFormat: "MM/DD/YYYY",
    placeholder: "MM/DD/YYYY",
    dateParser: parseTypedDate,
    minDate: "1900-01-01",
  },
});

export default DateInputThemeExtension;
