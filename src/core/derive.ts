import { byPosition } from "./position";
import {
  evaluate,
  FormulaError,
  parseFormula,
  type FormulaValue,
} from "./formula";
import {
  limits,
  type CellValue,
  type Column,
  type Derived,
  type Row,
} from "./types";
import { formatCell, isRealDate } from "./values";

/** Shown in place of a formula that can't be worked out for a row. */
export const formulaProblem = "Can't calculate";

export function formatResult(
  { options }: Pick<Column, "options">,
  value: FormulaValue,
): string {
  if (value === null) return "";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "string") {
    return isRealDate(value)
      ? formatCell({ type: "date", options: {} }, value)
      : value;
  }
  if (options.format === "percent") {
    return new Intl.NumberFormat(undefined, {
      style: "percent",
      maximumFractionDigits: 2,
    }).format(value);
  }
  return formatCell(
    { type: options.format === "currency" ? "currency" : "number", options },
    value,
  );
}

/** How many formulas can build on each other. */
const maxDepth = 50;

type Parsed = ReturnType<typeof parseFormula>;

/**
 * Adds linked rows' names and formula results to rows. `linked` holds the rows
 * they link to, by id; a link that hasn't loaded yet shows as empty.
 */
export function deriveRows(
  rows: Row[],
  allColumns: Column[],
  linked: ReadonlyMap<string, Row>,
): Row[] {
  const byId = new Map(allColumns.map((column) => [column.id, column]));
  const byTable = Map.groupBy(
    allColumns.toSorted(byPosition),
    (column) => column.tableId,
  );
  const parsed = new Map<string, Parsed | null>();
  // Formulas can use each other many times over, so each is worked out once.
  const results = new Map<string, FormulaValue>();

  function read(row: Row, ref: string, trail: readonly string[]): FormulaValue {
    const [id, inner] = ref.split(".");
    const column = byId.get(id!);
    if (!column || column.tableId !== row.tableId) {
      throw new FormulaError("A column it uses was deleted.");
    }
    if (inner) {
      const target = linked.get(String(row.values[column.id]));
      return target ? read(target, inner, [...trail, column.id]) : null;
    }
    if (column.type === "formula") return calculate(row, column, trail);
    const value = row.values[column.id] ?? null;
    if (column.type === "checkbox") return value === true;
    if (column.type === "select") return formatCell(column, value) || null;
    return typeof value === "object" ? null : value;
  }

  function calculate(
    row: Row,
    column: Column,
    trail: readonly string[] = [],
  ): FormulaValue {
    const key = `${row.id}:${column.id}`;
    const known = results.get(key);
    if (known !== undefined) return known;
    if (trail.includes(key) || trail.length > maxDepth) {
      throw new FormulaError("This formula depends on itself.");
    }
    if (!parsed.has(column.id)) {
      try {
        parsed.set(column.id, parseFormula(column.options.formula ?? ""));
      } catch {
        parsed.set(column.id, null);
      }
    }
    const formula = parsed.get(column.id);
    if (!formula) throw new FormulaError("This formula can't be read.");
    const value = evaluate(formula, (ref) => read(row, ref, [...trail, key]));
    if (typeof value === "string" && value.length > limits.note) {
      throw new FormulaError("Its result is too long.");
    }
    results.set(key, value);
    return value;
  }

  function derive(row: Row, column: Column): Derived {
    if (column.type === "link") {
      const id = row.values[column.id] ?? null;
      const target = linked.get(String(id));
      return { value: id, text: target ? rowName(target, byTable) : "" };
    }
    try {
      const value = calculate(row, column);
      return { value, text: formatResult(column, value) };
    } catch (error) {
      if (!(error instanceof FormulaError)) throw error;
      return { value: null, text: formulaProblem };
    }
  }

  return rows.map((row) => {
    const columns = (byTable.get(row.tableId) ?? []).filter(
      ({ type }) => type === "link" || type === "formula",
    );
    if (columns.length === 0) return row;
    return {
      ...row,
      derived: Object.fromEntries(
        columns.map((column) => [column.id, derive(row, column)]),
      ),
    };
  });
}

/** A row's first column names it. */
export function rowName(
  row: Row,
  columnsByTable: ReadonlyMap<string, Column[]>,
) {
  const first = columnsByTable.get(row.tableId)?.[0];
  return (
    (first && (row.derived?.[first.id]?.text ?? formatName(first, row))) ||
    "Untitled row"
  );
}
const formatName = (column: Column, row: Row) => {
  const value: CellValue = row.values[column.id] ?? null;
  return column.type === "checkbox" && value === null
    ? ""
    : formatCell(column, value);
};

/** The ids of rows that these rows link to, grouped by the linked table. */
export function linkedIds(rows: Row[], columns: Column[]) {
  const wanted = new Map<string, Set<string>>();
  for (const column of columns) {
    const target = column.options.tableId;
    if (column.type !== "link" || !target) continue;
    for (const row of rows) {
      const id = row.values[column.id];
      if (typeof id !== "string") continue;
      if (!wanted.has(target)) wanted.set(target, new Set());
      wanted.get(target)!.add(id);
    }
  }
  return wanted;
}
