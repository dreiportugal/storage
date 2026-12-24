"use client";

import { useId, useRef, useState, type KeyboardEvent } from "react";

import { ExternalIcon } from "@/components/icons";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { CellValue, Choice, Column, Row } from "@/core/types";
import { editText, formatCell, isNumeric, parseCell } from "@/core/values";
import { ButtonCell } from "@/features/columns/button-cell";
import { FormulaCell } from "@/features/columns/formula-cell";
import { LinkCell } from "@/features/columns/link-cell";
import { FileCell } from "@/features/files/file-cell";
import { cn } from "@/lib/utils";

export type CellProps = {
  row: Row;
  column: Column;
  value: CellValue | undefined;
  /** What a screen reader calls this cell, such as "Name, row 3". */
  label: string;
  onCommit: (value: CellValue) => void;
  /** Shows long text in full. */
  expanded?: boolean;
};

const cellButton =
  "flex min-h-10 w-full min-w-0 items-center px-3 py-1.5 text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset";

const cellEditor =
  "block w-full bg-background px-3 py-2 text-base md:text-sm ring-2 ring-ring outline-none ring-inset aria-invalid:ring-destructive";

export function Cell({ row, column, ...rest }: Omit<CellProps, "value">) {
  const props = { ...rest, row, column, value: row.values[column.id] };
  switch (props.column.type) {
    case "checkbox":
      return (
        <div className="flex min-h-10 items-center px-3">
          <Checkbox
            data-cell
            aria-label={props.label}
            checked={props.value === true}
            onCheckedChange={(checked) => props.onCommit(checked === true)}
          />
        </div>
      );
    case "file":
      return <FileCell {...props} />;
    case "link":
      return <LinkCell {...props} />;
    case "formula":
      return <FormulaCell {...props} />;
    case "button":
      return <ButtonCell {...props} />;
    case "select":
      return <ChoiceCell {...props} />;
    default:
      return <TextCell {...props} />;
  }
}

export function Chip({ choice }: { choice: Choice }) {
  return (
    <span
      data-bin={choice.color}
      className="truncate rounded-sm bg-bin-soft px-2 py-0.5 text-sm font-medium text-bin"
    >
      {choice.label}
    </span>
  );
}

function ChoiceCell({ column, value, label, onCommit }: CellProps) {
  const choices = column.options.choices ?? [];
  const current = choices.find((choice) => choice.id === value);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        data-cell
        aria-label={`${label}: ${current?.label ?? "empty"}`}
        className={cellButton}
      >
        {current && <Chip choice={current} />}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-40">
        {choices.map((choice) => (
          <DropdownMenuItem
            key={choice.id}
            onSelect={() => onCommit(choice.id)}
          >
            <Chip choice={choice} />
          </DropdownMenuItem>
        ))}
        {current && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => onCommit(null)}>
              Clear
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function TextCell({ column, value, label, onCommit, expanded }: CellProps) {
  const errorId = useId();
  const button = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef(false);
  const [draft, setDraft] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  function stop(focus: boolean) {
    returnFocus.current = focus;
    setDraft(null);
    setProblem(null);
  }
  function commit(text: string, focus: boolean) {
    const result = parseCell(column, text);
    // Keep what was typed on screen so it can be corrected.
    if (!result.ok) return setProblem(result.message);
    if (result.value !== (value ?? null)) onCommit(result.value);
    stop(focus);
  }

  if (draft !== null) {
    const editor = {
      autoFocus: true,
      "aria-label": label,
      "aria-invalid": problem !== null,
      "aria-describedby": problem ? errorId : undefined,
      onBlur: (event: { currentTarget: { value: string } }) =>
        commit(event.currentTarget.value, false),
      onKeyDown: (
        event: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>,
      ) => {
        // Enter also confirms text in Japanese, Chinese and Korean keyboards.
        if (event.nativeEvent.isComposing) return;
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          stop(true);
        } else if (
          event.key === "Enter" &&
          (column.type !== "note" || event.ctrlKey || event.metaKey)
        ) {
          event.preventDefault();
          commit(event.currentTarget.value, true);
        }
      },
    };
    return (
      <div className="relative">
        {column.type === "note" ? (
          <textarea
            {...editor}
            rows={4}
            className={cellEditor}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
          />
        ) : (
          <input
            {...editor}
            type={column.type === "date" ? "date" : "text"}
            inputMode={isNumeric(column.type) ? "decimal" : undefined}
            className={cn(cellEditor, "h-10")}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
          />
        )}
        {problem && (
          <p
            id={errorId}
            role="alert"
            className="absolute top-full left-0 z-20 mt-1 w-max max-w-64 rounded-md border bg-popover px-2 py-1 text-xs text-destructive shadow-md"
          >
            {problem}
          </p>
        )}
      </div>
    );
  }

  const text = formatCell(column, value);
  const isLink = column.type === "url" && text !== "";
  return (
    <div className="flex items-center">
      <button
        type="button"
        data-cell
        ref={(node) => {
          button.current = node;
          if (node && returnFocus.current) {
            returnFocus.current = false;
            node.focus();
          }
        }}
        aria-label={`${label}: ${text || "empty"}`}
        className={cn(
          cellButton,
          isNumeric(column.type) && "justify-end tabular-nums",
        )}
        onClick={() => setDraft(editText(value))}
        onKeyDown={(event) => {
          if (event.ctrlKey || event.metaKey || event.altKey) return;
          if (event.key === "Delete" || event.key === "Backspace") {
            event.preventDefault();
            if (text) onCommit(null);
          } else if (
            // Typing on a cell replaces its value, as in a spreadsheet.
            event.key.length === 1 &&
            event.key !== " " &&
            column.type !== "date"
          ) {
            event.preventDefault();
            setDraft(event.key);
          }
        }}
      >
        <span
          className={
            expanded ? "wrap-anywhere whitespace-pre-wrap" : "truncate"
          }
        >
          {isLink ? text.replace(/^https?:\/\/|\/$/g, "") : text}
        </span>
      </button>
      {isLink && (
        <a
          href={text}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Open ${text} in a new tab`}
          className="mr-2 rounded-sm p-1 text-muted-foreground outline-none hover:text-primary focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ExternalIcon className="size-4" />
        </a>
      )}
    </div>
  );
}
