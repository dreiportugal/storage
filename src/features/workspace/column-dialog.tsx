"use client";

import { useId, useState } from "react";

import { AddIcon, DeleteIcon } from "@/components/icons";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { formulaColumns, showFormula } from "@/core/formula";
import { byPosition } from "@/core/position";
import {
  binColors,
  limits,
  type Choice,
  type Column,
  type ColumnOptions,
  type ColumnType,
} from "@/core/types";
import { draftAction, readAction } from "@/features/columns/action-draft";
import { ButtonFields } from "@/features/columns/button-fields";
import { readFormula } from "@/features/columns/formula-check";
import {
  FormulaFields,
  type FormulaFormat,
} from "@/features/columns/formula-fields";

import { columnTypeInfo } from "./column-types";
import { useWorkspace } from "./workspace-provider";

/** What a column can hold, everyday types first. */
const typeOrder: ColumnType[] = [
  "text",
  "note",
  "number",
  "currency",
  "date",
  "select",
  "checkbox",
  "file",
  "url",
  "link",
  "formula",
  "button",
];

/** Adds a column to a table, or edits the one given. */
export function ColumnDialog({
  open,
  onOpenChange,
  tableId,
  column,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tableId: string;
  column?: Column;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{column ? "Edit column" : "Add column"}</DialogTitle>
          <DialogDescription>
            {column
              ? `Type: ${columnTypeInfo[column.type].label}. To use another type, add a new column.`
              : "Name it, then choose what it holds. The type can't be changed later."}
          </DialogDescription>
        </DialogHeader>
        <ColumnForm
          tableId={tableId}
          column={column}
          onDone={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  );
}

const newChoice = (index: number): Choice => ({
  id: crypto.randomUUID(),
  label: "",
  color: binColors[index % binColors.length]!,
});

function ColumnForm({
  tableId,
  column,
  onDone,
}: {
  tableId: string;
  column?: Column;
  onDone: () => void;
}) {
  const { tables, columns, createColumn, updateColumn } = useWorkspace();
  const id = useId();
  const [name, setName] = useState(column?.name ?? "");
  const [type, setType] = useState<ColumnType>(column?.type ?? "text");
  // Most people use one currency, so start from the last one they picked.
  const [currency, setCurrency] = useState(
    column?.options.currency ??
      columns.findLast((item) => item.type === "currency")?.options.currency ??
      "USD",
  );
  const [choices, setChoices] = useState<Choice[]>(
    column?.options.choices ?? [newChoice(0), newChoice(1)],
  );
  const linkable = [
    ...tables.filter((table) => table.id !== tableId).toSorted(byPosition),
    ...tables.filter((table) => table.id === tableId),
  ];
  const [linkTo, setLinkTo] = useState(
    column?.options.tableId ?? linkable[0]?.id ?? tableId,
  );
  const [formula, setFormula] = useState(() =>
    showFormula(
      column?.options.formula ?? "",
      formulaColumns(tableId, columns, column?.id),
    ),
  );
  const [format, setFormat] = useState<FormulaFormat>(
    column?.options.format ?? "number",
  );
  const [action, setAction] = useState(() =>
    draftAction(column?.options.action, tableId, columns),
  );
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function readOptions(): { options: ColumnOptions } | { problem: string } {
    switch (type) {
      case "currency":
        return { options: { currency } };
      case "select": {
        const named = choices
          .map((choice) => ({ ...choice, label: choice.label.trim() }))
          .filter((choice) => choice.label);
        const labels = new Set(
          named.map((choice) => choice.label.toLowerCase()),
        );
        if (named.length === 0) return { problem: "Add at least one choice." };
        return labels.size < named.length
          ? { problem: "Two choices have the same name. Rename one of them." }
          : { options: { choices: named } };
      }
      case "link":
        return { options: { tableId: linkTo } };
      case "formula": {
        const read = readFormula(formula, tableId, columns, column?.id);
        if ("problem" in read) return read;
        return {
          options: {
            formula: read.formula,
            format,
            ...(format === "currency" && { currency }),
          },
        };
      }
      case "button": {
        const read = readAction(
          action,
          tableId,
          columns,
          tables.map((table) => table.id),
        );
        return "problem" in read ? read : { options: { action: read.action } };
      }
      default:
        return { options: {} };
    }
  }

  async function save() {
    const trimmed = name.trim();
    if (!trimmed) return;
    const read = readOptions();
    if ("problem" in read) return setProblem(read.problem);
    const { options } = read;
    setProblem(null);
    setBusy(true);
    const saved = column
      ? await updateColumn(column.id, { name: trimmed, options })
      : await createColumn(tableId, { name: trimmed, type, options });
    setBusy(false);
    if (saved) onDone();
  }

  return (
    <form
      className="grid gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <div className="grid gap-2">
        <Label htmlFor={id}>Name</Label>
        <Input
          id={id}
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={limits.name}
          autoComplete="off"
          required
        />
      </div>
      {!column && (
        <fieldset>
          <legend className="mb-2 text-sm font-medium">Type</legend>
          <div className="grid gap-2 min-[25rem]:grid-cols-2">
            {typeOrder.map((option) => {
              const { label, hint, Icon } = columnTypeInfo[option];
              return (
                <label key={option} className="relative cursor-pointer">
                  <input
                    type="radio"
                    name={`${id}-type`}
                    value={option}
                    checked={type === option}
                    onChange={() => {
                      setType(option);
                      setProblem(null);
                    }}
                    className="peer sr-only"
                  />
                  <span className="flex items-center gap-3 rounded-md border px-3 py-2 peer-checked:border-primary peer-checked:ring-1 peer-checked:ring-primary peer-focus-visible:ring-2 peer-focus-visible:ring-ring hover:bg-accent peer-checked:[&_svg]:text-primary">
                    <Icon className="size-5 shrink-0 text-muted-foreground" />
                    <span className="min-w-0">
                      <span className="block text-sm font-medium">{label}</span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {hint}
                      </span>
                    </span>
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>
      )}
      {type === "link" && (
        <div className="grid gap-2">
          <Label htmlFor={`${id}-link`}>Pick rows from</Label>
          <NativeSelect
            id={`${id}-link`}
            value={linkTo}
            disabled={Boolean(column)}
            onChange={(event) => setLinkTo(event.target.value)}
          >
            {!linkable.some((table) => table.id === linkTo) && (
              <option value={linkTo}>Deleted table</option>
            )}
            {linkable.map((table) => (
              <option key={table.id} value={table.id}>
                {table.name}
                {table.id === tableId && " (this table)"}
              </option>
            ))}
          </NativeSelect>
          {column && (
            <p className="text-xs text-muted-foreground">
              The table can&apos;t be changed, because rows already link to it.
            </p>
          )}
        </div>
      )}
      {type === "formula" && (
        <FormulaFields
          tableId={tableId}
          column={column}
          text={formula}
          onTextChange={(text) => {
            setFormula(text);
            setProblem(null);
          }}
          format={format}
          onFormatChange={setFormat}
          currency={currency}
        />
      )}
      {(type === "currency" ||
        (type === "formula" && format === "currency")) && (
        <CurrencyField value={currency} onChange={setCurrency} />
      )}
      {type === "button" && (
        <ButtonFields
          tableId={tableId}
          draft={action}
          onChange={(draft) => {
            setAction(draft);
            setProblem(null);
          }}
        />
      )}
      {type === "select" && (
        <ChoicesField
          choices={choices}
          onChange={setChoices}
          isEditing={Boolean(column)}
        />
      )}
      <p role="alert" className="text-sm text-destructive empty:hidden">
        {problem}
      </p>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={busy || !name.trim()}>
          {column ? "Save changes" : "Add column"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function CurrencyField({
  value,
  onChange,
}: {
  value: string;
  onChange: (currency: string) => void;
}) {
  const id = useId();
  const names = new Intl.DisplayNames(undefined, { type: "currency" });
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>Currency</Label>
      <NativeSelect
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        {Intl.supportedValuesOf("currency").map((code) => (
          <option key={code} value={code}>
            {code} {names.of(code)}
          </option>
        ))}
      </NativeSelect>
    </div>
  );
}

function ChoicesField({
  choices,
  onChange,
  isEditing,
}: {
  choices: Choice[];
  onChange: (choices: Choice[]) => void;
  isEditing: boolean;
}) {
  const change = (id: string, patch: Partial<Choice>) =>
    onChange(
      choices.map((choice) =>
        choice.id === id ? { ...choice, ...patch } : choice,
      ),
    );
  return (
    <fieldset className="grid gap-2">
      <legend className="mb-2 text-sm font-medium">Choices</legend>
      {choices.map((choice, index) => (
        <div key={choice.id} data-bin={choice.color} className="flex gap-2">
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label={`Color of choice ${index + 1}: ${choice.color}. Change it`}
            onClick={() =>
              change(choice.id, {
                color:
                  binColors[
                    (binColors.indexOf(choice.color) + 1) % binColors.length
                  ]!,
              })
            }
          >
            <span className="size-4 rounded-full bg-bin" />
          </Button>
          <Input
            aria-label={`Choice ${index + 1}`}
            value={choice.label}
            onChange={(event) =>
              change(choice.id, { label: event.target.value })
            }
            maxLength={limits.name}
            autoComplete="off"
          />
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={`Remove choice ${index + 1}`}
            onClick={() =>
              onChange(choices.filter((item) => item.id !== choice.id))
            }
          >
            <DeleteIcon />
          </Button>
        </div>
      ))}
      {choices.length < limits.choices && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="justify-self-start"
          onClick={() => onChange([...choices, newChoice(choices.length)])}
        >
          <AddIcon />
          Add choice
        </Button>
      )}
      {isEditing && (
        <p className="text-xs text-muted-foreground">
          If you remove a choice, rows that use it will look empty in this
          column.
        </p>
      )}
    </fieldset>
  );
}
