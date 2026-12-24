import type { Reminder } from "./types";

const pad = (value: number) => String(value).padStart(2, "0");

/** Today's date where the person is, as YYYY-MM-DD. */
export const localToday = (now = new Date()) =>
  `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;

export function addDays(date: string, days: number): string {
  const result = new Date(`${date}T00:00:00Z`);
  result.setUTCDate(result.getUTCDate() + days);
  return Number.isNaN(result.getTime())
    ? date
    : result.toISOString().slice(0, 10);
}

export const daysBetween = (from: string, to: string) =>
  Math.round(
    (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) /
      86_400_000,
  );

/**
 * When a repeating reminder is next due after `now`. Works in local time, so
 * 9:00 stays 9:00 when the clocks change. Occurrences that were missed while
 * the app was closed are skipped.
 */
export function nextDue(
  { startAt, repeat }: Pick<Reminder, "startAt" | "repeat">,
  now = new Date(),
): string | null {
  if (repeat === "none") return null;
  const start = new Date(startAt);
  const at = (step: number) => {
    const next = new Date(start);
    if (repeat === "monthly") {
      // The 31st falls back to a shorter month's last day.
      next.setDate(1);
      next.setMonth(start.getMonth() + step);
      const last = new Date(next.getFullYear(), next.getMonth() + 1, 0);
      next.setDate(Math.min(start.getDate(), last.getDate()));
    } else {
      next.setDate(start.getDate() + step * (repeat === "weekly" ? 7 : 1));
    }
    return next;
  };
  const days = (now.getTime() - start.getTime()) / 86_400_000;
  const length = { daily: 1, weekly: 7, monthly: 31 }[repeat];
  let step = Math.max(1, Math.floor(days / length) - 1);
  while (at(step) <= now) step++;
  return at(step).toISOString();
}
