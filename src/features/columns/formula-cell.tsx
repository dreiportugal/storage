"use client";

import { formulaProblem } from "@/core/derive";
import type { CellProps } from "@/features/workspace/cell";
import { cn } from "@/lib/utils";

const explanation =
  "Check that the values it uses are filled in and make sense together.";

/** Shows a result. It can be focused, but only the formula can change it. */
export function FormulaCell({ row, column, label, expanded }: CellProps) {
  const { value = null, text = "" } = row.derived?.[column.id] ?? {};
  const failed = value === null && text === formulaProblem;
  return (
    <div
      data-cell
      tabIndex={0}
      role="textbox"
      aria-readonly
      aria-label={`${label}: ${text || "empty"}${failed ? `. ${explanation}` : ""}`}
      title={failed ? explanation : undefined}
      className={cn(
        "flex min-h-10 w-full min-w-0 items-center px-3 py-1.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
        typeof value === "number" && "justify-end tabular-nums",
        failed && "text-muted-foreground italic",
      )}
    >
      <span className={expanded ? "wrap-anywhere" : "truncate"}>{text}</span>
    </div>
  );
}
