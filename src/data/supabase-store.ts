import type { SupabaseClient } from "@supabase/supabase-js";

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
} from "@/core/types";

import {
  BelowZeroError,
  StoreError,
  type DataStore,
  type NewRow,
} from "./store";

// Access is enforced by the database's row-level security, not by this file.

const tableFields = "id, workspace_id, name, icon, color, position";
const columnFields = "id, table_id, name, type, options, position";
const rowFields = "id, table_id, seq, values";
const viewFields = "id, table_id, name, type, config, position";
const ruleFields = "id, table_id, name, filters, enabled";
const reminderFields = "id, title, table_id, row_id, start_at, due_at, repeat";
const noticeFields =
  "id, title, rule_id, reminder_id, table_id, row_ids, created_at, read_at";
const noticeCount = 100;
const pageSize = 1000;
const bucket = "files";

type TableRecord = Omit<Table, "workspaceId"> & { workspace_id: string };
type ColumnRecord = Omit<Column, "tableId"> & { table_id: string };
type RowRecord = Omit<Row, "tableId"> & { table_id: string };
type ViewRecord = Omit<View, "tableId"> & { table_id: string };
type RuleRecord = Omit<Rule, "tableId"> & { table_id: string };
type ReminderRecord = {
  id: string;
  title: string;
  table_id: string | null;
  row_id: string | null;
  start_at: string;
  due_at: string | null;
  repeat: Reminder["repeat"];
};
type NoticeRecord = {
  id: string;
  title: string;
  rule_id: string | null;
  reminder_id: string | null;
  table_id: string | null;
  row_ids: string[];
  created_at: string;
  read_at: string | null;
};
type Failure = { code?: string; message: string };

const toRow = ({ table_id, ...row }: RowRecord): Row => ({
  ...row,
  tableId: table_id,
});

const fromRow = ({ tableId, ...row }: NewRow, workspaceId: string) => ({
  ...row,
  table_id: tableId,
  workspace_id: workspaceId,
});

const toNotice = (notice: NoticeRecord): Notice => ({
  id: notice.id,
  title: notice.title,
  ruleId: notice.rule_id,
  reminderId: notice.reminder_id,
  tableId: notice.table_id,
  rowIds: notice.row_ids,
  createdAt: notice.created_at,
  readAt: notice.read_at,
});

/** Leaves out what isn't in the patch, so it isn't changed. */
const fromReminder = (patch: Partial<Reminder>) =>
  Object.fromEntries(
    Object.entries({
      title: patch.title,
      table_id: patch.tableId,
      row_id: patch.rowId,
      start_at: patch.startAt,
      due_at: patch.dueAt,
      repeat: patch.repeat,
    }).filter(([, value]) => value !== undefined),
  );

const filePath = (file: FileRef, workspaceId: string) =>
  `${workspaceId}/${file.id}`;

function toError(error: Failure) {
  if (error.code === "28000" || error.code === "PGRST301") {
    return new StoreError("Your session has ended. Log in again.");
  }
  if (error.code === "ST001") return new BelowZeroError();
  if (error.code === "42501") {
    return new StoreError("You don't have permission to change this.");
  }
  if (/fetch|network/i.test(error.message)) {
    return new StoreError(
      "Can't reach the server. Check your connection and try again.",
    );
  }
  return new StoreError("The change couldn't be saved. Try again in a moment.");
}

function unwrap<T>(result: { data: T; error: Failure | null }) {
  if (result.error) throw toError(result.error);
  return result.data as NonNullable<T>;
}

/** Reads every page: the API returns at most 1,000 records at a time. */
async function readAll<T>(
  page: (
    from: number,
    to: number,
  ) => PromiseLike<{ data: T[] | null; error: Failure | null }>,
) {
  const all: T[] = [];
  for (;;) {
    const items = unwrap(await page(all.length, all.length + pageSize - 1));
    all.push(...items);
    if (items.length < pageSize) return all;
  }
}

