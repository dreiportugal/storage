import { describe, expect, it } from "vitest";

import {
  compileFormula,
  evaluate,
  formulaColumns,
  parseFormula,
  showFormula,
  type FormulaValue,
} from "./formula";
import type { Column } from "./types";

const values: Record<string, FormulaValue> = {
  price: 12.5,
  qty: 3,
  blank: null,
  due: "2026-12-30",
  sent: "2026-12-24",
  name: "Drill",
};
const run = (text: string) =>
  evaluate(parseFormula(text), (ref) => values[ref] ?? null);

it.each<[string, FormulaValue]>([
  ["{price} * {qty}", 37.5],
  ["2 + 3 * 4 - 1", 13],
  ["(2 + 3) * 4", 20],
  ["10 - 4 - 3", 3],
  ["-{qty} * 2", -6],
  ["2 * -3", -6],
  ["0.1 + 0.2", 0.3],
  ["{price} + {blank}", 12.5],
  ["{price} * {blank}", null],
  ["{blank} - {blank}", null],
  ["{due} - {sent}", 6],
  ["{sent} + 10", "2027-01-03"],
  ["{due} < {sent}", false],
  ['IF({qty} < 5, "Low", "Fine")', "Low"],
  ["IF({blank} = 0, 1, 1 / 0) ", null],
  ["IF({qty} = 0, 0, 6 / {qty})", 2],
  ['{name} & " x" & {qty}', "Drill x3"],
  ['{name} = "drill"', true],
  ["ROUND(1.005, 2)", 1.01],
  ["ROUND(-2.4)", -2],
  ["max(1, {blank}, 7)", 7],
  ["MIN({due}, {sent})", "2026-12-24"],
  ["SUM({price}, {blank}, 1)", 13.5],
  ["AND({qty} > 1, NOT({qty} > 5))", true],
])("%s", (text, expected) => {
  if (text.startsWith("IF({blank} = 0")) {
    expect(() => run(text)).toThrow("divide by zero");
  } else expect(run(text)).toBe(expected);
});

it.each([
  ["1 +", "isn't finished"],
  ["(1 + 2", 'A ")" is missing'],
  ["1 2", "missing before"],
  ["price * 2", "PRICE"],
  ["constructor(1)", "isn't a function"],
  ["{name} * 2", "only works with numbers"],
  ["IF(1, 2)", "IF needs 3"],
  ["1 ; 2", "Can't read"],
  ["(".repeat(200), "too long"],
])("explains %s", (text, message) => {
  expect(() => run(text)).toThrow(message);
});

describe("names and ids", () => {
  const column = (
    id: string,
    tableId: string,
    name: string,
    type: Column["type"] = "number",
    options: Column["options"] = {},
  ): Column => ({ id, tableId, name, type, options, position: 1 });
  const columns = [
    column("q", "sales", "Qty"),
    column("p", "sales", "Product", "link", { tableId: "items" }),
    column("t", "sales", "Total", "formula"),
    column("c", "items", "Unit price", "currency"),
  ];
  const available = formulaColumns("sales", columns, "t");

  it("offers linked columns, and not the formula itself", () => {
    expect(available.map(({ label }) => label)).toEqual([
      "Qty",
      "Product.Unit price",
    ]);
  });

  it("stores ids and shows names, leaving quoted text alone", () => {
    const stored = compileFormula(
      '{qty} * {Product.Unit price} & "{Qty}"',
      available,
    );
    expect(stored).toBe('{q} * {p.c} & "{Qty}"');
    expect(showFormula(stored, available)).toBe(
      '{Qty} * {Product.Unit price} & "{Qty}"',
    );
    expect(() => compileFormula("{Cost} * 2", available)).toThrow('"Cost"');
  });
});
