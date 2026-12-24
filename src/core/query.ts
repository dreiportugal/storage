import { addDays, localToday } from "./dates";
import type {
  CellValue,
  Column,
  ColumnType,
  Filter,
  FilterOp,
  Row,
  RowValues,
  ViewConfig,
} from "./types";

/**
 * A request for rows, resolved from a view into plain comparisons. It is sent
 * to the database as is, so `matchesQuery` and `compareRows` below must behave
 * the same as `row_matches` and `query_rows` in supabase/migrations.
 * query-cases.ts is run against both.
 */
export type RowQuery = {
  filters: {
    column: string;
    kind: "text" | "number" | "checkbox";
    op: Exclude<FilterOp, "within">;
    value: string | number | boolean | null;
    /** Take the value from this column of the same row. */
    other?: string;
  }[];
  search: SearchQuery | null;
  sort: {
    column: string;
    kind: "text" | "number" | "checkbox" | "rank";
    desc: boolean;
    /** Choice ids in the order the person arranged them. */
    rank: string[];
  } | null;
};

export type SearchQuery = {
  text: string;
  /** Columns whose own text is searched. */
  columns: string[];
  /** Choices whose label matches; rows only store the choice's id. */
  choices: string[];
};

export const emptyQuery: RowQuery = { filters: [], search: null, sort: null };

export const emptyConfig: ViewConfig = { filters: [], sort: null, hidden: [] };

/** The comparisons that make sense for each column type, in menu order. */
export const opsByType: Record<ColumnType, FilterOp[]> = {
  text: ["contains", "eq", "neq", "empty", "filled"],
  note: ["contains", "empty", "filled"],
  url: ["contains", "empty", "filled"],
  number: ["eq", "neq", "lt", "lte", "gt", "gte", "empty", "filled"],
  currency: ["eq", "neq", "lt", "lte", "gt", "gte", "empty", "filled"],
  date: ["eq", "lt", "gt", "lte", "gte", "within", "empty", "filled"],
  select: ["eq", "neq", "empty", "filled"],
  checkbox: ["eq"],
  file: ["filled", "empty"],
  link: ["eq", "neq", "empty", "filled"],
  formula: [],
  button: [],
};

/** Columns a filter can use. */
export const canFilter = (column: Column) => opsByType[column.type].length > 0;
export const canSort = ({ type }: Column) =>
  !["file", "link", "formula", "button"].includes(type);

const ordered: FilterOp[] = ["eq", "neq", "lt", "lte", "gt", "gte"];

/** Columns that a filter on `column` can compare with instead of a value. */
export const comparable = (
  column: Column,
  op: FilterOp,
  columns: Column[],
): Column[] =>
  ordered.includes(op) && ["number", "currency", "date"].includes(column.type)
    ? columns.filter(
        (other) =>
          other.id !== column.id &&
          (column.type === "date"
            ? other.type === "date"
            : other.type === "number" || other.type === "currency"),
      )
    : [];

export const needsValue = (op: FilterOp) => op !== "empty" && op !== "filled";

const kindOf = (type: ColumnType) =>
  type === "number" || type === "currency"
    ? "number"
    : type === "checkbox"
      ? "checkbox"
      : "text";

export function buildSearch(
  text: string,
  columns: Column[],
): SearchQuery | null {
  const needle = text.trim();
  if (!needle) return null;
  return {
    text: needle,
    columns: columns
      .filter(
        ({ type }) =>
          !["select", "checkbox", "link", "formula", "button"].includes(type),
      )
      .map((column) => column.id),
    choices: columns.flatMap((column) =>
      column.type === "select"
        ? (column.options.choices ?? [])
            .filter((choice) => includes(choice.label, needle))
            .map((choice) => choice.id)
        : [],
    ),
  };
}

/** Unfinished filters, and ones whose column is gone, are left out. */
export function activeFilters(config: ViewConfig, columns: Column[]): Filter[] {
  return config.filters.filter((filter) => isActive(filter, columns));
}

export function isActive(filter: Filter, columns: Column[]): boolean {
  const column = columns.find((item) => item.id === filter.columnId);
  if (!column || !opsByType[column.type].includes(filter.op)) return false;
  if (!needsValue(filter.op)) return true;
  return filter.otherId
    ? comparable(column, filter.op, columns).some(
        (other) => other.id === filter.otherId,
      )
    : filter.value !== null && filter.value !== "";
}

