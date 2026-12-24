"use client";

import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { byPosition } from "@/core/position";
import { buildSearch, emptyQuery, type RowQuery } from "@/core/query";
import type { CellValue, Column, Row, RowValues } from "@/core/types";
import { mergeValues } from "@/core/values";
import { errorMessage, type DataStore } from "@/data/store";

import { attempt, useWorkspace } from "./workspace-provider";

type Loaded = {
  /** The request with linked matches added, for loading more. */
  query: RowQuery;
  /** The request these rows answer. */
  key: string;
  rows: Row[];
  /** How many matches have been read from the database so far. */
  offset: number;
  total: number;
};

const linkedMatches = 200;

/**
 * Rows store only the ids of the rows they link to, so a search first looks up
 * which linked rows have a matching name.
 */
async function searchLinks(
  store: DataStore,
  query: RowQuery,
  names: Column[],
): Promise<RowQuery> {
  const { search } = query;
  if (!search || names.length === 0) return query;
  const found = await Promise.all(
    names.map((name) =>
      store.queryRows(
        name.tableId,
        { ...emptyQuery, search: buildSearch(search.text, [name]) },
        0,
        linkedMatches,
      ),
    ),
  );
  const ids = found.flatMap((page) => page.rows.map((row) => row.id));
  return {
    ...query,
    search: { ...search, choices: [...search.choices, ...ids] },
  };
}

/** Loads a table's rows for a query, page by page, and saves changes to them. */
export function useRows(tableId: string, query: RowQuery, pageSize: number) {
  const {
    store,
    workspace,
    columns,
    adjustRowCount,
    rowsVersion,
    rowsChanged,
    onRowsChanged,
  } = useWorkspace();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [problem, setProblem] = useState<{ key: string; text: string } | null>(
    null,
  );
  const [loadingMore, setLoadingMore] = useState(false);
  const [retries, setRetries] = useState(0);

  const queryKey = JSON.stringify(query);
  // The columns that name the rows this table links to.
  const linkNames = JSON.stringify(
    query.search === null
      ? []
      : [
          ...new Set(
            columns.flatMap(({ type, tableId: from, options }) =>
              type === "link" && from === tableId && options.tableId
                ? [options.tableId]
                : [],
            ),
          ),
        ].flatMap(
          (target) =>
            columns
              .filter((column) => column.tableId === target)
              .toSorted(byPosition)[0] ?? [],
        ),
  );
  const key = `${rowsVersion}|${retries}|${pageSize}|${queryKey}|${linkNames}`;
  const stableQuery = useMemo(
    () => JSON.parse(queryKey) as RowQuery,
    [queryKey],
  );

  useEffect(() => {
    // An answer that arrives after the question has changed is dropped.
    let stale = false;
    const load = async () => {
      const full = await searchLinks(
        store,
        stableQuery,
        JSON.parse(linkNames) as Column[],
      );
      const page = await store.queryRows(tableId, full, 0, pageSize);
      return { ...page, query: full };
    };
    load().then(
      ({ rows, total, query: full }) => {
        if (stale) return;
        setLoaded({ key, query: full, rows, total, offset: rows.length });
        setProblem(null);
      },
      (error: unknown) => {
        if (!stale) setProblem({ key, text: errorMessage(error) });
      },
    );
    return () => {
      stale = true;
    };
  }, [store, tableId, stableQuery, linkNames, pageSize, key]);

  // Buttons and the side panel change rows from outside this hook.
  useEffect(
    () =>
      onRowsChanged(({ row: changed }) => {
        if (!changed) return;
        setLoaded(
          (now) =>
            now && {
              ...now,
              rows: now.rows.map((row) =>
                row.id === changed.id
                  ? { ...row, values: changed.values }
                  : row,
              ),
            },
        );
      }),
    [onRowsChanged],
  );

  const change = (update: (now: Loaded) => Loaded) =>
    setLoaded((now) => now && update(now));

  async function loadMore() {
    if (!loaded || loadingMore) return;
    setLoadingMore(true);
    await attempt(async () => {
      const page = await store.queryRows(
        tableId,
        loaded.query,
        loaded.offset,
        pageSize,
      );
      change((now) => {
        if (now.key !== loaded.key) return now;
        const known = new Set(now.rows.map((row) => row.id));
        return {
          ...now,
          rows: [...now.rows, ...page.rows.filter((row) => !known.has(row.id))],
          total: Math.max(page.total, now.rows.length),
          offset:
            page.rows.length > 0 ? now.offset + page.rows.length : page.total,
        };
      });
    });
    setLoadingMore(false);
  }

  async function addRow(values: RowValues = {}): Promise<Row | null> {
    let added: Row | null = null;
    await attempt(async () => {
      const saved = await store.addRow(
        { id: crypto.randomUUID(), tableId, values },
        workspace.id,
      );
      change((now) => ({
        ...now,
        rows: [...now.rows, saved],
        total: now.total + 1,
      }));
      adjustRowCount(tableId, 1);
      rowsChanged({ tableId });
      added = saved;
    });
    return added;
  }

  async function setCell(row: Row, columnId: string, value: CellValue) {
    const previous = row.values[columnId] ?? null;
    const show = (next: CellValue, only?: CellValue) =>
      change((now) => ({
        ...now,
        rows: now.rows.map((item) =>
          item.id === row.id &&
          (only === undefined || (item.values[columnId] ?? null) === only)
            ? {
                ...item,
                values: mergeValues(item.values, { [columnId]: next }),
              }
            : item,
        ),
      }));
    // Show it at once, and put the old value back if saving fails, unless the
    // cell has been changed again since.
    show(value);
    const saved = await attempt(() =>
      store.updateRow(row.id, { [columnId]: value }),
    );
    if (saved) rowsChanged({ tableId });
    else show(previous, value);
    return saved;
  }

  async function deleteRow(row: Row) {
    if (!(await attempt(() => store.setRowDeleted(row.id, true)))) return;
    const index = loaded?.rows.findIndex((item) => item.id === row.id) ?? -1;
    change((now) => ({
      ...now,
      rows: now.rows.filter((item) => item.id !== row.id),
      total: now.total - 1,
      offset: now.offset - 1,
    }));
    adjustRowCount(tableId, -1);
    rowsChanged({ tableId });
    toast("Deleted 1 row", {
      duration: 10_000,
      action: {
        label: "Undo",
        onClick: async () => {
          if (!(await attempt(() => store.setRowDeleted(row.id, false))))
            return;
          change((now) => ({
            ...now,
            rows: now.rows
              .filter((item) => item.id !== row.id)
              .toSpliced(index < 0 ? now.rows.length : index, 0, row),
            total: now.total + 1,
            offset: now.offset + 1,
          }));
          adjustRowCount(tableId, 1);
          rowsChanged({ tableId });
        },
      },
    });
  }

  return {
    rows: loaded?.rows ?? null,
    total: loaded?.total ?? 0,
    /** True while the rows shown still answer an earlier query. */
    updating: loaded !== null && loaded.key !== key && problem?.key !== key,
    problem: problem?.key === key ? problem.text : null,
    hasMore: loaded !== null && loaded.offset < loaded.total,
    loadingMore,
    retry: () => setRetries((count) => count + 1),
    loadMore,
    addRow,
    setCell,
    deleteRow,
  };
}
