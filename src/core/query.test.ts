import { describe, expect, it } from "vitest";

import { buildQuery, compareRows, emptyConfig, matchesQuery } from "./query";
import { caseRows, queryCases } from "./query-cases";
import type { Column, Row } from "./types";

const rows: Row[] = Object.entries(caseRows).map(([id, values], seq) => ({
  id,
  tableId: "t",
  seq,
  values,
}));

describe("rows in the browser", () => {
  it.each(queryCases)("%s", (_name, query, expected) => {
    const found = rows
      .filter((row) => matchesQuery(row, query))
      .toSorted(compareRows(query.sort));
    expect(found.map((row) => row.id).join(" ")).toBe(expected);
  });
});

describe("buildQuery", () => {
  const column = (id: string, type: Column["type"], options = {}): Column => ({
    id,
    tableId: "t",
    name: id,
    type,
    options,
    position: 1,
  });
  const columns = [
    column("name", "text"),
    column("status", "select", {
      choices: [{ id: "low", label: "Running low", color: "red" }],
    }),
  ];

  it("ignores unfinished filters and deleted columns", () => {
    const query = buildQuery(
      {
        ...emptyConfig,
        filters: [
          { columnId: "name", op: "contains", value: "" },
          { columnId: "gone", op: "eq", value: "x" },
          { columnId: "name", op: "empty", value: null },
        ],
        sort: { columnId: "gone", desc: false },
      },
      columns,
    );
    expect(query.filters.map((filter) => filter.op)).toEqual(["empty"]);
    expect(query.sort).toBeNull();
  });

  it("searches choices by their label", () => {
    expect(buildQuery(emptyConfig, columns, " low ").search).toEqual({
      text: "low",
      columns: ["name"],
      choices: ["low"],
    });
  });
});
