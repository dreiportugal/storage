"use client";

import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useLayoutEffect, useState } from "react";

import {
  AddIcon,
  BellIcon,
  DeleteIcon,
  EditIcon,
  ImportIcon,
  MoreIcon,
} from "@/components/icons";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { byPosition } from "@/core/position";
import { buildQuery, defaultValues, emptyConfig } from "@/core/query";
import type {
  Column,
  RowValues,
  Table,
  View,
  ViewConfig,
  ViewType,
} from "@/core/types";
import { useAlerts } from "@/features/alerts/alerts-provider";
import { useDerivedRows } from "@/features/columns/use-derived-rows";
import { BoardView } from "@/features/views/board-view";
import { CalendarView } from "@/features/views/calendar-view";
import { CardsView } from "@/features/views/cards-view";
import { siteConfig } from "@/lib/site";
import { cn } from "@/lib/utils";

import { useShell } from "./app-shell";
import { BinIcon } from "./bin-icon";
import { ColumnDialog } from "./column-dialog";
import { GridView } from "./grid-view";
import { RowSheet } from "./row-sheet";
import { TableDialog } from "./table-dialog";
import { useRows } from "./use-rows";
import { ViewDialog } from "./view-dialog";
import { ViewTabs } from "./view-tabs";
import { ViewToolbar } from "./view-toolbar";
import { useWorkspace } from "./workspace-provider";

/** Layouts that show many rows at once load bigger pages. */
const pageSizes: Record<ViewType, number> = {
  grid: 100,
  cards: 60,
  board: 200,
  calendar: 500,
};

export function TablePage() {
  const { tableId } = useParams<{ tableId: string }>();
  const { tables } = useWorkspace();
  const table = tables.find((item) => item.id === tableId);

  if (!table) {
    return (
      <div className="flex flex-1 flex-col items-start justify-center gap-3 p-6 md:p-10">
        <h1 className="text-xl font-semibold tracking-tight">
          This table isn&apos;t here
        </h1>
        <p>It may have been deleted, or the link is wrong.</p>
        <Button asChild variant="outline">
          <Link href="/app">Go to Home</Link>
        </Button>
      </div>
    );
  }
  return <TableView key={table.id} table={table} />;
}

type OpenDialog =
  | { kind: "table" }
  | { kind: "column"; column?: Column }
  | { kind: "view"; view?: View }
  | null;

/** Keeps the open view and row in the address, so links and Back work. */
function setAddress(
  change: Partial<Record<"view" | "row" | "rule", string | null>>,
) {
  const params = new URLSearchParams(window.location.search);
  for (const [key, value] of Object.entries(change)) {
    if (value) params.set(key, value);
    else params.delete(key);
  }
  const search = params.toString();
  window.history.pushState(
    null,
    "",
    search ? `?${search}` : window.location.pathname,
  );
}

function thisMonth() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

/** Limits a calendar to the month on screen, so no other rows are loaded. */
const monthFilters = (dateBy: string, month: string): ViewConfig["filters"] => [
  { columnId: dateBy, op: "gte", value: `${month}-01` },
  // Text comparison: every date in the month sorts at or before the 31st.
  { columnId: dateBy, op: "lte", value: `${month}-31` },
];

