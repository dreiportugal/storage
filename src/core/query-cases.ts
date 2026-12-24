import type { RowChange } from "./actions";
import type { RowQuery } from "./query";
import { emptyQuery } from "./query";
import type { RowValues } from "./types";

/**
 * Examples that the browser's and the database's versions of a query must both
 * get right. Used only by tests.
 */
export const caseRows: Record<string, RowValues> = {
  hammer: {
    name: "Claw Hammer",
    qty: 24,
    status: "in",
    due: "2026-12-02",
    done: true,
    reorder: 10,
  },
  drill: {
    name: "Cordless drill",
    qty: 3,
    status: "low",
    due: "2026-11-18",
    reorder: 5,
  },
  tape: { name: "tape 100%", qty: 0, status: "out", done: false },
  blank: {},
  paper: {
    name: "Sandpaper",
    qty: 100,
    status: "gone",
    files: [{ id: "f1", name: "Receipt May.pdf", size: 1, type: "" }],
  },
};

const where = (
  column: string,
  kind: RowQuery["filters"][number]["kind"],
  op: RowQuery["filters"][number]["op"],
  value: string | number | boolean | null = null,
): RowQuery => ({ ...emptyQuery, filters: [{ column, kind, op, value }] });

const by = (
  column: string,
  kind: NonNullable<RowQuery["sort"]>["kind"],
  desc = false,
  rank: string[] = [],
): RowQuery => ({ ...emptyQuery, sort: { column, kind, desc, rank } });

const find = (text: string, choices: string[] = []): RowQuery => ({
  ...emptyQuery,
  search: { text, columns: ["name", "qty", "due", "files"], choices },
});

export const queryCases: [string, RowQuery, string][] = [
  ["everything, oldest first", emptyQuery, "hammer drill tape blank paper"],
  ["contains, any case", where("name", "text", "contains", "HAMMER"), "hammer"],
  ["contains, no wildcards", where("name", "text", "contains", "0%"), "tape"],
  ["equals, any case", where("name", "text", "eq", "sandpaper"), "paper"],
  [
    "differs, counting empty",
    where("status", "text", "neq", "in"),
    "drill tape blank paper",
  ],
  ["zero is a number", where("qty", "number", "eq", 0), "tape"],
  ["below", where("qty", "number", "lt", 24), "drill tape"],
  ["at least", where("qty", "number", "gte", 24), "hammer paper"],
  [
    "number differs",
    where("qty", "number", "neq", 24),
    "drill tape blank paper",
  ],
  ["date before", where("due", "text", "lt", "2026-12-01"), "drill"],
  ["date on or after", where("due", "text", "gte", "2026-12-02"), "hammer"],
  [
    "compares with another column",
    {
      ...emptyQuery,
      filters: [
        {
          column: "qty",
          kind: "number",
          op: "lte",
          value: null,
          other: "reorder",
        },
      ],
    },
    "drill",
  ],
  ["empty", where("due", "text", "empty"), "tape blank paper"],
  ["filled", where("files", "text", "filled"), "paper"],
  ["checked", where("done", "checkbox", "eq", true), "hammer"],
  [
    "unchecked or never set",
    where("done", "checkbox", "eq", false),
    "drill tape blank paper",
  ],
  [
    "all filters together",
    {
      ...emptyQuery,
      filters: [
        ...where("qty", "number", "gt", 0).filters,
        ...where("name", "text", "contains", "r").filters,
        ...where("status", "text", "neq", "in").filters,
      ],
    },
    "drill paper",
  ],
  ["search text", find("dRILL"), "drill"],
  ["search numbers", find("24"), "hammer"],
  ["search file names", find("receipt"), "paper"],
  ["search choice labels", find("running", ["low"]), "drill"],
  ["search skips other columns", find("gone"), ""],
  ["sort numbers", by("qty", "number"), "tape drill hammer paper blank"],
  [
    "sort numbers down, empty last",
    by("qty", "number", true),
    "paper hammer drill tape blank",
  ],
  ["sort text", by("name", "text"), "hammer drill paper tape blank"],
  [
    "sort choices in their own order",
    by("status", "rank", false, ["out", "low", "in"]),
    "tape drill hammer blank paper",
  ],
  [
    "sort checked first",
    by("done", "checkbox", true),
    "hammer drill tape blank paper",
  ],
];

/** A button's changes, applied to `{ qty: 3, note: "x" }`. */
export const actionCases: [
  name: string,
  changes: RowChange[],
  expected: RowValues | "below zero",
][] = [
  [
    "adds and subtracts",
    [
      { column: "qty", op: "add", value: -2 },
      { column: "sold", op: "add", value: 2 },
    ],
    { qty: 1, note: "x", sold: 2 },
  ],
  [
    "decimals stay exact",
    [
      { column: "sum", op: "add", value: 0.1 },
      { column: "sum", op: "add", value: 0.2 },
    ],
    { qty: 3, note: "x", sum: 0.3 },
  ],
  [
    "sets and empties",
    [
      { column: "qty", op: "set", value: null },
      { column: "done", op: "set", value: true },
    ],
    { note: "x", done: true },
  ],
  [
    "reaches zero",
    [{ column: "qty", op: "add", value: -3, floor: true }],
    { qty: 0, note: "x" },
  ],
  [
    "stops below zero",
    [{ column: "qty", op: "add", value: -4, floor: true }],
    "below zero",
  ],
  [
    "goes below zero when allowed",
    [{ column: "qty", op: "add", value: -4 }],
    { qty: -1, note: "x" },
  ],
];
