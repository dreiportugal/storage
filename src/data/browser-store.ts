import { applyChanges } from "@/core/actions";
import { compareRows, emptyQuery, matchesQuery } from "@/core/query";
import {
  limits,
  type Column,
  type Notice,
  type Reminder,
  type Row,
  type Rule,
  type Table,
  type View,
  type Workspace,
} from "@/core/types";
import { mergeValues } from "@/core/values";

import { readBrowserFile, saveBrowserFile } from "./browser-files";
import { BelowZeroError, StoreError, type DataStore } from "./store";

type Stored<T> = T & { deleted?: boolean };
type Snapshot = {
  version: 1;
  workspace: Workspace;
  tables: Stored<Table>[];
  columns: Stored<Column>[];
  views: Stored<View>[];
  rows: Stored<Row>[];
  lastSeq: number;
  /** `matching` holds the rows that matched at the last check. */
  rules: Stored<Rule & { matching?: string[] }>[];
  reminders: Stored<Reminder>[];
  /** Oldest first. */
  notices: Notice[];
};

const keptNotices = 100;

export const browserStoreKey = "storage:workspace";

const live = <T extends { deleted?: boolean }>(items: T[]) =>
  items.filter((item) => !item.deleted);

/**
 * Keeps a workspace in this browser. Used when no Supabase project is set up.
 * Reads before every change, so two open tabs don't undo each other's work.
 */
