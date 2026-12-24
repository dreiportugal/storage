import { expect, it } from "vitest";

import {
  addDays,
  addMonths,
  firstWeekday,
  formatDate,
  localToday,
  monthDays,
} from "./calendar-dates";

it("steps across years and leap days", () => {
  expect(addMonths("2026-12", 1)).toBe("2027-01");
  expect(addMonths("2026-01", -1)).toBe("2025-12");
  expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
  expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
});

it("fills whole weeks from the chosen first day", () => {
  const sunday = monthDays("2026-12", 0);
  expect([sunday[0], sunday.at(-1), sunday.length]).toEqual([
    "2026-11-29",
    "2027-01-02",
    35,
  ]);
  expect(monthDays("2026-12", 1)[0]).toBe("2026-11-30");
  // February 2026 starts on a Sunday and is exactly four weeks long.
  expect(monthDays("2026-02", 0)).toHaveLength(28);
  expect(monthDays("2026-02", 1)).toHaveLength(35);
});

it("uses the person's own date for today, and never shifts a stored one", () => {
  expect(localToday(new Date(2026, 0, 5, 23, 59))).toBe("2026-01-05");
  expect(formatDate("2026-01-01", { dateStyle: "long" }, "en-US")).toBe(
    "January 1, 2026",
  );
});

it("starts the week where the locale does", () => {
  expect(firstWeekday("en-US")).toBe(0);
  expect(firstWeekday("de-DE")).toBe(1);
});