function TableView({ table }: { table: Table }) {
  const workspace = useWorkspace();
  const { rowCounts, deleteTable, updateView, deleteView } = workspace;
  const { importFile } = useShell();
  const { rules, editRule, remind } = useAlerts();
  const router = useRouter();
  const params = useSearchParams();
  const [dialog, setDialog] = useState<OpenDialog>(null);
  const [focusRow, setFocusRow] = useState<string | null>(null);
  const [looseConfig, setLooseConfig] = useState<ViewConfig>(emptyConfig);
  const [search, setSearch] = useState("");
  const [month, setMonth] = useState(thisMonth);

  const allColumns = workspace.columns
    .filter((column) => column.tableId === table.id)
    .toSorted(byPosition);
  const views = workspace.views
    .filter((view) => view.tableId === table.id)
    .toSorted(byPosition);
  const view = views.find((item) => item.id === params.get("view"));
  const type = view?.type ?? "grid";
  // An alert about several rows opens the table with its conditions applied.
  const rule = view
    ? undefined
    : rules.find(
        (item) => item.id === params.get("rule") && item.tableId === table.id,
      );
  const config =
    view?.config ??
    (rule ? { ...looseConfig, filters: rule.filters } : looseConfig);
  const columns = allColumns.filter(
    (column) => !config.hidden.includes(column.id),
  );

  const query = buildQuery(
    type === "calendar" && config.dateBy
      ? {
          ...config,
          sort: null,
          filters: [...config.filters, ...monthFilters(config.dateBy, month)],
        }
      : config,
    allColumns,
    search,
  );
  const data = useRows(table.id, query, pageSizes[type]);
  const rows = useDerivedRows(data.rows);
  const count = rowCounts[table.id] ?? 0;
  const isNarrowed = query.filters.length > 0 || query.search !== null;

  useEffect(() => {
    document.title = `${table.name} | ${siteConfig.name}`;
  }, [table.name]);

  // Next.js keeps visited pages alive, so close dialogs when leaving.
  useLayoutEffect(() => () => setDialog(null), []);

  function configure(patch: Partial<ViewConfig>) {
    if (view) void updateView(view, { config: { ...config, ...patch } });
    else {
      setLooseConfig({ ...config, ...patch });
      if (rule) setAddress({ rule: null });
    }
  }

  async function addRow(values?: RowValues) {
    const row = await data.addRow({
      // Start inside the current filters, so the new row belongs here.
      ...defaultValues(config, allColumns),
      ...values,
    });
    if (!row) return;
    if (type === "grid") setFocusRow(row.id);
    else setAddress({ row: row.id });
  }

  const layout = {
    rows: rows ?? [],
    columns,
    allColumns,
    config,
    onOpenRow: (row: string) => setAddress({ row }),
    onCommit: (...change: Parameters<typeof data.setCell>) =>
      void data.setCell(...change),
    onAddRow: (values?: RowValues) => void addRow(values),
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex items-center gap-3 px-6 pt-6 pb-3 md:px-10 md:pt-8">
        <BinIcon table={table} className="size-10 rounded-md" />
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-xl font-semibold tracking-tight">
            {table.name}
          </h1>
          <p
            role="status"
            className="text-sm text-muted-foreground tabular-nums"
          >
            {isNarrowed && rows && `${data.total.toLocaleString()} of `}
            {count.toLocaleString()} {count === 1 ? "row" : "rows"}
          </p>
        </div>
        {allColumns.length > 0 && (
          <>
            <Button
              variant="outline"
              className="max-sm:hidden"
              onClick={() => setDialog({ kind: "column" })}
            >
              <AddIcon />
              Add column
            </Button>
            <Button onClick={() => void addRow()} disabled={!rows}>
              <AddIcon />
              Add row
            </Button>
          </>
        )}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" aria-label="Table options">
              <MoreIcon />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem
              className="sm:hidden"
              onSelect={() => setDialog({ kind: "column" })}
            >
              <AddIcon />
              Add column
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => importFile(table)}>
              <ImportIcon />
              Import rows
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => editRule(table)}>
              <BellIcon />
              Add alert
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => setDialog({ kind: "table" })}>
              <EditIcon />
              Edit table
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              variant="destructive"
              onSelect={async () => {
                if (await deleteTable(table)) router.push("/app");
              }}
            >
              <DeleteIcon />
              Delete table
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </header>

      {allColumns.length === 0 ? (
        <div className="mx-6 mt-1 flex flex-col items-start gap-3 rounded-lg border-2 border-dashed p-8 md:mx-10">
          <h2 className="font-semibold">What do you want to record?</h2>
          <p className="max-w-prose text-sm text-muted-foreground">
            Each column holds one detail, such as a name, a quantity or a due
            date. Add as many as you need, and change them any time.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => setDialog({ kind: "column" })}>
              <AddIcon />
              Add your first column
            </Button>
            <Button variant="outline" onClick={() => importFile(table)}>
              <ImportIcon />
              Import from Excel or CSV
            </Button>
          </div>
        </div>
      ) : (
        <>
          <ViewTabs
            views={views}
            current={view}
            onSelect={(id) => setAddress({ view: id, rule: null })}
            onCreate={() => setDialog({ kind: "view" })}
            onRename={(item) => setDialog({ kind: "view", view: item })}
            onDelete={async (item) => {
              if (await deleteView(item)) setAddress({ view: null });
            }}
          />
          <ViewToolbar
            // Each view has its own controls; the search stays.
            key={view?.id ?? "all"}
            type={type}
            columns={allColumns}
            config={config}
            onChange={configure}
            search={search}
            onSearch={setSearch}
            onSaveAsView={
              !view &&
              (config.filters.length > 0 ||
                config.sort !== null ||
                config.hidden.length > 0)
                ? () => setDialog({ kind: "view" })
                : undefined
            }
          />
          {data.problem ? (
            <div className="mx-6 grid justify-items-start gap-3 md:mx-10">
              <p role="alert">{data.problem}</p>
              <Button variant="outline" onClick={data.retry}>
                Try again
              </Button>
            </div>
          ) : !rows ? (
            <div role="status" className="mx-6 space-y-2 md:mx-10">
              <span className="sr-only">Loading rows</span>
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : (
            <div
              aria-busy={data.updating}
              className={cn(
                "min-h-0 flex-1 overflow-auto border-t pb-24",
                data.updating && "opacity-60",
              )}
            >
              {type === "grid" ? (
                <GridView
                  {...layout}
                  focusRow={focusRow}
                  onEditColumn={(column) =>
                    setDialog({ kind: "column", column })
                  }
                  onDuplicateRow={(row) => void addRow(row.values)}
                  onDeleteRow={(row) => void data.deleteRow(row)}
                  onRemind={remind}
                />
              ) : type === "cards" ? (
                <CardsView {...layout} />
              ) : type === "board" ? (
                <BoardView {...layout} />
              ) : (
                <CalendarView
                  {...layout}
                  month={month}
                  onMonthChange={setMonth}
                />
              )}
              <div className="sticky left-0 flex w-fit flex-wrap items-center gap-2 p-2">
                {type === "grid" && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => void addRow()}
                  >
                    <AddIcon />
                    {count === 0 ? "Add your first row" : "Add row"}
                  </Button>
                )}
                {data.hasMore && (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={data.loadingMore || data.updating}
                    onClick={() => void data.loadMore()}
                  >
                    Show more rows
                  </Button>
                )}
                {rows.length === 0 && isNarrowed && type !== "calendar" && (
                  <p className="px-2 text-sm text-muted-foreground">
                    No rows match. Change the search or filters to see more.
                  </p>
                )}
              </div>
            </div>
          )}
        </>
      )}

      <TableDialog
        table={table}
        open={dialog?.kind === "table"}
        onOpenChange={(open) => !open && setDialog(null)}
      />
      <ColumnDialog
        tableId={table.id}
        column={dialog?.kind === "column" ? dialog.column : undefined}
        open={dialog?.kind === "column"}
        onOpenChange={(open) => !open && setDialog(null)}
      />
      <ViewDialog
        tableId={table.id}
        columns={allColumns}
        config={view ? emptyConfig : config}
        view={dialog?.kind === "view" ? dialog.view : undefined}
        open={dialog?.kind === "view"}
        onOpenChange={(open) => !open && setDialog(null)}
        onCreated={(created) => {
          setLooseConfig(emptyConfig);
          setAddress({ view: created.id, rule: null });
        }}
      />
      <RowSheet
        tableId={table.id}
        rowId={params.get("row")}
        rows={rows}
        columns={allColumns}
        onClose={() => setAddress({ row: null })}
        onCommit={data.setCell}
        onRemind={remind}
      />
    </div>
  );
}
