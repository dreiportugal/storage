"use client";

import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";

import { AddIcon, CheckIcon, SearchIcon } from "@/components/icons";
import { deriveRows, rowName } from "@/core/derive";
import { byPosition } from "@/core/position";
import { buildSearch, emptyQuery } from "@/core/query";
import { limits, type Row } from "@/core/types";
import { errorMessage } from "@/data/store";
import { attempt, useWorkspace } from "@/features/workspace/workspace-provider";
import { cn } from "@/lib/utils";

const maxRows = 20;
const typingPause = 200;
const noLinks: ReadonlyMap<string, Row> = new Map();

const item =
  "flex min-h-9 w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left text-sm outline-none hover:bg-accent focus-visible:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset";

/** What rows are called, by their table's first column. */
export function useRowNames() {
  const { columns } = useWorkspace();
  return useMemo(() => {
    const byTable = Map.groupBy(
      columns.toSorted(byPosition),
      (column) => column.tableId,
    );
    return (row: Row) =>
      rowName(deriveRows([row], columns, noLinks)[0]!, byTable);
  }, [columns]);
}

type Answer = {
  text: string;
  rows: Row[];
  total: number;
  problem: string | null;
};

/** A searchable list of a table's rows, for picking one of them. */
export function RowList({
  tableId,
  value,
  canAdd = false,
  onPick,
  children,
}: {
  tableId: string;
  value: string | null;
  /** Offers to add what was typed as a new row, when it can name one. */
  canAdd?: boolean;
  onPick: (rowId: string | null) => void;
  /** Shown below the list. */
  children?: ReactNode;
}) {
  const { store, workspace, tables, columns, adjustRowCount, rowsChanged } =
    useWorkspace();
  const nameOf = useRowNames();
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [typed, setTyped] = useState("");
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [adding, setAdding] = useState(false);

  const table = tables.find((item) => item.id === tableId);
  const own = useMemo(
    () =>
      columns
        .filter((column) => column.tableId === tableId)
        .toSorted(byPosition),
    [columns, tableId],
  );
  const text = typed.trim();

  useEffect(() => {
    // An answer that arrives after the text has changed is dropped.
    let stale = false;
    const timer = setTimeout(
      () => {
        const search = buildSearch(text, own);
        store.queryRows(tableId, { ...emptyQuery, search }, 0, maxRows).then(
          ({ rows, total }) => {
            if (!stale) setAnswer({ text, rows, total, problem: null });
          },
          (error: unknown) => {
            if (stale) return;
            const problem = errorMessage(error);
            setAnswer({ text, rows: [], total: 0, problem });
          },
        );
      },
      text ? typingPause : 0,
    );
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [store, tableId, text, own]);

  if (!table) {
    return (
      <p className="p-3 text-sm text-muted-foreground">
        The table this links to was deleted.
      </p>
    );
  }

  const isCurrent = answer?.text === text;
  const rows = (answer?.rows ?? []).map((row) => ({ row, name: nameOf(row) }));
  const [first] = own;
  const offersAdd =
    canAdd &&
    isCurrent &&
    !answer.problem &&
    text !== "" &&
    text.length <= limits.text &&
    first?.type === "text" &&
    !rows.some(({ name }) => name.toLowerCase() === text.toLowerCase());

  const status = !isCurrent
    ? "Loading…"
    : (answer.problem ??
      (rows.length === 0
        ? text
          ? `Nothing in ${table.name} matches “${text}”.`
          : `${table.name} has no rows yet.`
        : answer.total > rows.length
          ? `Showing ${rows.length} of ${answer.total.toLocaleString()}. Search to find others.`
          : ""));

  async function add() {
    if (!first || adding) return;
    setAdding(true);
    const row = {
      id: crypto.randomUUID(),
      tableId,
      values: { [first.id]: text },
    };
    if (await attempt(() => store.addRow(row, workspace.id))) {
      adjustRowCount(tableId, 1);
      rowsChanged({ tableId });
      onPick(row.id);
    }
    setAdding(false);
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.nativeEvent.isComposing) return;
    const buttons = [
      ...(list.current?.querySelectorAll<HTMLElement>("button") ?? []),
    ];
    if (event.key === "Enter" && event.target === input.current) {
      event.preventDefault();
      // Rows still on screen from the previous text must not be picked.
      if (isCurrent) buttons[0]?.click();
      return;
    }
    const step =
      event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
    if (step === 0 || event.ctrlKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    const stops = [input.current, ...buttons];
    const at = stops.findIndex((stop) => stop === document.activeElement);
    stops[at + step]?.focus();
  }

  return (
    <div className="flex min-h-0 flex-col" onKeyDown={onKeyDown}>
      <div className="flex items-center gap-2 border-b px-3">
        <SearchIcon className="size-4 shrink-0 text-muted-foreground" />
        <label htmlFor={id} className="sr-only">
          Search {table.name}
        </label>
        <input
          id={id}
          ref={input}
          autoFocus
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
          placeholder={`Search ${table.name}`}
          autoComplete="off"
          spellCheck={false}
          className="h-10 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground md:text-sm"
        />
      </div>
      <div ref={list} className="p-1">
        <ul
          aria-label={`Rows in ${table.name}`}
          className="max-h-60 overflow-y-auto"
        >
          {rows.map(({ row, name }) => (
            <li key={row.id}>
              <button
                type="button"
                aria-current={row.id === value || undefined}
                onClick={() => onPick(row.id)}
                className={item}
              >
                <span className="min-w-0 flex-1 truncate">{name}</span>
                {row.id === value && (
                  <CheckIcon className="size-4 shrink-0 text-primary" />
                )}
              </button>
            </li>
          ))}
        </ul>
        {offersAdd && (
          <button
            type="button"
            disabled={adding}
            onClick={() => void add()}
            className={item}
          >
            <AddIcon className="size-4 shrink-0 text-muted-foreground" />
            <span className="truncate">Add “{text}”</span>
          </button>
        )}
        <p
          role="status"
          className="px-2 py-1.5 text-xs text-muted-foreground empty:hidden"
        >
          {status}
        </p>
        {value !== null && (
          <button
            type="button"
            onClick={() => onPick(null)}
            className={cn(item, "text-muted-foreground")}
          >
            Clear
          </button>
        )}
      </div>
      {children}
    </div>
  );
}
