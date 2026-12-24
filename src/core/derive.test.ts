import { expect, it } from "vitest";

import { applyChanges, planAction, undoChanges } from "./actions";
import { ruleQuery } from "./alerts";
import { nextDue } from "./dates";
import { deriveRows, linkedIds } from "./derive";
import { actionCases } from "./query-cases";
import type { ButtonAction, Column, Row, Rule } from "./types";
import { cellText } from "./values";

let position = 0;
const column = (
  id: string,
  tableId: string,
  type: Column["type"],
  options: Column["options"] = {},
): Column => ({ id, tableId, name: id, type, options, position: ++position });
const columns = [
  column("item", "items", "text"),
  column("price", "items", "currency", { currency: "USD" }),
  column("stock", "items", "number"),
  column("sell", "items", "button"),
  column("product", "sales", "link", { tableId: "items" }),
  column("qty", "sales", "number"),
  column("paid", "sales", "number"),
  column("total", "sales", "formula", {
    formula: "{product.price} * {qty}",
    format: "currency",
    currency: "USD",
  }),
  column("a", "sales", "formula", { formula: "{b} + 1" }),
  column("b", "sales", "formula", { formula: "{a} + 1" }),
];
const row = (id: string, tableId: string, values: Row["values"]): Row => ({
  id,
  tableId,
  seq: 1,
  values,
});
const drill = row("i1", "items", { item: "Drill", price: 40, stock: 3 });
const linked = new Map([[drill.id, drill]]);

it("names links and works out formulas across them", () => {
  const sales = [
    row("s1", "sales", { product: "i1", qty: 2 }),
    row("s2", "sales", { product: "gone", qty: 2 }),
  ];
  const [first, second] = deriveRows(sales, columns, linked);
  const text = (from: Row, id: string) =>
    cellText(
      from,
      columns.find((item) => item.id === id)!,
    );
  expect(text(first!, "product")).toBe("Drill");
  expect(first!.derived!.total).toEqual({ value: 80, text: "$80.00" });
  expect(text(second!, "product")).toBe("");
  expect(text(second!, "total")).toBe("");
  // Formulas that depend on each other stop instead of looping.
  expect(text(first!, "a")).toBe("Can't calculate");
  expect(first!.values).toEqual({ product: "i1", qty: 2 });
  expect([...linkedIds(sales, columns)]).toEqual([
    ["items", new Set(["i1", "gone"])],
  ]);
});

const sell: ButtonAction = {
  ask: "How many?",
  changes: [
    {
      columnId: "stock",
      op: "subtract",
      source: { from: "asked" },
      stopBelowZero: true,
    },
  ],
  newRow: {
    tableId: "sales",
    values: [
      { columnId: "product", source: { from: "row" } },
      { columnId: "qty", source: { from: "asked" } },
      { columnId: "paid", source: { from: "column", columnId: "price" } },
    ],
  },
};

it("plans what a button does", () => {
  const plan = planAction(sell, drill, columns, 2, "2026-12-24");
  expect(plan).toEqual({
    changes: [{ column: "stock", op: "add", value: -2, floor: true }],
    newRow: { tableId: "sales", values: { product: "i1", qty: 2, paid: 40 } },
  });
  expect(() => planAction(sell, drill, columns, null, "")).toThrow(
    "Enter a number",
  );
  expect(() =>
    planAction(
      sell,
      drill,
      columns.filter((item) => item.id !== "stock"),
      2,
      "",
    ),
  ).toThrow("was deleted");
});

it.each(actionCases)("button: %s", (_name, changes, expected) => {
  const before = { qty: 3, note: "x" };
  const after = applyChanges(before, changes);
  expect(after).toEqual(expected);
  if (after !== "below zero") {
    expect(applyChanges(after, undoChanges(changes, before))).toMatchObject(
      before,
    );
  }
});

it("won't check a rule that has lost a condition", () => {
  const rule: Rule = {
    id: "r",
    tableId: "items",
    name: "Low",
    enabled: true,
    filters: [
      { columnId: "stock", op: "lte", value: 5 },
      { columnId: "deleted", op: "eq", value: 1 },
    ],
  };
  expect(ruleQuery(rule, columns)).toBeNull();
  expect(ruleQuery({ ...rule, filters: [] }, columns)).toBeNull();
  expect(
    ruleQuery({ ...rule, filters: rule.filters.slice(0, 1) }, columns)!.filters,
  ).toHaveLength(1);
});

it("turns days away into a date", () => {
  const due = column("due", "items", "date");
  const query = ruleQuery(
    {
      id: "r",
      tableId: "items",
      name: "Due",
      enabled: true,
      filters: [{ columnId: "due", op: "within", value: 3 }],
    },
    [...columns, due],
    "2026-12-30",
  );
  expect(query!.filters).toEqual([
    { column: "due", kind: "text", op: "lte", value: "2027-01-02" },
  ]);
});

it("finds a reminder's next time, skipping missed ones", () => {
  const at = (...parts: [number, number, number, number?]) =>
    new Date(parts[0], parts[1] - 1, parts[2], parts[3] ?? 9);
  const next = (
    start: Date,
    repeat: "none" | "daily" | "weekly" | "monthly",
    now: Date,
  ) => {
    const due = nextDue({ startAt: start.toISOString(), repeat }, now);
    return due && new Date(due);
  };
  const start = at(2026, 1, 31);
  expect(next(start, "none", start)).toBeNull();
  expect(next(start, "daily", start)).toEqual(at(2026, 2, 1));
  expect(next(start, "daily", at(2026, 12, 24, 8))).toEqual(at(2026, 12, 24));
  expect(next(start, "weekly", at(2026, 2, 8))).toEqual(at(2026, 2, 14));
  expect(next(start, "monthly", start)).toEqual(at(2026, 2, 28));
  expect(next(start, "monthly", at(2026, 2, 28))).toEqual(at(2026, 3, 31));
});

it("works out formulas that reuse each other quickly, and caps long text", () => {
  // Without remembering results this would take 8 to the power of 20 steps.
  const chain = (first: string, join: string) => [
    column("f0", "chain", "formula", { formula: first }),
    ...Array.from({ length: 20 }, (_, n) =>
      column(`f${n + 1}`, "chain", "formula", {
        formula: Array(8).fill(`{f${n}}`).join(join),
      }),
    ),
  ];
  const last = (all: Column[]) =>
    // Starts from the last one, the worst order.
    cellText(
      deriveRows([row("r", "chain", {})], all.toReversed(), new Map())[0]!,
      all.at(-1)!,
    );
  expect(last(chain("0", " + "))).toBe("0");
  expect(last(chain('"word"', " & "))).toBe("Can't calculate");
});
