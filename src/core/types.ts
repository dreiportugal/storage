/**
 * The app's data model. Nothing here knows about Next.js, Supabase or the
 * browser, so the desktop app can use it unchanged.
 *
 * A person's columns are stored as definitions and a row's values are keyed by
 * column id. Renaming a column therefore never touches the rows.
 */
export const tableIconNames = [
  "box",
  "tag",
  "cart",
  "bag",
  "shop",
  "delivery",
  "bill",
  "wallet",
  "users",
  "user",
  "phone",
  "calendar",
  "document",
  "folder",
  "notebook",
  "book",
  "home",
  "key",
  "wrench",
  "laptop",
  "shirt",
  "sofa",
  "food",
  "cup",
  "pill",
  "leaf",
  "car",
  "gift",
  "star",
  "camera",
] as const;
export type TableIcon = (typeof tableIconNames)[number];

export const binColors = [
  "green",
  "blue",
  "violet",
  "pink",
  "red",
  "orange",
  "yellow",
  "slate",
] as const;
export type BinColor = (typeof binColors)[number];

export const columnTypes = [
  "text",
  "note",
  "number",
  "currency",
  "date",
  "select",
  "checkbox",
  "url",
  "file",
  "link",
  "formula",
  "button",
] as const;
export type ColumnType = (typeof columnTypes)[number];

/** Worked out or acted on, so a row never stores a value for them. */
export const isVirtual = (type: ColumnType) =>
  type === "formula" || type === "button";

export type Choice = { id: string; label: string; color: BinColor };

/** Settings that only apply to some column types. */
export type ColumnOptions = {
  /** ISO 4217 code, for currency columns. */
  currency?: string;
  /** For select columns. */
  choices?: Choice[];
  /** For link columns: the table whose rows can be picked. */
  tableId?: string;
  /** For formula columns, with columns written as {id} or {link id.id}. */
  formula?: string;
  /** How a formula's number is shown. Uses `currency` for "currency". */
  format?: "number" | "currency" | "percent";
  /** For button columns. */
  action?: ButtonAction;
};

/** Where a button takes a value from. */
export type ActionSource =
  /** The number the person enters when they press the button. */
  | { from: "asked" }
  | { from: "fixed"; value: string | number | boolean | null }
  /** Another column of the row the button is in. */
  | { from: "column"; columnId: string }
  /** The row the button is in, for a link column. */
  | { from: "row" }
  | { from: "today" };

export type ButtonAction = {
  /** The question asked first, such as "How many?". */
  ask: string | null;
  changes: {
    columnId: string;
    op: "set" | "add" | "subtract";
    source: ActionSource;
    /** Refuse to run when the result would be negative. */
    stopBelowZero?: boolean;
  }[];
  newRow: {
    tableId: string;
    values: { columnId: string; source: ActionSource }[];
  } | null;
};

export type Workspace = { id: string; name: string };

export type Table = {
  id: string;
  workspaceId: string;
  name: string;
  icon: TableIcon;
  color: BinColor;
  position: number;
};

export type Column = {
  id: string;
  tableId: string;
  name: string;
  type: ColumnType;
  options: ColumnOptions;
  position: number;
};

/** Describes an uploaded file. Its contents are kept in file storage. */
export type FileRef = { id: string; name: string; size: number; type: string };

/** A missing key and `null` both mean "empty". */
export type CellValue = string | number | boolean | FileRef[] | null;
export type RowValues = Record<string, CellValue>;

export type Row = {
  id: string;
  tableId: string;
  /** Creation order; also the paging cursor. */
  seq: number;
  /** A link column holds the linked row's id. */
  values: RowValues;
  /** Linked names and formula results, by column id. Never saved. */
  derived?: Record<string, Derived>;
};

export type Derived = { value: CellValue; text: string };

export const viewTypes = ["grid", "cards", "board", "calendar"] as const;
export type ViewType = (typeof viewTypes)[number];

export const filterOps = [
  "contains",
  "eq",
  "neq",
  "lt",
  "lte",
  "gt",
  "gte",
  "empty",
  "filled",
  "within",
] as const;
export type FilterOp = (typeof filterOps)[number];
export type Filter = {
  columnId: string;
  op: FilterOp;
  value: string | number | boolean | null;
  /** Compare with this column of the same row instead of with `value`. */
  otherId?: string;
};

export type ViewConfig = {
  filters: Filter[];
  sort: { columnId: string; desc: boolean } | null;
  /** Ids of columns this view leaves out. */
  hidden: string[];
  /** The choice column a board is grouped by. */
  groupBy?: string;
  /** The date column a calendar places rows by. */
  dateBy?: string;
};

/** A saved way of looking at a table. */
export type View = {
  id: string;
  tableId: string;
  name: string;
  type: ViewType;
  config: ViewConfig;
  position: number;
};

/** Tells the person when rows start to match its conditions. */
export type Rule = {
  id: string;
  tableId: string;
  name: string;
  filters: Filter[];
  enabled: boolean;
};

export const repeats = ["none", "daily", "weekly", "monthly"] as const;
export type Repeat = (typeof repeats)[number];

/** Times are ISO strings. */
export type Reminder = {
  id: string;
  title: string;
  /** The row it is about, if any. */
  tableId: string | null;
  rowId: string | null;
  startAt: string;
  /** Null once a reminder that doesn't repeat has gone off. */
  dueAt: string | null;
  repeat: Repeat;
};

/** An entry in the inbox. */
export type Notice = {
  id: string;
  title: string;
  ruleId: string | null;
  reminderId: string | null;
  tableId: string | null;
  /** Rows it is about, oldest first. */
  rowIds: string[];
  createdAt: string;
  readAt: string | null;
};

export const limits = {
  fileBytes: 25 * 1024 * 1024,
  filesPerCell: 20,
  importBytes: 10 * 1024 * 1024,
  importRows: 10_000,
  importColumns: 200,
  name: 80,
  text: 1_000,
  note: 20_000,
  choices: 100,
  formula: 2_000,
  noticeRows: 1_000,
} as const;
