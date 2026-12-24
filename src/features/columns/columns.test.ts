import { expect, it } from "vitest";

import type { ButtonAction, Column, ColumnType } from "@/core/types";

import {
  draftAction,
  readAction,
  sourceChoices,
  startValues,
} from "./action-draft";
import { dependsOnItself, readFormula } from "./formula-check";

let position = 0;
const column = (
  tableId: string,
  id: string,
  type: ColumnType,
  options: Column["options"] = {},
): Column => ({ id, tableId, name: id, type, options, position: ++position });

const columns = [
  column("items", "Item", "text"),
  column("items", "Stock", "number"),
  column("items", "Price", "currency"),
  column("items", "Sell", "button"),
  column("sales", "Product", "link", { tableId: "items" }),
  column("sales", "Qty", "number"),
  column("sales", "Paid", "currency"),
  column("sales", "On", "date"),
];
const tables = ["items", "sales"];

const sell: ButtonAction = {
  ask: "How many?",
  changes: [
    {
      columnId: "Stock",
      op: "subtract",
      source: { from: "asked" },
      stopBelowZero: true,
    },
  ],
  newRow: {
    tableId: "sales",
    values: [
      { columnId: "Product", source: { from: "row" } },
      { columnId: "Qty", source: { from: "asked" } },
      { columnId: "Paid", source: { from: "column", columnId: "Price" } },
      { columnId: "On", source: { from: "today" } },
    ],
  },
};
const draft = () => draftAction(sell, "items", columns);
const read = (value: ReturnType<typeof draft>, from = columns) =>
  readAction(value, "items", from, tables);

it("keeps an action the same when it is opened and saved", () => {
  expect(read(draft())).toEqual({ action: sell });
});

it("asks for what is missing", () => {
  const start = draft();
  expect(read({ ...start, question: " " })).toHaveProperty("problem");
  expect(read({ ...start, asks: false })).toHaveProperty("problem");
  expect(read({ ...start, changes: [], newRowTable: "" })).toHaveProperty(
    "problem",
  );
  const [change] = start.changes;
  const fixed = (text: string) =>
    read({
      ...start,
      changes: [{ ...change!, source: { kind: "fixed", text } }],
    });
  expect(fixed("")).toHaveProperty("problem");
  expect(fixed("-2")).toHaveProperty("problem");
  expect(fixed("2")).toHaveProperty("action");
  // An answer nobody uses, because the new row was switched off.
  expect(
    read({
      ...start,
      newRowTable: "",
      changes: [{ ...change!, source: { kind: "fixed", text: "2" } }],
    }),
  ).toHaveProperty("problem");
});

it("points out deleted columns instead of saving a broken button", () => {
  const without = (id: string) => columns.filter((item) => item.id !== id);
  expect(read(draft(), without("Stock"))).toHaveProperty("problem");
  expect(read(draft(), without("Price"))).toHaveProperty("problem");
  expect(read(draft(), without("On"))).toMatchObject({
    action: { newRow: { values: { length: 3 } } },
  });
});

it("offers only sources that fit the column", () => {
  const choices = (id: string) => {
    const target = columns.find((item) => item.id === id)!;
    const found = sourceChoices(target, "items", columns);
    return [
      ...found.fixed.map((choice) => choice.value),
      ...found.columns.map((item) => item.id),
    ].join(" ");
  };
  expect(choices("Product")).toBe("row fixed");
  expect(choices("Qty")).toBe("asked fixed Stock Price");
  expect(choices("On")).toBe("today fixed");
  expect(startValues("sales", "items", columns)).toEqual({
    Product: { kind: "row", text: "" },
  });
});

it("refuses formulas that lead back to themselves", () => {
  const formulas = [
    ...columns,
    column("items", "A", "formula", { formula: "{B} + 1" }),
    column("items", "B", "formula", { formula: "{Stock}" }),
  ];
  expect(dependsOnItself("B", "{Stock} * 2", formulas)).toBe(false);
  expect(dependsOnItself("B", "{A} * 2", formulas)).toBe(true);
  expect(readFormula("{A}", "items", formulas, "B")).toHaveProperty("problem");
  expect(readFormula("{stock} * 2", "items", formulas, "B")).toEqual({
    formula: "{Stock} * 2",
  });
  expect(readFormula("{Nope}", "items", formulas)).toHaveProperty("problem");
});
