import { describe, expect, it } from "vitest";

import type { Column, Filter, Reminder } from "@/core/types";

import { describeFilters, listNames, schedule, timeAgo } from "./describe";

const column = (id: string, type: Column["type"], name: string): Column => ({
  id,
  tableId: "t",
  name,
  type,
  options:
    type === "select"
      ? { choices: [{ id: "low", label: "Low", color: "red" }] }
      : {},
  position: 1,
});
const columns = [
  column("qty", "number", "On shelf"),
  column("min", "number", "Reorder at"),
  column("due", "date", "Due"),
  column("status", "select", "Status"),
  column("done", "checkbox", "Done"),
];

it.each<[string, Filter]>([
  [
    "On shelf is at most Reorder at",
    { columnId: "qty", op: "lte", value: null, otherId: "min" },
  ],
  ["On shelf is less than 5", { columnId: "qty", op: "lt", value: 5 }],
  ["Due is at most 1 day away", { columnId: "due", op: "within", value: 1 }],
  ["Status is Low", { columnId: "status", op: "eq", value: "low" }],
  ["Done is not checked", { columnId: "done", op: "eq", value: false }],
  ["Due is empty", { columnId: "due", op: "empty", value: null }],
  ["a deleted column", { columnId: "gone", op: "eq", value: 1 }],
])("says %j", (text, filter) => {
  expect(describeFilters([filter], columns)).toBe(text);
});

it("lists names", () => {
  expect(listNames(["Hammer"], 0)).toBe("Hammer");
  expect(listNames(["Hammer", "Drill"], 0)).toBe("Hammer and Drill");
  expect(listNames(["Hammer", "Drill"], 3)).toBe("Hammer, Drill and 3 more");
});

it("says how long ago something was", () => {
  const now = Date.parse("2026-12-24T12:00:00Z");
  expect(timeAgo("2026-12-24T11:59:30Z", now, "en")).toBe("Just now");
  expect(timeAgo("2026-12-24T11:55:00Z", now, "en")).toBe("5 minutes ago");
  expect(timeAgo("2026-12-22T11:55:00Z", now, "en")).toBe("2 days ago");
});

describe("scheduling", () => {
  const now = new Date(2026, 11, 24, 12);
  const at = (year: number, month: number, day: number) =>
    new Date(year, month, day, 9).toISOString();

  it("reads the fields as local time", () => {
    const startAt = at(2026, 11, 25);
    expect(
      schedule(
        { date: "2026-12-25", time: "09:00", repeat: "none" },
        undefined,
        now,
      ),
    ).toEqual({ startAt, dueAt: startAt });
  });

  it("refuses a past time unless it repeats", () => {
    const past = { date: "2026-12-24", time: "09:00" };
    expect(schedule({ ...past, repeat: "none" }, undefined, now)).toEqual({
      problem: "That time has already passed. Pick a later one.",
    });
    expect(schedule({ ...past, repeat: "daily" }, undefined, now)).toEqual({
      startAt: at(2026, 11, 24),
      dueAt: at(2026, 11, 25),
    });
  });

  it("keeps the first date when only the title is edited", () => {
    const existing: Reminder = {
      id: "r",
      title: "Pay rent",
      tableId: null,
      rowId: null,
      startAt: at(2026, 0, 31),
      dueAt: at(2027, 1, 28),
      repeat: "monthly",
    };
    expect(
      schedule(
        { date: "2027-02-28", time: "09:00", repeat: "monthly" },
        existing,
        now,
      ),
    ).toEqual({ startAt: existing.startAt, dueAt: existing.dueAt });
  });
});
