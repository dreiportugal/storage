import { expect, it } from "vitest";

import type { SheetCell } from "@/core/import";
import { limits, type Column } from "@/core/types";

import { previewImport, splitSheet, suggestDrafts, type Draft } from "./plan";

const sheet = (...rows: SheetCell[][]) => ({
  name: "Sheet",
  rows: rows.map((cells, index) => ({ number: index + 1, cells })),
});
const existing: Column[] = [
  {
    id: "item",
    tableId: "t",
    name: "Item",
    type: "text",
    options: {},
    position: 1,
  },
  {
    id: "status",
    tableId: "t",
    name: "Status",
    type: "select",
    options: { choices: [{ id: "new", label: "New", color: "green" }] },
    position: 2,
  },
];

function prepare(
  rows: SheetCell[][],
  columns: Column[] = [],
  edit: (drafts: Draft[]) => Draft[] = (drafts) => drafts,
) {
  const source = splitSheet(sheet(...rows), true);
  const drafts = edit(suggestDrafts(source, columns));
  return {
    drafts,
    preview: previewImport({
      drafts,
      rows: source.rows,
      existing: columns,
      currency: "PHP",
    }),
  };
}

it("matches existing columns by name and adds missing choices", () => {
  const { drafts, preview } = prepare(
    [
      [" item ", "STATUS", "Qty"],
      ["Saw", "new", 2],
      ["Tape", "Used", 5],
    ],
    existing,
  );
  const [changed] = preview.plan.changedColumns;
  const used = changed!.options.choices![1]!;
  expect(changed!.id).toBe("status");
  expect(used.label).toBe("Used");
  expect(preview.plan.newColumns).toEqual([
    { id: drafts[2]!.id, name: "Qty", type: "number", options: {} },
  ]);
  expect(preview.plan.rows).toEqual([
    { item: "Saw", status: "new", [drafts[2]!.id]: 2 },
    { item: "Tape", status: used.id, [drafts[2]!.id]: 5 },
  ]);
});

it("skips blank columns and rows, and hides unused ones", () => {
  const { drafts, preview } = prepare([
    ["Item", "Empty", null],
    ["Saw", null, null],
    [null, " ", null],
  ]);
  expect(drafts.map((draft) => draft.target.kind)).toEqual(["new", "skip"]);
  expect(preview.plan.rows).toHaveLength(1);
});

it("reports cells that don't fit by their row in the file", () => {
  const { preview } = prepare([["Qty"], ["1"], ["two"], ["3"]], [], (drafts) =>
    drafts.map((draft) => ({
      ...draft,
      target: { kind: "new", type: "number" },
    })),
  );
  expect(preview.rejectedCount).toBe(1);
  expect(preview.examples).toEqual([{ column: "Qty", row: 3, text: "two" }]);
  expect(preview.plan.rows).toHaveLength(2);
});

it("uses the symbol's currency, else the workspace's", () => {
  const { preview } = prepare(
    [
      ["A", "B"],
      ["€5", "7"],
    ],
    [],
    (drafts) =>
      drafts.map((draft) => ({
        ...draft,
        target: { kind: "new", type: "currency" },
      })),
  );
  expect(
    preview.plan.newColumns.map((column) => column.options.currency),
  ).toEqual(["EUR", "PHP"]);
});

it("refuses two columns going to one place, and too many rows", () => {
  const clash = prepare(
    [
      ["A", "B"],
      ["x", "y"],
    ],
    existing,
    (drafts) =>
      drafts.map((draft) => ({
        ...draft,
        target: { kind: "existing", columnId: "item" },
      })),
  );
  expect(clash.preview.problem).toMatch(/"A" and "B" both go into Item/);

  const many = Array.from({ length: limits.importRows + 1 }, () => ["x"]);
  expect(prepare([["A"], ...many]).preview.problem).toMatch(/split it/);
});