export function createSupabaseStore(supabase: SupabaseClient): DataStore {
  /** An update that matches nothing is not an error to the API; it is to us. */
  async function update(
    table: string,
    id: string,
    patch: Record<string, unknown>,
  ) {
    const changed = unwrap(
      await supabase.from(table).update(patch).eq("id", id).select("id"),
    );
    if (changed.length === 0) {
      throw new StoreError("This item no longer exists, or you can't edit it.");
    }
  }
  const setDeleted = (table: string) => (id: string, deleted: boolean) =>
    update(table, id, {
      deleted_at: deleted ? new Date().toISOString() : null,
    });

  return {
    kind: "account",
    async load() {
      const [workspace] = unwrap(await supabase.rpc("ensure_workspace")) as {
        id: string;
        name: string;
      }[];
      if (!workspace) {
        throw new StoreError("Your workspace couldn't be opened.");
      }
      const [tables, columns, views, counts] = await Promise.all([
        readAll<TableRecord>((from, to) =>
          supabase
            .from("data_tables")
            .select(tableFields)
            .eq("workspace_id", workspace.id)
            .is("deleted_at", null)
            .order("position")
            .order("id")
            .range(from, to),
        ),
        readAll<ColumnRecord>((from, to) =>
          supabase
            .from("data_columns")
            .select(columnFields)
            .eq("workspace_id", workspace.id)
            .is("deleted_at", null)
            .order("position")
            .order("id")
            .range(from, to),
        ),
        readAll<ViewRecord>((from, to) =>
          supabase
            .from("data_views")
            .select(viewFields)
            .eq("workspace_id", workspace.id)
            .is("deleted_at", null)
            .order("position")
            .order("id")
            .range(from, to),
        ),
        supabase.rpc("count_rows", { p_workspace_id: workspace.id }),
      ]);
      return {
        workspace,
        tables: tables.map(({ workspace_id, ...table }) => ({
          ...table,
          workspaceId: workspace_id,
        })),
        columns: columns.map(({ table_id, ...column }) => ({
          ...column,
          tableId: table_id,
        })),
        views: views.map(({ table_id, ...view }) => ({
          ...view,
          tableId: table_id,
        })),
        rowCounts: Object.fromEntries(
          (unwrap(counts) as { table_id: string; row_count: number }[]).map(
            (count) => [count.table_id, count.row_count],
          ),
        ),
      };
    },
    renameWorkspace: (id, name) => update("workspaces", id, { name }),

    async addTable({ workspaceId, ...table }) {
      unwrap(
        await supabase
          .from("data_tables")
          .insert({ ...table, workspace_id: workspaceId })
          .select("id"),
      );
    },
    updateTable: (id, patch) => update("data_tables", id, patch),
    setTableDeleted: setDeleted("data_tables"),

    async addColumn({ tableId, ...column }, workspaceId) {
      unwrap(
        await supabase
          .from("data_columns")
          .insert({ ...column, table_id: tableId, workspace_id: workspaceId })
          .select("id"),
      );
    },
    updateColumn: (id, patch) => update("data_columns", id, patch),
    setColumnDeleted: setDeleted("data_columns"),

    async addView({ tableId, ...view }, workspaceId) {
      unwrap(
        await supabase
          .from("data_views")
          .insert({ ...view, table_id: tableId, workspace_id: workspaceId })
          .select("id"),
      );
    },
    updateView: (id, patch) => update("data_views", id, patch),
    setViewDeleted: setDeleted("data_views"),

    async queryRows(tableId, query, offset, limit) {
      const found = unwrap(
        await supabase.rpc("query_rows", {
          p_table_id: tableId,
          p_query: query,
          p_offset: offset,
          p_limit: limit,
        }),
      ) as (RowRecord & { total: number })[];
      return {
        rows: found.map(({ id, table_id, seq, values }) =>
          toRow({ id, table_id, seq, values }),
        ),
        // Past the last match there is no row to carry the total.
        total: found[0]?.total ?? offset,
      };
    },
    async getRow(tableId, id) {
      const [row] = unwrap(
        await supabase
          .from("data_rows")
          .select(rowFields)
          .eq("id", id)
          .eq("table_id", tableId)
          .is("deleted_at", null),
      ) as RowRecord[];
      return row ? toRow(row) : null;
    },
    async getRows(tableId, ids) {
      const pages = Array.from(
        { length: Math.ceil(ids.length / pageSize) },
        (_, page) => ids.slice(page * pageSize, (page + 1) * pageSize),
      );
      const found = await Promise.all(
        pages.map((page) =>
          supabase.rpc("get_rows", { p_table_id: tableId, p_ids: page }),
        ),
      );
      return found.flatMap((page) => (unwrap(page) as RowRecord[]).map(toRow));
    },
    async searchRows(workspaceId, search, limit) {
      const found = unwrap(
        await supabase.rpc("search_rows", {
          p_workspace_id: workspaceId,
          p_search: search,
          p_limit: limit,
        }),
      ) as RowRecord[];
      return found.map(toRow);
    },
    async addRow(row, workspaceId) {
      return toRow(
        unwrap(
          await supabase
            .from("data_rows")
            .insert(fromRow(row, workspaceId))
            .select(rowFields)
            .single(),
        ) as RowRecord,
      );
    },
    async addRows(rows, workspaceId) {
      const { error } = await supabase
        .from("data_rows")
        .insert(rows.map((row) => fromRow(row, workspaceId)));
      if (error) throw toError(error);
    },
    async updateRow(id, patch) {
      const { data, error } = await supabase.rpc("update_row_values", {
        p_row_id: id,
        p_patch: patch,
      });
      if (error) throw toError(error);
      if (data === null) {
        throw new StoreError(
          "This row no longer exists, or you can't edit it.",
        );
      }
    },
    setRowDeleted: setDeleted("data_rows"),
    async runAction(rowId, changes, newRow) {
      const { data, error } = await supabase.rpc("run_action", {
        p_row_id: rowId,
        p_changes: changes,
        p_new_row: newRow,
      });
      if (error) throw toError(error);
      if (data === null) {
        throw new StoreError(
          "This row no longer exists, or you can't edit it.",
        );
      }
      return data as RowValues;
    },

    async loadAlerts(workspaceId) {
      const [rules, reminders, notices] = await Promise.all([
        readAll<RuleRecord>((from, to) =>
          supabase
            .from("data_rules")
            .select(ruleFields)
            .eq("workspace_id", workspaceId)
            .is("deleted_at", null)
            .order("created_at")
            .order("id")
            .range(from, to),
        ),
        readAll<ReminderRecord>((from, to) =>
          supabase
            .from("data_reminders")
            .select(reminderFields)
            .eq("workspace_id", workspaceId)
            .is("deleted_at", null)
            .order("created_at")
            .order("id")
            .range(from, to),
        ),
        supabase
          .from("data_notices")
          .select(noticeFields)
          .eq("workspace_id", workspaceId)
          .order("created_at", { ascending: false })
          .limit(noticeCount),
      ]);
      return {
        rules: rules.map(({ table_id, ...rule }) => ({
          ...rule,
          tableId: table_id,
        })),
        reminders: reminders.map((reminder) => ({
          id: reminder.id,
          title: reminder.title,
          tableId: reminder.table_id,
          rowId: reminder.row_id,
          startAt: reminder.start_at,
          dueAt: reminder.due_at,
          repeat: reminder.repeat,
        })),
        notices: (unwrap(notices) as NoticeRecord[]).map(toNotice),
      };
    },
    async addRule({ tableId, ...rule }, workspaceId) {
      unwrap(
        await supabase
          .from("data_rules")
          .insert({ ...rule, table_id: tableId, workspace_id: workspaceId })
          .select("id"),
      );
    },
    updateRule: (id, patch) => update("data_rules", id, patch),
    setRuleDeleted: setDeleted("data_rules"),
    async checkRule(id, query) {
      const [notice] = unwrap(
        await supabase.rpc("check_rule", { p_rule_id: id, p_query: query }),
      ) as NoticeRecord[];
      return notice ? toNotice(notice) : null;
    },
    async addReminder(reminder, workspaceId) {
      unwrap(
        await supabase
          .from("data_reminders")
          .insert({
            ...fromReminder(reminder),
            id: reminder.id,
            workspace_id: workspaceId,
          })
          .select("id"),
      );
    },
    updateReminder: (id, patch) =>
      update("data_reminders", id, fromReminder(patch)),
    setReminderDeleted: setDeleted("data_reminders"),
    async fireReminder(id, due, next) {
      const [notice] = unwrap(
        await supabase.rpc("fire_reminder", {
          p_reminder_id: id,
          p_due: due,
          p_next: next,
        }),
      ) as NoticeRecord[];
      return notice ? toNotice(notice) : null;
    },
    async markRead(noticeIds) {
      const { error } = await supabase
        .from("data_notices")
        .update({ read_at: new Date().toISOString() })
        .in("id", noticeIds)
        .is("read_at", null);
      if (error) throw toError(error);
    },

    async saveFile(file, contents, workspaceId) {
      const { error } = await supabase.storage
        .from(bucket)
        .upload(filePath(file, workspaceId), contents, {
          contentType: file.type || "application/octet-stream",
        });
      if (error) {
        throw new StoreError(
          "The file couldn't be uploaded. Check your connection and try again.",
        );
      }
    },
    async readFile(file, workspaceId) {
      const { data, error } = await supabase.storage
        .from(bucket)
        .download(filePath(file, workspaceId));
      if (error) throw new StoreError("This file couldn't be opened.");
      return data;
    },
  };
}
