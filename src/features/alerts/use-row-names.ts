"use client";

import { useEffect, useMemo, useState } from "react";

import { rowName } from "@/core/derive";
import { byPosition } from "@/core/position";
import type { Row } from "@/core/types";
import { useDerivedRows } from "@/features/columns/use-derived-rows";
import { useWorkspace } from "@/features/workspace/workspace-provider";

/** The names of rows from any tables. Deleted rows have none once loaded. */
export function useRowNames(refs: { tableId: string; rowId: string }[]) {
  const { store, columns } = useWorkspace();
  const [found, setFound] = useState<{ key: string; rows: Row[] } | null>(null);

  const key = JSON.stringify(
    [...Map.groupBy(refs, (ref) => ref.tableId)].map(([tableId, group]) => [
      tableId,
      [...new Set(group.map((ref) => ref.rowId))].sort(),
    ]),
  );
  useEffect(() => {
    let stale = false;
    const groups = JSON.parse(key) as [string, string[]][];
    Promise.all(groups.map(([table, ids]) => store.getRows(table, ids))).then(
      (rows) => {
        if (!stale) setFound({ key, rows: rows.flat() });
      },
      // Callers can show a count instead of the names.
      () => {},
    );
    return () => {
      stale = true;
    };
  }, [store, key]);

  const rows = useDerivedRows(found?.rows ?? null);
  const names = useMemo(() => {
    const byTable = Map.groupBy(
      columns.toSorted(byPosition),
      (column) => column.tableId,
    );
    return new Map(rows?.map((row) => [row.id, rowName(row, byTable)]));
  }, [rows, columns]);
  return { names, loaded: found?.key === key };
}