/** Values that make a new row match the view's "is" filters. */
export const defaultValues = (
  config: ViewConfig,
  columns: Column[],
): RowValues =>
  Object.fromEntries(
    activeFilters(config, columns)
      .filter((filter) => filter.op === "eq" && !filter.otherId)
      .map((filter) => [filter.columnId, filter.value]),
  );

export function buildQuery(
  config: ViewConfig,
  columns: Column[],
  search = "",
  today = localToday(),
): RowQuery {
  const byId = new Map(columns.map((column) => [column.id, column]));
  const sorted = config.sort && byId.get(config.sort.columnId);
  return {
    filters: activeFilters(config, columns).map((filter) => ({
      column: filter.columnId,
      kind: kindOf(byId.get(filter.columnId)!.type),
      ...(filter.op === "within"
        ? {
            op: "lte" as const,
            value: addDays(today, Math.trunc(Number(filter.value)) || 0),
          }
        : { op: filter.op, value: filter.value }),
      ...(filter.otherId && { other: filter.otherId }),
    })),
    search: buildSearch(search, columns),
    sort:
      config.sort && sorted && canSort(sorted)
        ? {
            column: sorted.id,
            kind: sorted.type === "select" ? "rank" : kindOf(sorted.type),
            desc: config.sort.desc,
            rank:
              sorted.type === "select"
                ? (sorted.options.choices ?? []).map((choice) => choice.id)
                : [],
          }
        : null,
  };
}

const includes = (text: string, needle: string) =>
  text.toLowerCase().includes(needle.toLowerCase());

const isEmpty = (value: CellValue | undefined) =>
  value === undefined ||
  value === null ||
  (Array.isArray(value) && value.length === 0);

function matchesFilter(
  value: CellValue | undefined,
  { kind, op, value: wanted }: RowQuery["filters"][number],
): boolean {
  if (op === "empty") return isEmpty(value);
  if (op === "filled") return !isEmpty(value);
  if (kind === "checkbox") {
    const same = (value === true) === (wanted === true);
    return op === "neq" ? !same : same;
  }
  // An empty cell is different from any value, and otherwise never matches.
  if (isEmpty(value)) return op === "neq";
  if (op === "contains") return includes(String(value), String(wanted));

  let order: number;
  if (kind === "number") {
    if (typeof value !== "number") return op === "neq";
    order = value - Number(wanted);
  } else {
    const [a, b] = [String(value).toLowerCase(), String(wanted).toLowerCase()];
    order = a < b ? -1 : a > b ? 1 : 0;
  }
  switch (op) {
    case "eq":
      return order === 0;
    case "neq":
      return order !== 0;
    case "lt":
      return order < 0;
    case "lte":
      return order <= 0;
    case "gt":
      return order > 0;
    case "gte":
      return order >= 0;
  }
}

function matchesSearch(row: Row, search: SearchQuery) {
  return Object.entries(row.values).some(([columnId, value]) => {
    if (typeof value === "string" && search.choices.includes(value)) {
      return true;
    }
    if (!search.columns.includes(columnId)) return false;
    return Array.isArray(value)
      ? value.some((file) => includes(file.name, search.text))
      : includes(String(value), search.text);
  });
}

export const matchesQuery = (row: Row, query: RowQuery) =>
  query.filters.every((filter) => {
    const value = row.values[filter.column];
    if (!filter.other) return matchesFilter(value, filter);
    // With nothing to compare to, there is no match.
    const other = row.values[filter.other];
    return (
      !isEmpty(other) &&
      matchesFilter(value, { ...filter, value: other as string | number })
    );
  }) &&
  (query.search === null || matchesSearch(row, query.search));

function sortKey(row: Row, sort: NonNullable<RowQuery["sort"]>) {
  const value = row.values[sort.column];
  switch (sort.kind) {
    case "checkbox":
      return value === true ? 1 : 0;
    case "number":
      return typeof value === "number" ? value : null;
    case "rank": {
      const index = sort.rank.indexOf(String(value));
      return index < 0 ? null : index;
    }
    case "text":
      return isEmpty(value) ? null : String(value).toLowerCase();
  }
}

/** Empty cells go last in both directions; ties keep the order rows were added. */
export function compareRows(sort: RowQuery["sort"]) {
  return (a: Row, b: Row): number => {
    if (sort) {
      const x = sortKey(a, sort);
      const y = sortKey(b, sort);
      if (x === null || y === null) {
        if (x !== y) return x === null ? 1 : -1;
      } else {
        const order =
          typeof x === "string" ? x.localeCompare(String(y)) : x - Number(y);
        if (order !== 0) return sort.desc ? -order : order;
      }
    }
    return a.seq - b.seq;
  };
}
