import { addDays } from "@/core/dates";

export { addDays, localToday } from "@/core/dates";

/**
 * Calendar maths on "YYYY-MM-DD" and "YYYY-MM" strings. Everything is worked
 * out in UTC, so a date never moves to its neighbour in another time zone.
 */
const toUtc = (date: string) => new Date(`${date}T00:00:00Z`);

export function addMonths(month: string, count: number) {
  const next = toUtc(`${month}-01`);
  next.setUTCMonth(next.getUTCMonth() + count);
  return next.toISOString().slice(0, 7);
}

/** Day of the week that starts the calendar: 0 is Sunday, 6 is Saturday. */
export function firstWeekday(locale: string) {
  // Newer than TypeScript's own definitions, and missing in some browsers.
  const info = new Intl.Locale(locale) as Intl.Locale & {
    getWeekInfo?: () => { firstDay: number };
    weekInfo?: { firstDay: number };
  };
  return ((info.getWeekInfo?.() ?? info.weekInfo)?.firstDay ?? 0) % 7;
}

/** Whole weeks covering the month, including days of the months around it. */
export function monthDays(month: string, weekStart: number) {
  const first = `${month}-01`;
  const lead = (toUtc(first).getUTCDay() - weekStart + 7) % 7;
  const length = toUtc(addDays(`${addMonths(month, 1)}-01`, -1)).getUTCDate();
  return Array.from({ length: Math.ceil((lead + length) / 7) * 7 }, (_, day) =>
    addDays(first, day - lead),
  );
}

export const formatDate = (
  date: string,
  options: Intl.DateTimeFormatOptions,
  locale?: string,
) =>
  new Intl.DateTimeFormat(locale, { ...options, timeZone: "UTC" }).format(
    toUtc(date),
  );
