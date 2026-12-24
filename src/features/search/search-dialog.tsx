"use client";

import Link from "next/link";
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";

import { SearchIcon } from "@/components/icons";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { byPosition } from "@/core/position";
import { buildSearch } from "@/core/query";
import type { Row, Table } from "@/core/types";
import { errorMessage } from "@/data/store";
import { BinIcon } from "@/features/workspace/bin-icon";
import { useDerivedRows } from "@/features/columns/use-derived-rows";
import { useWorkspace } from "@/features/workspace/workspace-provider";

import { describeMatch } from "./describe-match";

const typingPause = 200;
const maxRows = 20;

/** Finds tables and rows across the whole workspace. */
export function SearchDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="top-[10dvh] flex max-h-[80dvh] translate-y-0 flex-col gap-0 overflow-hidden p-0 sm:max-w-xl"
      >
        <DialogTitle className="sr-only">Search</DialogTitle>
        <DialogDescription className="sr-only">
          Find tables and rows in your workspace
        </DialogDescription>
        {/* Mounted only while open, so every search starts empty. */}
        <Search onDone={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

/** The rows found for `text`, or why they couldn't be looked up. */
const noRows: Row[] = [];
type Answer = { text: string; rows: Row[]; problem: string | null };

function Search({ onDone }: { onDone: () => void }) {
  const { store, workspace, tables, columns } = useWorkspace();
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const results = useRef<HTMLDivElement>(null);
  const [typed, setTyped] = useState("");
  const [answer, setAnswer] = useState<Answer | null>(null);

  const text = typed.trim();
  const tablesById = useMemo(
    () => new Map(tables.map((table) => [table.id, table])),
    [tables],
  );
  const liveColumns = useMemo(
    () => columns.filter((column) => tablesById.has(column.tableId)),
    [columns, tablesById],
  );

  useEffect(() => {
    const search = buildSearch(text, liveColumns);
    if (!search) return;
    // An answer that arrives after the text has changed is dropped.
    let stale = false;
    const timer = setTimeout(() => {
      store.searchRows(workspace.id, search, maxRows).then(
        (rows) => {
          if (!stale) setAnswer({ text, rows, problem: null });
        },
        (error: unknown) => {
          if (!stale) {
            setAnswer({ text, rows: [], problem: errorMessage(error) });
          }
        },
      );
    }, typingPause);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [store, workspace.id, text, liveColumns]);

  const searching = text !== "" && answer?.text !== text;
  const problem = searching ? null : (answer?.problem ?? null);
  const foundTables = text
    ? tables
        .filter((table) =>
          table.name.toLowerCase().includes(text.toLowerCase()),
        )
        .toSorted(byPosition)
    : [];
  const found = useDerivedRows(answer?.rows ?? noRows);
  // While a new search runs, the previous rows stay up to avoid flicker.
  const search = buildSearch(answer?.text ?? "", liveColumns);
  const foundRows =
    text && answer && search
      ? found.flatMap((row) => {
          const table = tablesById.get(row.tableId);
          if (!table) return [];
          const own = liveColumns.filter(
            (column) => column.tableId === table.id,
          );
          return [{ row, table, ...describeMatch(row, own, search) }];
        })
      : [];
  const count = foundTables.length + foundRows.length;

  const status = !text
    ? ""
    : searching
      ? "Searching…"
      : (problem ??
        (count === 0
          ? `Nothing matches “${text}”.`
          : `${count} ${count === 1 ? "result" : "results"}`));

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.nativeEvent.isComposing) return;
    const links = [
      ...(results.current?.querySelectorAll<HTMLAnchorElement>("a") ?? []),
    ];
    const isInput = event.target === input.current;

    if (event.key === "Enter" && isInput) {
      event.preventDefault();
      // Rows still on screen from the previous text must not be opened.
      if (!searching || foundTables.length > 0) links[0]?.click();
      return;
    }
    const step =
      event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
    if (step === 0 || event.ctrlKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    const stops = [input.current, ...links];
    const at = stops.findIndex((stop) => stop === document.activeElement);
    stops[at + step]?.focus();
  }

  return (
    <div className="flex min-h-0 flex-col" onKeyDown={onKeyDown}>
      <div className="flex shrink-0 items-center gap-3 border-b px-4 has-focus-visible:border-ring">
        <SearchIcon className="size-5 shrink-0 text-muted-foreground" />
        <label htmlFor={id} className="sr-only">
          Search tables and rows
        </label>
        <input
          id={id}
          ref={input}
          autoFocus
          type="text"
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
          placeholder="Search tables and rows"
          autoComplete="off"
          spellCheck={false}
          enterKeyHint="go"
          className="h-14 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground"
        />
      </div>

      <div ref={results} className="min-h-0 overflow-y-auto p-2">
        {foundTables.length > 0 && (
          <Group title="Tables">
            {foundTables.map((table) => (
              <Result
                key={table.id}
                href={`/app/tables/${table.id}`}
                table={table}
                title={table.name}
                onDone={onDone}
              />
            ))}
          </Group>
        )}
        {foundRows.length > 0 && (
          <Group title="Rows">
            {foundRows.map(({ row, table, title, match }) => (
              <Result
                key={row.id}
                href={`/app/tables/${table.id}?row=${row.id}`}
                table={table}
                title={title}
                place={table.name}
                match={match}
                onDone={onDone}
              />
            ))}
          </Group>
        )}
        {!text && (
          <p className="px-2 py-4 text-sm text-muted-foreground">
            Type a name, a number, a note or a file name.
          </p>
        )}
        <p
          role="status"
          className={
            !text || (count > 0 && !problem)
              ? "sr-only"
              : `px-2 py-4 text-sm wrap-anywhere ${problem ? "text-destructive" : "text-muted-foreground"}`
          }
        >
          {status}
        </p>
      </div>
    </div>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="not-first:mt-2">
      <h3
        id={id}
        className="px-2 py-1 text-xs font-medium text-muted-foreground"
      >
        {title}
      </h3>
      <ul>{children}</ul>
    </section>
  );
}

function Result({
  href,
  table,
  title,
  place,
  match,
  onDone,
}: {
  href: string;
  table: Table;
  title: string;
  /** The table a row is in. */
  place?: string;
  match?: { column: string; text: string } | null;
  onDone: () => void;
}) {
  return (
    <li>
      <Link
        href={href}
        onNavigate={onDone}
        className="flex items-center gap-3 rounded-md px-2 py-2 text-sm outline-none hover:bg-accent focus-visible:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
      >
        <BinIcon table={table} className="size-8" />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{title}</span>
          {match && (
            <span className="block truncate text-xs text-muted-foreground">
              {match.column}: {match.text}
            </span>
          )}
        </span>
        {place && (
          <span className="max-w-[35%] shrink-0 truncate text-xs text-muted-foreground">
            {place}
          </span>
        )}
      </Link>
    </li>
  );
}
