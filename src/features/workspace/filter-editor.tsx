"use client";

import { AddIcon, DeleteIcon } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { canFilter, comparable, needsValue, opsByType } from "@/core/query";
import type { Column, ColumnType, Filter, FilterOp } from "@/core/types";
import { isNumeric, parseNumber } from "@/core/values";
import { LinkPicker } from "@/features/columns/link-picker";

import { DraftInput } from "./draft-input";

const dateOps: Partial<Record<FilterOp, string>> = {
  lt: "is before",
  lte: "is on or before",
  gt: "is after",
  gte: "is on or after",
};
const opLabels: Record<FilterOp, string> = {
  contains: "contains",
  eq: "is",
  neq: "is not",
  lt: "is less than",
  lte: "is at most",
  gt: "is more than",
  gte: "is at least",
  within: "is at most this many days away",
  empty: "is empty",
  filled: "is not empty",
};
const opLabel = (type: ColumnType, op: FilterOp) =>
  (type === "date" && dateOps[op]) || opLabels[op];

export const ColumnOptions = ({ columns }: { columns: Column[] }) =>
  columns.map((column) => (
    <option key={column.id} value={column.id}>
      {column.name}
    </option>
  ));

const startValue = (column: Column): Filter["value"] =>
  column.type === "checkbox"
    ? true
    : column.type === "select"
      ? (column.options.choices?.[0]?.id ?? null)
      : null;

export const startFilter = (column: Column): Filter => ({
  columnId: column.id,
  op: opsByType[column.type][0]!,
  value: startValue(column),
});

/** Edits a list of conditions that all have to match. */
export function FilterEditor({
  columns: allColumns,
  filters,
  onChange,
  addLabel = "Add filter",
}: {
  columns: Column[];
  filters: Filter[];
  onChange: (filters: Filter[]) => void;
  addLabel?: string;
}) {
  const columns = allColumns.filter(canFilter);
  const shown = filters
    .map((filter, index) => ({
      filter,
      index,
      column: columns.find((column) => column.id === filter.columnId),
    }))
    .filter((item) => item.column !== undefined);

  return (
    <div className="grid gap-3">
      {shown.map(({ filter, index, column }) => {
        const change = (next: Filter) =>
          onChange(filters.map((item, at) => (at === index ? next : item)));
        const number = index + 1;
        return (
          <div
            key={index}
            className="grid grid-cols-[1fr_1fr_auto] gap-2 sm:grid-cols-[1fr_1fr_1fr_auto]"
          >
            <NativeSelect
              aria-label={`Column of filter ${number}`}
              value={filter.columnId}
              onChange={(event) =>
                change(
                  startFilter(
                    columns.find((item) => item.id === event.target.value)!,
                  ),
                )
              }
            >
              <ColumnOptions columns={columns} />
            </NativeSelect>
            <NativeSelect
              aria-label={`Condition of filter ${number}`}
              value={filter.op}
              onChange={(event) =>
                change({
                  ...filter,
                  op: event.target.value as FilterOp,
                  otherId: undefined,
                  ...((filter.op === "within") !==
                    (event.target.value === "within") && { value: null }),
                })
              }
            >
              {opsByType[column!.type].map((op) => (
                <option key={op} value={op}>
                  {opLabel(column!.type, op)}
                </option>
              ))}
            </NativeSelect>
            <div className="max-sm:order-last max-sm:col-span-full">
              {needsValue(filter.op) && (
                <FilterValue
                  key={`${filter.columnId}${filter.op === "within"}`}
                  label={`Value of filter ${number}`}
                  column={column!}
                  filter={filter}
                  others={comparable(column!, filter.op, columns)}
                  onChange={(patch) => change({ ...filter, ...patch })}
                />
              )}
            </div>
            <Button
              variant="ghost"
              size="icon"
              aria-label={`Remove filter ${number}`}
              onClick={() => onChange(filters.filter((_, at) => at !== index))}
            >
              <DeleteIcon />
            </Button>
          </div>
        );
      })}
      <Button
        variant="outline"
        size="sm"
        className="justify-self-start"
        disabled={columns.length === 0}
        onClick={() => onChange([...filters, startFilter(columns[0]!)])}
      >
        <AddIcon />
        {addLabel}
      </Button>
    </div>
  );
}

function FilterValue({
  label,
  column,
  filter,
  others,
  onChange,
}: {
  label: string;
  column: Column;
  filter: Filter;
  /** Columns that can be compared with instead of a typed value. */
  others: Column[];
  onChange: (patch: Pick<Filter, "value" | "otherId">) => void;
}) {
  const { value, otherId } = filter;
  if (column.type === "link") {
    return (
      <LinkPicker
        label={label}
        tableId={column.options.tableId}
        value={value === null ? null : String(value)}
        onChange={(id) => onChange({ value: id })}
      />
    );
  }
  if (column.type === "checkbox") {
    return (
      <NativeSelect
        aria-label={label}
        value={String(value === true)}
        onChange={(event) => onChange({ value: event.target.value === "true" })}
      >
        <option value="true">Checked</option>
        <option value="false">Not checked</option>
      </NativeSelect>
    );
  }
  if (column.type === "select") {
    return (
      <NativeSelect
        aria-label={label}
        value={String(value ?? "")}
        onChange={(event) => onChange({ value: event.target.value })}
      >
        {column.options.choices?.map((choice) => (
          <option key={choice.id} value={choice.id}>
            {choice.label}
          </option>
        ))}
      </NativeSelect>
    );
  }
  const numeric = isNumeric(column.type) || filter.op === "within";
  const input = (
    <DraftInput
      aria-label={label}
      type={column.type === "date" && !numeric ? "date" : "text"}
      inputMode={numeric ? "decimal" : undefined}
      value={value === null ? "" : String(value)}
      onCommit={(text) =>
        onChange({ value: numeric ? parseNumber(text) : text.trim() || null })
      }
    />
  );
  if (others.length === 0) return input;
  return (
    <div className="grid gap-2">
      <NativeSelect
        aria-label={`${label}: compare with`}
        value={otherId ?? ""}
        onChange={(event) =>
          onChange({ value: null, otherId: event.target.value || undefined })
        }
      >
        <option value="">{numeric ? "This number" : "This date"}</option>
        <optgroup label="Another column">
          <ColumnOptions columns={others} />
        </optgroup>
      </NativeSelect>
      {!otherId && input}
    </div>
  );
}
