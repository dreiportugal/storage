"use client";

import { useEffect, useMemo, useState } from "react";

import { deriveRows, linkedIds } from "@/core/derive";
import type { Row } from "@/core/types";
import { useWorkspace } from "@/features/workspace/workspace-provider";

/**
 * Adds linked rows' names and formula results (`row.derived`) to rows of any
 * table, loading the rows they link to. Until those arrive, links are blank.
 */
export function useDerivedRows<T extends Row[] | null>(rows: T): T {
  const { store, columns, onRowsChanged } = useWorkspace();
  const [linked, setLinked] = useState<ReadonlyMap<string, Row>>(new Map());

  // Text, so that an edit to an unrelated cell doesn't load everything again.
  const wanted = JSON.stringify(
    [...linkedIds(rows ?? [], columns)].map(([tableId, ids]) => [
      tableId,
      [...ids].sort(),
    ]),
  );
  useEffect(() => {
    let stale = false;
    const groups = JSON.parse(wanted) as [string, string[]][];
    if (groups.length === 0) return;
    Promise.all(groups.map(([table, ids]) => store.getRows(table, ids))).then(
      (found) => {
        if (stale) return;
        setLinked(new Map(found.flat().map((row) => [row.id, row])));
      },
      // The rows themselves are still useful without the linked names.
      () => {},
    );
    return () => {
      stale = true;
    };
  }, [store, wanted]);

  useEffect(
    () =>
      onRowsChanged(({ row }) => {
        if (!row) return;
        setLinked((now) => {
          const known = now.get(row.id);
          return known
            ? new Map(now).set(row.id, { ...known, values: row.values })
            : now;
        });
      }),
    [onRowsChanged],
  );

  return useMemo(
    () => (rows && deriveRows(rows, columns, linked)) as T,
    [rows, columns, linked],
  );
}
