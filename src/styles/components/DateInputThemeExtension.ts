import { DateInput } from "@mantine/dates";
import DatePickerThemeExtension from "./DatePickerThemeExtension";
import TextInputThemeExtension from "./TextInputThemeExtension";
import { parseTypedDate } from "@/utils/timeUtils";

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
