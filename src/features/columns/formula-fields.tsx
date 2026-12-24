"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";

import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { deriveRows, linkedIds } from "@/core/derive";
import { formulaColumns } from "@/core/formula";
import { byPosition } from "@/core/position";
import { emptyQuery } from "@/core/query";
import {
  limits,
  type Column,
  type ColumnOptions,
  type Row,
} from "@/core/types";
import { useWorkspace } from "@/features/workspace/workspace-provider";

import { readFormula } from "./formula-check";

const examples = [
  ["{A} * {B}", "Multiplies. Also + - and /"],
  ["ROUND({A}, 2)", "Rounds to 2 decimal places"],
  ["SUM({A}, {B})", "Adds up. Also MIN, MAX and ABS"],
  ['IF({A} < 5, "Low", "Fine")', "Picks one of two. Also AND, OR and NOT"],
  ["{Date} - TODAY()", "Days until a date"],
  ['{A} & " " & {B}', "Joins text"],
] as const;

export type FormulaFormat = NonNullable<ColumnOptions["format"]>;

export function FormulaFields({
  tableId,
  column,
  text,
  onTextChange,
  format,
  onFormatChange,
  currency,
}: {
  tableId: string;
  /** The formula column being edited, if it exists already. */
  column?: Column;
  text: string;
  onTextChange: (text: string) => void;
  format: FormulaFormat;
  onFormatChange: (format: FormulaFormat) => void;
  currency: string;
}) {
  const { columns } = useWorkspace();
  const id = useId();
  const area = useRef<HTMLTextAreaElement>(null);
  const available = useMemo(
    () => formulaColumns(tableId, columns.toSorted(byPosition), column?.id),
    [tableId, columns, column?.id],
  );
  const result = readFormula(text, tableId, columns, column?.id);
  const problem = "problem" in result && text.trim() ? result.problem : null;

  function insert(label: string) {
    const [from, to] = area.current
      ? [area.current.selectionStart, area.current.selectionEnd]
      : [text.length, text.length];
    const added = `{${label}}`;
    onTextChange(text.slice(0, from) + added + text.slice(to));
    // After React has put the new text in place.
    requestAnimationFrame(() => {
      area.current?.focus();
      area.current?.setSelectionRange(from + added.length, from + added.length);
    });
  }

  return (
    <div className="grid gap-4">
      <div className="grid gap-2">
        <Label htmlFor={id}>Formula</Label>
        <Textarea
          id={id}
          ref={area}
          rows={3}
          value={text}
          onChange={(event) => onTextChange(event.target.value)}
          maxLength={limits.formula}
          spellCheck={false}
          autoComplete="off"
          placeholder={
            available.length > 1
              ? `{${available[0]!.label}} + {${available[1]!.label}}`
              : undefined
          }
          aria-invalid={problem !== null}
          aria-describedby={`${id}-help`}
        />
        <p
          id={`${id}-help`}
          className="text-xs text-muted-foreground"
          aria-live="polite"
        >
          {problem ? (
            <span className="text-destructive">{problem}</span>
          ) : (
            "Put column names in braces."
          )}
        </p>
        <NativeSelect
          aria-label="Insert a column"
          value=""
          disabled={available.length === 0}
          onChange={(event) => insert(event.target.value)}
        >
          <option value="" disabled>
            {available.length > 0 ? "Insert a column" : "No columns to use yet"}
          </option>
          {available.map((item) => (
            <option key={item.ref} value={item.label}>
              {item.label}
            </option>
          ))}
        </NativeSelect>
        <details className="text-sm">
          <summary className="w-fit cursor-pointer rounded-sm text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring">
            What a formula can do
          </summary>
          <dl className="mt-2 grid gap-2">
            {examples.map(([code, meaning]) => (
              <div key={code}>
                <dt className="font-medium wrap-anywhere">{code}</dt>
                <dd className="text-xs text-muted-foreground">{meaning}</dd>
              </div>
            ))}
          </dl>
        </details>
      </div>
      <div className="grid gap-2">
        <Label htmlFor={`${id}-format`}>Show result as</Label>
        <NativeSelect
          id={`${id}-format`}
          value={format}
          onChange={(event) =>
            onFormatChange(event.target.value as FormulaFormat)
          }
        >
          <option value="number">Number</option>
          <option value="currency">Money</option>
          <option value="percent">Percent</option>
        </NativeSelect>
        <p className="text-xs text-muted-foreground">
          Text, dates and yes or no results are shown as they are.
        </p>
      </div>
      {"formula" in result && (
        <Preview
          tableId={tableId}
          column={{
            id: column?.id ?? "preview",
            tableId,
            name: "",
            type: "formula",
            options: { formula: result.formula, format, currency },
            position: 0,
          }}
        />
      )}
    </div>
  );
}

/** Works the formula out for the table's first row, if there is one. */
function Preview({ tableId, column }: { tableId: string; column: Column }) {
  const { store, columns } = useWorkspace();
  const [sample, setSample] = useState<{
    row: Row;
    linked: ReadonlyMap<string, Row>;
  } | null>(null);

  useEffect(() => {
    let stale = false;
    async function load() {
      const { rows } = await store.queryRows(tableId, emptyQuery, 0, 1);
      const [row] = rows;
      if (!row) return;
      const own = columns.filter((item) => item.tableId === tableId);
      const linked = await Promise.all(
        [...linkedIds(rows, own)].map(([table, ids]) =>
          store.getRows(table, [...ids]),
        ),
      );
      if (stale) return;
      setSample({
        row,
        linked: new Map(linked.flat().map((item) => [item.id, item])),
      });
    }
    // The preview is a convenience, so a failure just leaves it out.
    load().catch(() => {});
    return () => {
      stale = true;
    };
  }, [store, tableId, columns]);

  if (!sample) return null;
  const [row] = deriveRows(
    [sample.row],
    [...columns.filter((item) => item.id !== column.id), column],
    sample.linked,
  );
  return (
    <p className="rounded-md bg-muted px-3 py-2 text-sm" aria-live="polite">
      For your first row:{" "}
      <span className="font-medium tabular-nums">
        {row?.derived?.[column.id]?.text || "empty"}
      </span>
    </p>
  );
}
