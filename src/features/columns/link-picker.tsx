"use client";

import { useEffect, useState } from "react";

import { ChevronDownIcon } from "@/components/icons";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import type { Row } from "@/core/types";
import { useWorkspace } from "@/features/workspace/workspace-provider";

import { RowList, useRowNames } from "./row-list";

/** A form field for picking one row of a table. */
export function LinkPicker({
  label,
  tableId,
  value,
  onChange,
}: {
  label: string;
  /** Undefined when the link column's table isn't known. */
  tableId: string | undefined;
  value: string | null;
  onChange: (rowId: string | null) => void;
}) {
  const { store, tables } = useWorkspace();
  const nameOf = useRowNames();
  const [open, setOpen] = useState(false);
  const [found, setFound] = useState<{ id: string; row: Row | null } | null>(
    null,
  );
  const table = tables.find((item) => item.id === tableId);

  useEffect(() => {
    if (!tableId || !value) return;
    let stale = false;
    store.getRow(tableId, value).then(
      (row) => {
        if (!stale) setFound({ id: value, row });
      },
      // The name is a convenience; the picked row is still in place.
      () => {},
    );
    return () => {
      stale = true;
    };
  }, [store, tableId, value]);

  const current = found?.id === value ? found : null;
  const text = !table
    ? "Table deleted"
    : value === null
      ? "Choose a row"
      : !current
        ? "Loading…"
        : current.row
          ? nameOf(current.row)
          : "Deleted row";

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        type="button"
        disabled={!table}
        aria-label={`${label}: ${text}`}
        className="flex h-9 w-full min-w-0 items-center gap-2 rounded-md border border-input bg-background px-3 text-left text-sm outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50"
      >
        <span
          className={
            current?.row
              ? "flex-1 truncate"
              : "flex-1 truncate text-muted-foreground"
          }
        >
          {text}
        </span>
        <ChevronDownIcon className="size-4 shrink-0" />
      </PopoverTrigger>
      <PopoverContent
        align="start"
        aria-label={label}
        className="w-72 max-w-[calc(100vw-2rem)] p-0"
      >
        {table && (
          <RowList
            tableId={table.id}
            value={value}
            onPick={(id) => {
              onChange(id);
              setOpen(false);
            }}
          />
        )}
      </PopoverContent>
    </Popover>
  );
}
