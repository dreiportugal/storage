import { expect, it } from "vitest";

import {
  columnNames,
  convertCells,
  findDateOrder,
  guessType,
  readDate,
  withChoices,
} from "./import";

it("suggests types, but only when every cell agrees", () => {
  expect(guessType(["1,200", 3, ""]).type).toBe("number");
  expect(guessType(["₱1,200", "₱3"])).toEqual({
    type: "currency",
    options: { currency: "PHP" },
  });
  expect(guessType(["Yes", "no"]).type).toBe("checkbox");
  expect(guessType(["2026-01-05", new Date("2026-01-06")]).type).toBe("date");
  expect(guessType(["12", "a dozen"]).type).toBe("text");
  expect(guessType([null, ""]).type).toBe("text");
});

it("keeps codes with leading zeros as text", () => {
  expect(guessType(["00123", "00456"]).type).toBe("text");
});

it("never guesses whether 03/04 is March or April", () => {
  expect(findDateOrder(["03/04/2026", "05/06/2026"])).toBeNull();
  expect(guessType(["03/04/2026", "05/06/2026"]).type).toBe("text");
  expect(findDateOrder(["03/04/2026", "25/06/2026"])).toBe("dmy");
  expect(readDate("03/04/2026", "dmy")).toBe("2026-04-03");
  expect(readDate("03/04/2026", "mdy")).toBe("2026-03-04");
  expect(readDate("Dec 2, 2026", null)).toBe("2026-12-02");
  expect(readDate("31/02/2026", "dmy")).toBeNull();
});

it("reports cells that don't fit instead of changing them", () => {
  expect(
    convertCells({ type: "number", options: {} }, ["5", "five", null, 0]),
  ).toEqual({
    values: [5, null, null, 0],
    rejected: [{ row: 1, text: "five" }],
  });
});

it("reuses a choice column's labels and adds the missing ones", () => {
  const options = withChoices(
    { choices: [{ id: "a", label: "New", color: "green" }] },
    ["new", "Used", "used ", null],
  );
  expect(options.choices?.map((choice) => choice.label)).toEqual([
    "New",
    "Used",
  ]);
  expect(
    convertCells({ type: "select", options }, ["NEW", "Used"]).values,
  ).toEqual(["a", options.choices![1]!.id]);
});

it("names blank and repeated headers", () => {
  expect(columnNames(["Item", "", "item"], 4)).toEqual([
    "Item",
    "Column 2",
    "item 2",
    "Column 4",
  ]);
});
