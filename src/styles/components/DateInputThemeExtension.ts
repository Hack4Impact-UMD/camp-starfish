import { DateInput } from "@mantine/dates";
import DatePickerThemeExtension from "./DatePickerThemeExtension";
import TextInputThemeExtension from "./TextInputThemeExtension";

const DateInputThemeExtension = DateInput.extend({
  classNames: {
    ...DatePickerThemeExtension.classNames,
    ...TextInputThemeExtension.classNames,
  },
  defaultProps: {
    ...DatePickerThemeExtension.defaultProps,
    valueFormat: "MM/DD/YYYY",
    placeholder: "MM/DD/YYYY",
  },
});

export default DateInputThemeExtension;