export function createBrowserStore(storage: Storage): DataStore {
  function read(): Snapshot {
    const text = storage.getItem(browserStoreKey);
    if (text === null) {
      return {
        version: 1,
        workspace: { id: crypto.randomUUID(), name: "My workspace" },
        tables: [],
        columns: [],
        views: [],
        rows: [],
        lastSeq: 0,
        rules: [],
        reminders: [],
        notices: [],
      };
    }
    try {
      const data = JSON.parse(text) as Snapshot;
      // Workspaces saved by earlier versions lack the newer lists.
      if (data.version === 1) {
        return {
          ...data,
          views: data.views ?? [],
          rules: data.rules ?? [],
          reminders: data.reminders ?? [],
          notices: data.notices ?? [],
        };
      }
    } catch {
      // Falls through: never overwrite data that can't be read.
    }
    throw new StoreError("The data saved in this browser can't be read.");
  }

  function write(data: Snapshot) {
    try {
      storage.setItem(browserStoreKey, JSON.stringify(data));
    } catch {
      throw new StoreError(
        "This browser's storage is full, so the change wasn't saved.",
      );
    }
  }

  type Kind = "tables" | "columns" | "views" | "rows" | "rules" | "reminders";
  function change<K extends Kind>(
    kind: K,
    id: string,
    update: (item: Snapshot[K][number]) => void,
  ) {
    const data = read();
    const item = data[kind].find((candidate) => candidate.id === id);
    if (!item) throw new StoreError("This item no longer exists.");
    update(item);
    write(data);
  }

  function addNotice(data: Snapshot, notice: Omit<Notice, "id" | "readAt">) {
    const added = { ...notice, id: crypto.randomUUID(), readAt: null };
    data.notices = [...data.notices, added].slice(-keptNotices);
    return added;
  }

  return {
    kind: "browser",
    async load() {
      const data = read();
      write(data);
      const rowCounts: Record<string, number> = {};
      for (const row of live(data.rows)) {
        rowCounts[row.tableId] = (rowCounts[row.tableId] ?? 0) + 1;
      }
      return {
        workspace: data.workspace,
        tables: live(data.tables),
        columns: live(data.columns),
        views: live(data.views),
        rowCounts,
      };
    },
    async renameWorkspace(_id, name) {
      const data = read();
      data.workspace.name = name;
      write(data);
    },
    async addTable(table) {
      const data = read();
      data.tables.push(table);
      write(data);
    },
    async updateTable(id, patch) {
      change("tables", id, (table) => Object.assign(table, patch));
    },
    async setTableDeleted(id, deleted) {
      change("tables", id, (table) => (table.deleted = deleted));
    },
    async addColumn(column) {
      const data = read();
      data.columns.push(column);
      write(data);
    },
    async updateColumn(id, patch) {
      change("columns", id, (column) => Object.assign(column, patch));
    },
    async setColumnDeleted(id, deleted) {
      change("columns", id, (column) => (column.deleted = deleted));
    },
    async addView(view) {
      const data = read();
      data.views.push(view);
      write(data);
    },
    async updateView(id, patch) {
      change("views", id, (view) => Object.assign(view, patch));
    },
    async setViewDeleted(id, deleted) {
      change("views", id, (view) => (view.deleted = deleted));
    },
    async queryRows(tableId, query, offset, limit) {
      const matches = live(read().rows)
        .filter((row) => row.tableId === tableId && matchesQuery(row, query))
        .sort(compareRows(query.sort));
      return {
        rows: matches.slice(offset, offset + limit),
        total: matches.length,
      };
    },
    async getRow(tableId, id) {
      return (
        live(read().rows).find(
          (row) => row.id === id && row.tableId === tableId,
        ) ?? null
      );
    },
    async getRows(tableId, ids) {
      const wanted = new Set(ids);
      return live(read().rows).filter(
        (row) => row.tableId === tableId && wanted.has(row.id),
      );
    },
    async searchRows(_workspaceId, search, limit) {
      const data = read();
      const tables = new Set(live(data.tables).map((table) => table.id));
      return live(data.rows)
        .filter(
          (row) =>
            tables.has(row.tableId) &&
            matchesQuery(row, { ...emptyQuery, search }),
        )
        .reverse()
        .slice(0, limit);
    },
    async addRow(row) {
      const data = read();
      const saved = { ...row, seq: ++data.lastSeq };
      data.rows.push(saved);
      write(data);
      return saved;
    },
    async addRows(rows) {
      const data = read();
      for (const row of rows) data.rows.push({ ...row, seq: ++data.lastSeq });
      write(data);
    },
    async updateRow(id, patch) {
      change("rows", id, (row) => {
        row.values = mergeValues(row.values, patch);
      });
    },
    async setRowDeleted(id, deleted) {
      change("rows", id, (row) => (row.deleted = deleted));
    },
    async runAction(rowId, changes, newRow) {
      const data = read();
      const row = live(data.rows).find((item) => item.id === rowId);
      if (!row) throw new StoreError("This row no longer exists.");
      const values = applyChanges(row.values, changes);
      if (values === "below zero") throw new BelowZeroError();
      row.values = values;
      if (newRow) data.rows.push({ ...newRow, seq: ++data.lastSeq });
      write(data);
      return values;
    },

    async loadAlerts() {
      const data = read();
      return {
        rules: live(data.rules).map(
          ({ id, tableId, name, filters, enabled }) => ({
            id,
            tableId,
            name,
            filters,
            enabled,
          }),
        ),
        reminders: live(data.reminders),
        notices: data.notices.toReversed(),
      };
    },
    async addRule(rule) {
      const data = read();
      data.rules.push(rule);
      write(data);
    },
    async updateRule(id, patch) {
      change("rules", id, (rule) => Object.assign(rule, patch));
    },
    async setRuleDeleted(id, deleted) {
      change("rules", id, (rule) => (rule.deleted = deleted));
    },
    async checkRule(id, query) {
      const data = read();
      const rule = live(data.rules).find((item) => item.id === id);
      if (!rule?.enabled || query.filters.length === 0) return null;
      const matching = live(data.rows)
        .filter(
          (row) => row.tableId === rule.tableId && matchesQuery(row, query),
        )
        .map((row) => row.id);
      const before = new Set(rule.matching);
      const added = matching.filter((rowId) => !before.has(rowId));
      if (added.length === 0 && matching.length === before.size) return null;
      rule.matching = matching;

      let notice: Notice | null = null;
      if (added.length > 0) {
        const unread = data.notices.find(
          (item) => item.ruleId === id && !item.readAt,
        );
        data.notices = data.notices.filter((item) => item !== unread);
        notice = addNotice(data, {
          title: rule.name,
          ruleId: id,
          reminderId: null,
          tableId: rule.tableId,
          rowIds: [...new Set([...(unread?.rowIds ?? []), ...added])].slice(
            0,
            limits.noticeRows,
          ),
          createdAt: new Date().toISOString(),
        });
        // Adding to an unread notice keeps it the same notice.
        if (unread) notice.id = unread.id;
      }
      write(data);
      return notice;
    },
    async addReminder(reminder) {
      const data = read();
      data.reminders.push(reminder);
      write(data);
    },
    async updateReminder(id, patch) {
      change("reminders", id, (reminder) => Object.assign(reminder, patch));
    },
    async setReminderDeleted(id, deleted) {
      change("reminders", id, (reminder) => (reminder.deleted = deleted));
    },
    async fireReminder(id, due, next) {
      const data = read();
      const reminder = live(data.reminders).find((item) => item.id === id);
      if (!reminder || reminder.dueAt !== due) return null;
      reminder.dueAt = next;
      const notice = addNotice(data, {
        title: reminder.title,
        ruleId: null,
        reminderId: id,
        tableId: reminder.tableId,
        rowIds: reminder.rowId ? [reminder.rowId] : [],
        createdAt: new Date().toISOString(),
      });
      write(data);
      return notice;
    },
    async markRead(noticeIds) {
      const data = read();
      const now = new Date().toISOString();
      for (const notice of data.notices) {
        if (noticeIds.includes(notice.id)) notice.readAt ??= now;
      }
      write(data);
    },
    saveFile: (file, contents) => saveBrowserFile(file.id, contents),
    readFile: (file) => readBrowserFile(file.id),
  };
}
