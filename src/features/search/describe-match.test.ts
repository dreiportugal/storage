import { expect, it } from "vitest";

import { buildSearch } from "@/core/query";
import type { Column, Row, RowValues } from "@/core/types";

import { describeMatch, excerpt } from "./describe-match";

const column = (
  id: string,
  type: Column["type"],
  position: number,
  options: Column["options"] = {},
): Column => ({ id, tableId: "t", name: id, type, options, position });
// Out of order on purpose: the lowest position names the row.
const columns = [
  column("Notes", "note", 2),
  column("Item", "text", 1),
  column("Status", "select", 3, {
    choices: [{ id: "low", label: "Running low", color: "red" }],
  }),
  column("Files", "file", 4),
  column("Qty", "number", 5),
];
const describeRow = (values: RowValues, text: string) =>
  describeMatch(
    { id: "r", tableId: "t", seq: 1, values } satisfies Row,
    columns,
    buildSearch(text, columns)!,
  );

it("gives no reason when the title itself matched", () => {
  expect(describeRow({ Item: "Drill", Notes: "a drill" }, "DRILL")).toEqual({
    title: "Drill",
    match: null,
  });
});

it("names the column that matched, by what the person sees", () => {
  const item = { Item: "Tape" };
  expect(describeRow({ ...item, Status: "low" }, "running").match).toEqual({
    column: "Status",
    text: "Running low",
  });
  expect(
    describeRow(
      {
        Files: [
          { id: "1", name: "photo.png", size: 1, type: "" },
          { id: "2", name: "receipt.pdf", size: 1, type: "" },
        ],
      },
      "receipt",
    ),
  ).toEqual({
    title: "Untitled row",
    match: { column: "Files", text: "receipt.pdf" },
  });
  expect(describeRow({ ...item, Qty: 1200 }, "1200").match?.column).toBe("Qty");
});

it("shortens long text around the match", () => {
  const long = `${"start ".repeat(30)}needle${" end".repeat(30)}`;
  const short = excerpt(long, "NEEDLE");
  expect(short).toContain("needle");
  expect(short.length).toBeLessThanOrEqual(82);
  expect(short).toMatch(/^….*…$/);
  expect(excerpt("a short\nnote", "note")).toBe("a short note");
});
