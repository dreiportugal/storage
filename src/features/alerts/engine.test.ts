import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { Column, Notice, Reminder, Rule } from "@/core/types";

import {
  createAlertEngine,
  settleTime,
  tickTime,
  type AlertEngine,
  type EngineState,
} from "./engine";

const number = (id: string, tableId: string): Column => ({
  id,
  tableId,
  name: "Stock",
  type: "number",
  options: {},
  position: 1,
});
const rule = (id: string, patch: Partial<Rule> = {}): Rule => ({
  id,
  tableId: "t",
  name: id,
  filters: [{ columnId: "stock", op: "lte", value: 5 }],
  enabled: true,
  ...patch,
});
const reminder = (dueAt: string, patch: Partial<Reminder> = {}): Reminder => ({
  id: "r",
  title: "Count stock",
  tableId: null,
  rowId: null,
  startAt: dueAt,
  dueAt,
  repeat: "none",
  ...patch,
});
const notice = { id: "n" } as Notice;

let state: EngineState;
let engine: AlertEngine;
const checkRule = vi.fn<(id: string) => Promise<Notice | null>>();
const fireReminder =
  vi.fn<
    (id: string, due: string, next: string | null) => Promise<Notice | null>
  >();
const onNotice = vi.fn();
const checked = () => checkRule.mock.calls.map(([id]) => id);
const flush = () => vi.advanceTimersByTimeAsync(0);

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2026, 11, 24, 12) });
  checkRule.mockReset().mockResolvedValue(null);
  fireReminder.mockReset().mockResolvedValue(notice);
  onNotice.mockReset();
  state = {
    rules: [
      rule("a"),
      rule("b", {
        tableId: "u",
        filters: [{ columnId: "stock-u", op: "lte", value: 5 }],
      }),
    ],
    reminders: [],
    tables: [{ id: "t" }, { id: "u" }],
    columns: [number("stock", "t"), number("stock-u", "u")],
  };
  engine = createAlertEngine({
    store: { checkRule, fireReminder },
    getState: () => state,
    onNotice,
    onReminderFired: (id, dueAt) => {
      state.reminders = state.reminders.map((item) =>
        item.id === id ? { ...item, dueAt } : item,
      );
    },
  });
});
afterEach(() => {
  engine.stop();
  vi.useRealTimers();
});

it("skips rules that are off, broken or without a table", async () => {
  state.rules.push(
    rule("off", { enabled: false }),
    rule("broken", { filters: [{ columnId: "gone", op: "lte", value: 5 }] }),
    rule("no table", { tableId: "gone" }),
  );
  checkRule.mockResolvedValueOnce(notice);
  engine.checkAll();
  await flush();
  expect(checked()).toEqual(["a", "b"]);
  expect(onNotice).toHaveBeenCalledExactlyOnceWith(notice);
});

it("checks only the changed table, once per burst of edits", async () => {
  engine.tableChanged("t");
  engine.tableChanged("t");
  await flush();
  expect(checkRule).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(settleTime);
  expect(checked()).toEqual(["a"]);
});

it("never overlaps, and checks again after a change mid-check", async () => {
  const answers: (() => void)[] = [];
  checkRule.mockImplementation(
    () => new Promise((resolve) => answers.push(() => resolve(null))),
  );
  engine.checkRule("a");
  engine.checkRule("a");
  engine.checkRule("a");
  await flush();
  expect(checkRule).toHaveBeenCalledTimes(1);
  answers[0]!();
  await flush();
  expect(checkRule).toHaveBeenCalledTimes(2);
  answers[1]!();
  await flush();
  expect(checkRule).toHaveBeenCalledTimes(2);
});

it("retries a failed check on a later tick", async () => {
  engine.tick();
  await flush();
  checkRule.mockClear();
  checkRule.mockRejectedValueOnce(new Error("offline"));
  engine.checkRule("a");
  await flush();
  expect(checked()).toEqual(["a"]);
  await vi.advanceTimersByTimeAsync(tickTime * 3);
  expect(checked()).toEqual(["a", "a"]);
});

it("checks everything again when the date changes", async () => {
  engine.tick();
  await flush();
  checkRule.mockClear();
  await vi.advanceTimersByTimeAsync(11 * 3_600_000);
  expect(checkRule).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(3_600_000 + tickTime);
  expect(checked()).toEqual(["a", "b"]);
});

it("fires a reminder on time, once, and moves it on", async () => {
  const due = new Date(2026, 11, 24, 12, 0, 10).toISOString();
  state.reminders = [reminder(due, { repeat: "daily" })];
  engine.tick();
  await vi.advanceTimersByTimeAsync(9_000);
  expect(fireReminder).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1_000);
  const next = new Date(2026, 11, 25, 12, 0, 10).toISOString();
  expect(fireReminder).toHaveBeenCalledExactlyOnceWith("r", due, next);
  expect(onNotice).toHaveBeenCalledExactlyOnceWith(notice);
  await vi.advanceTimersByTimeAsync(tickTime * 2);
  expect(fireReminder).toHaveBeenCalledTimes(1);
});

it("retries a reminder that couldn't be saved, without hurrying", async () => {
  state.reminders = [reminder(new Date(2026, 11, 1).toISOString())];
  fireReminder.mockRejectedValueOnce(new Error("offline"));
  engine.tick();
  await vi.advanceTimersByTimeAsync(tickTime - 1);
  expect(fireReminder).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(1);
  expect(fireReminder).toHaveBeenCalledTimes(2);
  expect(onNotice).toHaveBeenCalledTimes(1);
});

it("does nothing more once stopped", async () => {
  engine.tableChanged("t");
  engine.tick();
  engine.stop();
  await flush();
  checkRule.mockClear();
  await vi.advanceTimersByTimeAsync(tickTime * 2);
  expect(checkRule).not.toHaveBeenCalled();
});
