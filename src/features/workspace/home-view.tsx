"use client";

import Link from "next/link";

import { EmptyState } from "@/components/empty-state";
import { AddIcon, GridViewIcon, ImportIcon } from "@/components/icons";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { byPosition } from "@/core/position";
import type { Table } from "@/core/types";

import { useShell } from "./app-shell";
import { BinIcon } from "./bin-icon";
import { PageHeader } from "./page-header";
import { useWorkspace } from "./workspace-provider";

const plural = (count: number, one: string) =>
  `${count.toLocaleString()} ${one}${count === 1 ? "" : "s"}`;

function TableCard({
  table,
  rows,
  columns,
}: {
  table: Table;
  rows: number;
  columns: number;
}) {
  return (
    <Link
      href={`/app/tables/${table.id}`}
      className="group block rounded-xl outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
    >
      <Card className="gap-4 py-5 transition duration-200 group-hover:-translate-y-0.5 group-hover:shadow-md">
        <CardHeader className="gap-1 px-5">
          <BinIcon table={table} className="mb-3 size-10 rounded-lg" />
          <CardTitle className="truncate leading-snug">{table.name}</CardTitle>
          <CardDescription className="tabular-nums">
            {plural(rows, "row")}, {plural(columns, "column")}
          </CardDescription>
        </CardHeader>
      </Card>
    </Link>
  );
}

export function HomeView() {
  const { tables, columns, rowCounts } = useWorkspace();
  const { newTable, importFile } = useShell();
  const isEmpty = tables.length === 0;

  return (
    <>
      <PageHeader title="Home">
        {/* An empty workspace offers the same buttons in the page itself. */}
        {!isEmpty && (
          <>
            <Button variant="outline" size="sm" onClick={() => importFile()}>
              <ImportIcon />
              <span className="max-sm:sr-only">Import from Excel or CSV</span>
            </Button>
            <Button size="sm" onClick={newTable}>
              <AddIcon />
              New table
            </Button>
          </>
        )}
      </PageHeader>
      <div className="w-full max-w-7xl flex-1 p-4 md:p-6">
        {isEmpty ? (
          <EmptyState
            Icon={GridViewIcon}
            title="Create your first table"
            action={
              <>
                <Button onClick={newTable}>
                  <AddIcon />
                  New table
                </Button>
                <Button variant="outline" onClick={() => importFile()}>
                  <ImportIcon />
                  Import from Excel or CSV
                </Button>
              </>
            }
          >
            Make a table for whatever you want to keep track of, then add the
            columns it needs.
          </EmptyState>
        ) : (
          <section>
            <h2 className="mb-3 text-sm font-medium text-muted-foreground">
              Your tables
            </h2>
            <ul className="grid gap-4 sm:grid-cols-[repeat(auto-fill,minmax(15rem,1fr))]">
              {tables.toSorted(byPosition).map((table, index) => (
                <li
                  key={table.id}
                  className="animate-in duration-300 fade-in-0 fill-mode-backwards slide-in-from-bottom-2"
                  style={{ animationDelay: `${Math.min(index, 8) * 30}ms` }}
                >
                  <TableCard
                    table={table}
                    rows={rowCounts[table.id] ?? 0}
                    columns={
                      columns.filter((column) => column.tableId === table.id)
                        .length
                    }
                  />
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </>
  );
}
