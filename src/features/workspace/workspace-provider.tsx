"use client";

import {
  createContext,
  use,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { ActionError, planAction, undoChanges } from "@/core/actions";
import { localToday } from "@/core/dates";
import { nextPosition } from "@/core/position";
import type { Column, Row, RowValues, Table, View } from "@/core/types";
import { getStore } from "@/data";
import {
  errorMessage,
  type ColumnPatch,
  type DataStore,
  type TablePatch,
  type ViewPatch,
  type WorkspaceData,
} from "@/data/store";

import { ShellSkeleton } from "./shell-skeleton";

export type ImportPlan = {
  /** An existing table, or how to label a new one. */
  table: Table | Pick<Table, "name" | "icon" | "color">;
  /** Columns to create first. Their ids are the keys used in `rows`. */
  newColumns: Pick<Column, "id" | "name" | "type" | "options">[];
  /** Existing columns that gained choices. */
  changedColumns: Pick<Column, "id" | "options">[];
  rows: RowValues[];
};
export type ImportResult = {
  table: Table | null;
  rowsDone: number;
  /** Set when the import stopped early. Rows already added are kept. */
  problem: string | null;
};
const importBatch = 500;

/** Rows of a table were added, changed or removed. */
export type RowsChange = {
  tableId: string;
  /** Set when one row's values changed, so open screens can show it. */
  row?: Pick<Row, "id" | "values">;
};
type RowsListener = (change: RowsChange) => void;

type WorkspaceContext = WorkspaceData & {
  store: DataStore;
  renameWorkspace: (name: string) => Promise<boolean>;
  createTable: (
    input: Pick<Table, "name" | "icon" | "color">,
  ) => Promise<Table | null>;
  updateTable: (id: string, patch: TablePatch) => Promise<boolean>;
  deleteTable: (table: Table) => Promise<boolean>;
  createColumn: (
    tableId: string,
    input: Pick<Column, "name" | "type" | "options">,
  ) => Promise<boolean>;
  updateColumn: (id: string, patch: ColumnPatch) => Promise<boolean>;
  deleteColumn: (column: Column) => Promise<boolean>;
  createView: (
    tableId: string,
    input: Pick<View, "name" | "type" | "config">,
  ) => Promise<View | null>;
  /** Shows the change at once and saves it behind the scenes. */
  updateView: (view: View, patch: ViewPatch) => Promise<boolean>;
  deleteView: (view: View) => Promise<boolean>;
  importRows: (
    plan: ImportPlan,
    onProgress: (rowsDone: number) => void,
  ) => Promise<ImportResult>;
  /** Changes when rows were added in bulk, so open tables reload. */
  rowsVersion: number;
  adjustRowCount: (tableId: string, by: number) => void;
  /** Call after saving a change to rows. Alerts are checked in response. */
  rowsChanged: RowsListener;
  /** Listens for changes until the returned function is called. */
  onRowsChanged: (listener: RowsListener) => () => void;
  /** Runs a button column's action on a row, with an Undo message. */
  runButton: (
    row: Row,
    column: Column,
    asked: number | null,
  ) => Promise<boolean>;
};

const Context = createContext<WorkspaceContext | null>(null);

export function useWorkspace() {
  const value = use(Context);
  if (!value) throw new Error("useWorkspace needs a WorkspaceProvider");
  return value;
}

/** Saves a change and tells the person if it failed. */
export async function attempt(save: () => Promise<unknown>) {
  try {
    await save();
    return true;
  } catch (error) {
    toast.error(
      error instanceof ActionError ? error.message : errorMessage(error),
    );
    return false;
  }
}

const patchItem = <T extends { id: string }>(
  items: T[],
  id: string,
  patch: NoInfer<Partial<T>>,
): T[] => items.map((item) => (item.id === id ? { ...item, ...patch } : item));
const without = <T extends { id: string }>(items: T[], id: string) =>
  items.filter((item) => item.id !== id);

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<WorkspaceData | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [rowsVersion, setRowsVersion] = useState(0);
  const [listeners] = useState(() => new Set<RowsListener>());

  const onRowsChanged = useCallback(
    (listener: RowsListener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    [listeners],
  );

  const load = useCallback(
    () =>
      getStore()
        .load()
        .then(
          (loaded) => {
            setData(loaded);
            setProblem(null);
          },
          (error: unknown) => setProblem(errorMessage(error)),
        ),
    [],
  );
  useEffect(() => {
    void load();
  }, [load]);

  const value = useMemo<WorkspaceContext | null>(() => {
    if (!data) return null;
    const store = getStore();
    const { workspace } = data;
    const set = (update: (current: WorkspaceData) => WorkspaceData) =>
      setData((current) => current && update(current));

    const rowsChanged: RowsListener = (change) =>
      listeners.forEach((listener) => listener(change));
    const adjustRowCount = (tableId: string, by: number) =>
      set((now) => ({
        ...now,
        rowCounts: {
          ...now.rowCounts,
          [tableId]: Math.max(0, (now.rowCounts[tableId] ?? 0) + by),
        },
      }));

    return {
      ...data,
      store,
      rowsVersion,
      rowsChanged,
      adjustRowCount,
      onRowsChanged,
      async runButton(row, column, asked) {
        return attempt(async () => {
          const { action } = column.options;
          if (!action) throw new ActionError("This button does nothing yet.");
          const plan = planAction(
            action,
            row,
            data.columns,
            asked,
            localToday(),
          );
          const target = plan.newRow?.tableId;
          if (target && !data.tables.some((table) => table.id === target)) {
            throw new ActionError(
              "This button adds a row to a table that was deleted. Edit the button to fix it.",
            );
          }
          const added = plan.newRow && {
            ...plan.newRow,
            id: crypto.randomUUID(),
          };
          const show = (values: RowValues, by: number) => {
            rowsChanged({ tableId: row.tableId, row: { id: row.id, values } });
            if (!added) return;
            adjustRowCount(added.tableId, by);
            rowsChanged({ tableId: added.tableId });
            if (added.tableId === row.tableId) {
              setRowsVersion((version) => version + 1);
            }
          };
          show(
            await store.runAction(row.id, plan.changes, added, workspace.id),
            1,
          );
          toast(`${column.name}: done`, {
            duration: 10_000,
            action: {
              label: "Undo",
              onClick: () =>
                void attempt(async () => {
                  if (added) await store.setRowDeleted(added.id, true);
                  show(
                    await store.runAction(
                      row.id,
                      undoChanges(plan.changes, row.values),
                      null,
                      workspace.id,
                    ),
                    -1,
                  );
                }),
            },
          });
        });
      },
      async renameWorkspace(name) {
        const saved = await attempt(() =>
          store.renameWorkspace(workspace.id, name),
        );
        if (saved) {
          set((now) => ({ ...now, workspace: { ...now.workspace, name } }));
        }
        return saved;
      },
      async createTable(input) {
        const table: Table = {
          ...input,
          id: crypto.randomUUID(),
          workspaceId: workspace.id,
          position: nextPosition(data.tables),
        };
        if (!(await attempt(() => store.addTable(table)))) return null;
        set((now) => ({ ...now, tables: [...now.tables, table] }));
        return table;
      },
      async updateTable(id, patch) {
        const saved = await attempt(() => store.updateTable(id, patch));
        if (saved) {
          set((now) => ({ ...now, tables: patchItem(now.tables, id, patch) }));
        }
        return saved;
      },
      async deleteTable(table) {
        const saved = await attempt(() =>
          store.setTableDeleted(table.id, true),
        );
        if (!saved) return false;
        set((now) => ({ ...now, tables: without(now.tables, table.id) }));
        toast(`Deleted ${table.name}`, {
          duration: 10_000,
          action: {
            label: "Undo",
            onClick: async () => {
              if (await attempt(() => store.setTableDeleted(table.id, false))) {
                set((now) => ({
                  ...now,
                  tables: [...without(now.tables, table.id), table],
                }));
              }
            },
          },
        });
        return true;
      },
      async createColumn(tableId, input) {
        const column: Column = {
          ...input,
          id: crypto.randomUUID(),
          tableId,
          position: nextPosition(
            data.columns.filter((item) => item.tableId === tableId),
          ),
        };
        const saved = await attempt(() =>
          store.addColumn(column, workspace.id),
        );
        if (saved) {
          set((now) => ({ ...now, columns: [...now.columns, column] }));
        }
        return saved;
      },
      async updateColumn(id, patch) {
        const saved = await attempt(() => store.updateColumn(id, patch));
        if (saved) {
          set((now) => ({
            ...now,
            columns: patchItem(now.columns, id, patch),
          }));
        }
        return saved;
      },
      async deleteColumn(column) {
        const saved = await attempt(() =>
          store.setColumnDeleted(column.id, true),
        );
        if (!saved) return false;
        set((now) => ({ ...now, columns: without(now.columns, column.id) }));
        toast(`Deleted ${column.name}`, {
          duration: 10_000,
          action: {
            label: "Undo",
            onClick: async () => {
              if (
                await attempt(() => store.setColumnDeleted(column.id, false))
              ) {
                set((now) => ({
                  ...now,
                  columns: [...without(now.columns, column.id), column],
                }));
              }
            },
          },
        });
        return true;
      },
      async createView(tableId, input) {
        const view: View = {
          ...input,
          id: crypto.randomUUID(),
          tableId,
          position: nextPosition(
            data.views.filter((item) => item.tableId === tableId),
          ),
        };
        if (!(await attempt(() => store.addView(view, workspace.id)))) {
          return null;
        }
        set((now) => ({ ...now, views: [...now.views, view] }));
        return view;
      },
      async updateView(view, patch) {
        const show = (change: ViewPatch) =>
          set((now) => ({
            ...now,
            views: patchItem(now.views, view.id, change),
          }));
        show(patch);
        const saved = await attempt(() => store.updateView(view.id, patch));
        if (!saved) {
          show({
            name: view.name,
            config: view.config,
            position: view.position,
          });
        }
        return saved;
      },
      async deleteView(view) {
        const saved = await attempt(() => store.setViewDeleted(view.id, true));
        if (!saved) return false;
        set((now) => ({ ...now, views: without(now.views, view.id) }));
        toast(`Deleted ${view.name}`, {
          duration: 10_000,
          action: {
            label: "Undo",
            onClick: async () => {
              if (await attempt(() => store.setViewDeleted(view.id, false))) {
                set((now) => ({
                  ...now,
                  views: [...without(now.views, view.id), view],
                }));
              }
            },
          },
        });
        return true;
      },
      async importRows(plan, onProgress) {
        let table: Table | null = "id" in plan.table ? plan.table : null;
        let rowsDone = 0;
        try {
          if (!table) {
            const created: Table = {
              ...plan.table,
              id: crypto.randomUUID(),
              workspaceId: workspace.id,
              position: nextPosition(data.tables),
            };
            await store.addTable(created);
            table = created;
          }
          const tableId = table.id;
          const position = nextPosition(
            data.columns.filter((column) => column.tableId === tableId),
          );
          for (const [index, column] of plan.newColumns.entries()) {
            await store.addColumn(
              { ...column, tableId, position: position + index },
              workspace.id,
            );
          }
          for (const { id, options } of plan.changedColumns) {
            await store.updateColumn(id, { options });
          }
          while (rowsDone < plan.rows.length) {
            const batch = plan.rows.slice(rowsDone, rowsDone + importBatch);
            await store.addRows(
              batch.map((values) => ({
                id: crypto.randomUUID(),
                tableId,
                values,
              })),
              workspace.id,
            );
            rowsDone += batch.length;
            onProgress(rowsDone);
          }
          return { table, rowsDone, problem: null };
        } catch (error) {
          return { table, rowsDone, problem: errorMessage(error) };
        } finally {
          await load();
          setRowsVersion((version) => version + 1);
          if (table) rowsChanged({ tableId: table.id });
        }
      },
    };
  }, [data, listeners, load, onRowsChanged, rowsVersion]);

  if (!value) {
    if (!problem) return <ShellSkeleton />;
    return (
      <main className="mx-auto flex max-w-md flex-1 flex-col items-start justify-center gap-4 px-6">
        <h1 className="text-xl font-semibold tracking-tight">
          Your workspace couldn&apos;t be opened
        </h1>
        <p role="alert">{problem}</p>
        <Button onClick={() => void load()}>Try again</Button>
      </main>
    );
  }
  return <Context value={value}>{children}</Context>;
}
