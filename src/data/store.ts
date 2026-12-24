import type { RowChange } from "@/core/actions";
import type { RowQuery, SearchQuery } from "@/core/query";
import type {
  Column,
  FileRef,
  Notice,
  Reminder,
  Row,
  RowValues,
  Rule,
  Table,
  View,
  Workspace,
} from "@/core/types";

export type TablePatch = Partial<
  Pick<Table, "name" | "icon" | "color" | "position">
>;
export type ColumnPatch = Partial<
  Pick<Column, "name" | "options" | "position">
>;

export type ViewPatch = Partial<Pick<View, "name" | "config" | "position">>;

export type RulePatch = Partial<Pick<Rule, "name" | "filters" | "enabled">>;
export type ReminderPatch = Partial<Omit<Reminder, "id">>;

export type AlertData = {
  rules: Rule[];
  reminders: Reminder[];
  /** The most recent ones, newest first. */
  notices: Notice[];
};

export type WorkspaceData = {
  workspace: Workspace;
  tables: Table[];
  columns: Column[];
  views: View[];
  rowCounts: Record<string, number>;
};

/** One page of matches, and how many there are altogether. */
export type RowPage = { rows: Row[]; total: number };
export type NewRow = Omit<Row, "seq">;

/**
 * Everything the app needs from a database. The interface only talks to this,
 * so each edition (web, desktop, demo) supplies its own implementation.
 * Methods reject with a `StoreError` whose message can be shown to a person.
 */
export interface DataStore {
  /** Where data goes: someone's account, or only this browser. */
  readonly kind: "account" | "browser";
  load(): Promise<WorkspaceData>;
  renameWorkspace(id: string, name: string): Promise<void>;

  addTable(table: Table): Promise<void>;
  updateTable(id: string, patch: TablePatch): Promise<void>;
  /** Deleting only marks the item, so it can be undone. */
  setTableDeleted(id: string, deleted: boolean): Promise<void>;

  addColumn(column: Column, workspaceId: string): Promise<void>;
  updateColumn(id: string, patch: ColumnPatch): Promise<void>;
  setColumnDeleted(id: string, deleted: boolean): Promise<void>;

  addView(view: View, workspaceId: string): Promise<void>;
  updateView(id: string, patch: ViewPatch): Promise<void>;
  setViewDeleted(id: string, deleted: boolean): Promise<void>;

  queryRows(
    tableId: string,
    query: RowQuery,
    offset: number,
    limit: number,
  ): Promise<RowPage>;
  /** Null when the row doesn't exist or was deleted. */
  getRow(tableId: string, id: string): Promise<Row | null>;
  /** The ones that still exist, in any order. */
  getRows(tableId: string, ids: string[]): Promise<Row[]>;
  /** Searches every table, most recently changed rows first. */
  searchRows(
    workspaceId: string,
    search: SearchQuery,
    limit: number,
  ): Promise<Row[]>;
  addRow(row: NewRow, workspaceId: string): Promise<Row>;
  /** Adds all of these rows or none of them, keeping their order. */
  addRows(rows: NewRow[], workspaceId: string): Promise<void>;
  /** Merges the patch into the row. `null` empties a cell. */
  updateRow(id: string, patch: RowValues): Promise<void>;
  setRowDeleted(id: string, deleted: boolean): Promise<void>;
  /**
   * Does everything a button does, or nothing. Returns the row's new values.
   * Rejects with a `BelowZeroError` when a change isn't allowed to go negative.
   */
  runAction(
    rowId: string,
    changes: RowChange[],
    newRow: NewRow | null,
    workspaceId: string,
  ): Promise<RowValues>;

  loadAlerts(workspaceId: string): Promise<AlertData>;
  addRule(rule: Rule, workspaceId: string): Promise<void>;
  updateRule(id: string, patch: RulePatch): Promise<void>;
  setRuleDeleted(id: string, deleted: boolean): Promise<void>;
  /**
   * Finds rows that started to match since the last check. They are added to
   * the rule's unread notice, or to a new one, which is returned. Null when
   * there are none.
   */
  checkRule(id: string, query: RowQuery): Promise<Notice | null>;
  addReminder(reminder: Reminder, workspaceId: string): Promise<void>;
  updateReminder(id: string, patch: ReminderPatch): Promise<void>;
  setReminderDeleted(id: string, deleted: boolean): Promise<void>;
  /**
   * Moves a reminder that is due at `due` on to `next` and returns its notice.
   * Null when another tab or device already did.
   */
  fireReminder(
    id: string,
    due: string,
    next: string | null,
  ): Promise<Notice | null>;
  markRead(noticeIds: string[]): Promise<void>;

  saveFile(file: FileRef, contents: Blob, workspaceId: string): Promise<void>;
  readFile(file: FileRef, workspaceId: string): Promise<Blob>;
}

export class StoreError extends Error {
  override name = "StoreError";
}

export class BelowZeroError extends StoreError {
  constructor() {
    super("There isn't enough left for that, so nothing was changed.");
  }
}

export const errorMessage = (error: unknown) =>
  error instanceof StoreError
    ? error.message
    : "Something went wrong. Try again in a moment.";
