"use client";

import { useEffect, useMemo, useState } from "react";

import { AlarmIcon } from "@/components/icons";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import type { CellValue, Column, Row } from "@/core/types";
import { cellText, mergeValues } from "@/core/values";
import { errorMessage } from "@/data/store";
import { useDerivedRows } from "@/features/columns/use-derived-rows";

import { Cell } from "./cell";
import { useWorkspace } from "./workspace-provider";

/** The side panel for one row, which may lie outside the rows on screen. */
export function RowSheet({
  tableId,
  rowId,
  rows,
  columns,
  onClose,
  onCommit,
  onRemind,
}: {
  tableId: string;
  rowId: string | null;
  rows: Row[] | null;
  columns: Column[];
  onClose: () => void;
  /** Resolves to false when the change couldn't be saved. */
  onCommit: (row: Row, columnId: string, value: CellValue) => Promise<boolean>;
  onRemind: (row: Row) => void;
}) {
  const { store, onRowsChanged } = useWorkspace();
  const [fetched, setFetched] = useState<{
    id: string;
    row: Row | null;
    problem?: string;
  } | null>(null);
  const listed = rows?.find((row) => row.id === rowId);
  const own = fetched && fetched.id === rowId ? fetched : null;
  const fetchedRow = own?.row ?? null;
  const derived = useDerivedRows(
    useMemo(() => (fetchedRow ? [fetchedRow] : null), [fetchedRow]),
  );
  const row = listed ?? derived?.[0] ?? null;
  const missing = rowId !== null && rows !== null && !listed;

  useEffect(() => {
    if (!missing) return;
    let stale = false;
    store.getRow(tableId, rowId).then(
      (found) => {
        if (!stale) setFetched({ id: rowId, row: found });
      },
      (error: unknown) => {
        if (!stale) {
          setFetched({ id: rowId, row: null, problem: errorMessage(error) });
        }
      },
    );
    return () => {
      stale = true;
    };
  }, [missing, rowId, store, tableId]);

  // A button in the panel changes the row without going through `commit`.
  useEffect(
    () =>
      onRowsChanged(({ row: changed }) => {
        if (!changed) return;
        setFetched((now) =>
          now?.row && now.id === changed.id
            ? { ...now, row: { ...now.row, values: changed.values } }
            : now,
        );
      }),
    [onRowsChanged],
  );

  async function commit(current: Row, columnId: string, value: CellValue) {
    const show = (next: CellValue) =>
      setFetched((now) =>
        now?.row && now.id === current.id
          ? {
              ...now,
              row: {
                ...now.row,
                values: mergeValues(now.row.values, { [columnId]: next }),
              },
            }
          : now,
      );
    show(value);
    const saved = await onCommit(current, columnId, value);
    if (!saved) show(current.values[columnId] ?? null);
  }

  const [first] = columns;
  const title = row && first ? cellText(row, first) : "";
  return (
    <Sheet open={rowId !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-md">
        <SheetHeader className="pr-12">
          <SheetTitle className="truncate">{title || "Row details"}</SheetTitle>
          <SheetDescription>
            {row
              ? "Changes are saved as you go."
              : own
                ? (own.problem ?? "This row was deleted, or the link is wrong.")
                : "Loading"}
          </SheetDescription>
        </SheetHeader>
        {row ? (
          <div className="grid grid-cols-[minmax(0,1fr)] gap-4 px-4 pb-8">
            {columns.map((column) => (
              <div
                key={column.id}
                className="grid grid-cols-[minmax(0,1fr)] gap-1.5"
              >
                <span aria-hidden className="text-sm font-medium">
                  {column.name}
                </span>
                <div className="rounded-md border border-input [&_[data-cell]]:justify-start">
                  <Cell
                    // A new row must not inherit a half-typed value.
                    key={row.id}
                    expanded
                    row={row}
                    column={column}
                    label={column.name}
                    onCommit={(value) => void commit(row, column.id, value)}
                  />
                </div>
              </div>
            ))}
            <Button
              variant="outline"
              className="justify-self-start"
              onClick={() => onRemind(row)}
            >
              <AlarmIcon />
              Remind me
            </Button>
          </div>
        ) : (
          !own && <Skeleton className="mx-4 h-10" />
        )}
      </SheetContent>
    </Sheet>
  );
}
