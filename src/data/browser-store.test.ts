import { beforeEach, expect, it, vi } from "vitest";

import { emptyQuery, type RowQuery } from "@/core/query";

import { browserStoreKey, createBrowserStore } from "./browser-store";
import { BelowZeroError } from "./store";

const store = createBrowserStore(localStorage);
const table = {
  id: "t",
  workspaceId: "w",
  name: "Items",
  icon: "box",
  color: "green",
  position: 1,
} as const;

beforeEach(() => localStorage.clear());

it("pages through rows in order and skips deleted ones", async () => {
  await store.addTable(table);
  for (const id of ["a", "b", "c", "d"]) {
    await store.addRow({ id, tableId: "t", values: {} }, "w");
  }
  await store.setRowDeleted("b", true);

  const first = await store.queryRows("t", emptyQuery, 0, 2);
  expect(first.rows.map((row) => row.id)).toEqual(["a", "c"]);
  expect(first.total).toBe(3);
  const second = await store.queryRows("t", emptyQuery, 2, 2);
  expect(second.rows.map((row) => row.id)).toEqual(["d"]);
  expect((await store.load()).rowCounts).toEqual({ t: 3 });
});

it("restores a deleted table", async () => {
  await store.addTable(table);
  await store.setTableDeleted("t", true);
  expect((await store.load()).tables).toEqual([]);
  await store.setTableDeleted("t", false);
  expect((await store.load()).tables).toHaveLength(1);
});

it("never overwrites data it can't read", async () => {
  localStorage.setItem(browserStoreKey, "{broken");
  await expect(store.load()).rejects.toThrow(/can't be read/);
  await expect(store.addTable(table)).rejects.toThrow(/can't be read/);
  expect(localStorage.getItem(browserStoreKey)).toBe("{broken");
});

it("reports when the browser is out of space", async () => {
  await store.load();
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new DOMException("full", "QuotaExceededError");
  });
  await expect(store.addTable(table)).rejects.toThrow(/storage is full/);
});

it("opens workspaces saved before views existed", async () => {
  await store.addTable(table);
  const saved = JSON.parse(localStorage.getItem(browserStoreKey)!);
  delete saved.views;
  localStorage.setItem(browserStoreKey, JSON.stringify(saved));

  expect((await store.load()).views).toEqual([]);
  expect((await store.load()).tables).toHaveLength(1);
});

const low: RowQuery = {
  ...emptyQuery,
  filters: [{ column: "qty", kind: "number", op: "lte", value: 5 }],
};

it("reports a row once per time it starts to match a rule", async () => {
  await store.addTable(table);
  await store.addRule(
    { id: "r", tableId: "t", name: "Low", filters: [], enabled: true },
    "w",
  );
  await store.addRow({ id: "a", tableId: "t", values: { qty: 2 } }, "w");
  await store.addRow({ id: "b", tableId: "t", values: { qty: 9 } }, "w");

  const first = await store.checkRule("r", low);
  expect(first).toMatchObject({ title: "Low", rowIds: ["a"], readAt: null });
  expect(await store.checkRule("r", low)).toBeNull();

  // While unread, the same notice grows.
  await store.updateRow("b", { qty: 1 });
  const second = await store.checkRule("r", low);
  expect(second).toMatchObject({ id: first!.id, rowIds: ["a", "b"] });

  // Restocked, then low again.
  await store.markRead([first!.id]);
  await store.updateRow("a", { qty: 50 });
  expect(await store.checkRule("r", low)).toBeNull();
  await store.updateRow("a", { qty: 0 });
  const third = await store.checkRule("r", low);
  expect(third).toMatchObject({ rowIds: ["a"] });
  expect(third!.id).not.toBe(first!.id);
  expect((await store.loadAlerts("w")).notices.map(({ id }) => id)).toEqual([
    third!.id,
    first!.id,
  ]);
});

it("fires a reminder once, then moves it on", async () => {
  const [due, next] = ["2026-12-24T09:00:00.000Z", "2026-12-25T09:00:00.000Z"];
  await store.addReminder(
    {
      id: "m",
      title: "Count stock",
      tableId: null,
      rowId: null,
      startAt: due,
      dueAt: due,
      repeat: "daily",
    },
    "w",
  );
  expect(await store.fireReminder("m", due, next)).toMatchObject({
    title: "Count stock",
    reminderId: "m",
  });
  expect(await store.fireReminder("m", due, next)).toBeNull();
  expect((await store.loadAlerts("w")).reminders[0]!.dueAt).toBe(next);
});

it("adds nothing when a button would go below zero", async () => {
  await store.addTable(table);
  await store.addRow({ id: "a", tableId: "t", values: { qty: 1 } }, "w");
  const sale = { id: "s", tableId: "t", values: { sold: 2 } };
  const take = (value: number) => [
    { column: "qty", op: "add" as const, value, floor: true },
  ];
  await expect(store.runAction("a", take(-2), sale, "w")).rejects.toThrow(
    BelowZeroError,
  );
  expect((await store.load()).rowCounts).toEqual({ t: 1 });
  expect(await store.runAction("a", take(-1), sale, "w")).toEqual({ qty: 0 });
  expect((await store.load()).rowCounts).toEqual({ t: 2 });
});
