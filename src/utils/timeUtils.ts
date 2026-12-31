import moment, { isMoment } from "moment";
import { Moment } from "moment";
import z from "zod";

export function momentRangesOverlap(range1: [Moment, Moment], range2: [Moment, Moment]): boolean {
  return range1[0].isBefore(range2[1]) && range2[0].isBefore(range1[1]);
}

export function isDayInRange(day: Moment, range: [Moment, Moment]) {
  return range[0].isSameOrBefore(day, 'day') && range[1].isSameOrAfter(day, 'day');
}

const CALENDAR_DAY_FORMAT = "YYYY-MM-DD";

/** Formats a day for storage without a time or timezone, so it stays the same calendar day wherever it's read. */
export function formatCalendarDay(day: Moment): string {
  return day.format(CALENDAR_DAY_FORMAT);
}

/** Reads a stored day as local midnight. Older documents store days as timestamps, which can fall on another day in other timezones. */
export function parseCalendarDay(day: string | { toDate: () => Date }): Moment {
  return typeof day === "string" ? moment(day, CALENDAR_DAY_FORMAT, true) : moment(day.toDate());
}

/**
 * Reads a date typed as MM/DD/YYYY and returns it as YYYY-MM-DD, or null if it isn't a full, real date since 1900.
 * The default parser of DateInput also turns "03/15" into a date in 2001, and "2/30/2012" into March 1.
 */
export function parseTypedDate(value: string): string | null {
  const date = moment(value.trim(), ["MM/DD/YYYY", "M/D/YYYY", "MM/D/YYYY", "M/DD/YYYY"], true);
  return date.isValid() && date.year() >= 1900 ? formatCalendarDay(date) : null;
}

export const TimeOnlyMomentSchema = z.custom<Moment>((obj: unknown) => isMoment(obj) && obj.isValid() && obj.year() === 1970 && obj.month() === 0 && obj.date() === 1).brand("TimeOnlyMoment");
export type TimeOnlyMoment = z.infer<typeof TimeOnlyMomentSchema>;
export function asTimeOnlyMoment(moment: Moment): TimeOnlyMoment {
  return TimeOnlyMomentSchema.parse(moment.clone().set({
    year: 1970,
    month: 0,
    date: 1
  }));
}
export function isTimeOnlyMoment(moment: Moment): moment is TimeOnlyMoment {
  return TimeOnlyMomentSchema.safeParse(moment).success;
}

export const hoursMinutesRegex = /^([01]\d|2[0-3]):[0-5]\d$/;