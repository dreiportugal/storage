import type { ReactNode } from "react";

import type { Column, Row } from "@/core/types";
import { cellText } from "@/core/values";
import { Chip } from "@/features/workspace/cell";

/** What a row is called outside the grid: its first column. */
export function rowTitle(row: Row, allColumns: Column[]) {
  const [first] = allColumns;
  return (first && cellText(row, first)) || "Untitled row";
}

function FieldValue({ column, row }: { column: Column; row: Row }) {
  const choice =
    column.type === "select"
      ? column.options.choices?.find(
          (item) => item.id === row.values[column.id],
        )
      : undefined;
  return choice ? <Chip choice={choice} /> : cellText(row, column);
}

/** A row's filled-in fields. Spans only, so it can sit inside a button. */
export function FieldList({
  row,
  columns,
}: {
  row: Row;
  columns: Column[];
}): ReactNode {
  const filled = columns.filter((column) =>
    column.type === "checkbox"
      ? row.values[column.id] === true
      : cellText(row, column) !== "",
  );
  if (filled.length === 0) return null;
  return (
    <span className="grid gap-1.5 text-sm">
      {filled.map((column) => (
        <span key={column.id} className="flex items-baseline gap-3">
          <span className="w-2/5 shrink-0 truncate text-xs text-muted-foreground">
            {column.name}
          </span>
          <span className="flex min-w-0 flex-1">
            <span className="truncate tabular-nums">
              <FieldValue column={column} row={row} />
            </span>
          </span>
        </span>
      ))}
    </span>
  );
}

/** Shown when a layout's column was never picked or has been deleted. */
export function MissingColumn({ children }: { children: ReactNode }) {
  return (
    <p className="mx-6 rounded-lg border-2 border-dashed p-8 text-sm text-muted-foreground md:mx-10">
      {children}
    </p>
  );
}
