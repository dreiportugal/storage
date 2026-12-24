"use client";

import Link from "next/link";
import { useState } from "react";

import { OpenIcon } from "@/components/icons";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import type { CellProps } from "@/features/workspace/cell";
import { useWorkspace } from "@/features/workspace/workspace-provider";
import { cn } from "@/lib/utils";

import { RowList } from "./row-list";

export function LinkCell({
  row,
  column,
  value,
  label,
  onCommit,
  expanded,
}: CellProps) {
  const { tables } = useWorkspace();
  const [open, setOpen] = useState(false);
  const { tableId } = column.options;
  const current = typeof value === "string" ? value : null;
  const text = row.derived?.[column.id]?.text ?? "";
  const isLive = tables.some((table) => table.id === tableId);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        type="button"
        data-cell
        aria-label={`${label}: ${text || "empty"}`}
        className="flex min-h-10 w-full min-w-0 items-center px-3 py-1.5 text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
      >
        {text && (
          <span
            className={cn(
              "underline decoration-muted-foreground/60 underline-offset-4",
              expanded ? "wrap-anywhere" : "truncate",
            )}
          >
            {text}
          </span>
        )}
      </PopoverTrigger>
      <PopoverContent
        align="start"
        aria-label={label}
        className="w-72 max-w-[calc(100vw-2rem)] p-0"
      >
        <RowList
          tableId={tableId ?? ""}
          value={current}
          canAdd
          onPick={(id) => {
            if (id !== current) onCommit(id);
            setOpen(false);
          }}
        >
          {isLive && current && text && (
            <Link
              href={`/app/tables/${tableId}?row=${current}`}
              onNavigate={() => setOpen(false)}
              className="flex items-center gap-2 border-t px-3 py-2.5 text-sm outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
            >
              <OpenIcon className="size-4 shrink-0 text-muted-foreground" />
              <span className="truncate">Open {text}</span>
            </Link>
          )}
        </RowList>
      </PopoverContent>
    </Popover>
  );
}
