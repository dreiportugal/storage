"use client";

import Link from "next/link";

import { AddIcon, ImportIcon } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { tableIcons } from "@/components/table-icons";
import { byPosition } from "@/core/position";
import type { Table } from "@/core/types";

import { useShell } from "./app-shell";
import { useWorkspace } from "./workspace-provider";

const plural = (count: number, one: string) =>
  `${count.toLocaleString()} ${one}${count === 1 ? "" : "s"}`;

/** One place on the shelf. The boards join up because cells have no gap. */
const slot = "border-b-8 border-border px-2 pt-6 sm:px-3";
const front =
  "flex h-36 w-full flex-col rounded-t-sm outline-none focus-visible:ring-3 focus-visible:ring-ring";

function Bin({
  table,
  rows,
  columns,
}: {
  table: Table;
  rows: number;
  columns: number;
}) {
  const Icon = tableIcons[table.icon] ?? tableIcons.box;
  return (
    <Link
      href={`/app/tables/${table.id}`}
      data-bin={table.color}
      className={`${front} group bg-bin-soft`}
    >
      {/* The bin's rim, slightly wider than its front. */}
      <span className="-mx-1 h-3 shrink-0 rounded-sm bg-bin" />
      <span className="flex min-h-0 flex-1 flex-col justify-between p-3">
        <span className="flex items-center gap-2 rounded-sm bg-card px-2.5 py-2 text-card-foreground">
          <Icon className="size-5 shrink-0 text-bin" />
          <span className="truncate text-sm font-semibold group-hover:underline group-hover:underline-offset-4">
            {table.name}
          </span>
        </span>
        <span className="text-xs text-bin tabular-nums">
          {plural(rows, "row")}, {plural(columns, "column")}
        </span>
      </span>
    </Link>
  );
}

export function HomeView() {
  const { workspace, tables, columns, rowCounts } = useWorkspace();
  const { newTable, importFile } = useShell();

  return (
    <div className="w-full max-w-6xl p-6 md:p-10">
      <h1 className="text-2xl font-semibold tracking-tight">
        {workspace.name}
      </h1>
      <p className="mt-1 max-w-prose text-muted-foreground">
        {tables.length === 0
          ? "Nothing stored yet. Make a table for whatever you want to keep track of, then add the columns it needs."
          : "Open a table, or add another one."}
      </p>

      <ul className="mt-4 grid grid-cols-2 sm:grid-cols-[repeat(auto-fill,minmax(13rem,1fr))]">
        {tables.toSorted(byPosition).map((table) => (
          <li key={table.id} className={slot}>
            <Bin
              table={table}
              rows={rowCounts[table.id] ?? 0}
              columns={
                columns.filter((column) => column.tableId === table.id).length
              }
            />
          </li>
        ))}
        <li className={slot}>
          <button
            type="button"
            onClick={newTable}
            className={`${front} items-center justify-center gap-2 border-2 border-b-0 border-dashed border-input text-sm font-medium text-muted-foreground hover:border-primary hover:text-primary`}
          >
            <AddIcon className="size-6" />
            New table
          </button>
        </li>
      </ul>
      <Button variant="outline" className="mt-8" onClick={() => importFile()}>
        <ImportIcon />
        Import from Excel or CSV
      </Button>
    </div>
  );
}
