"use client";

import { useId, useState } from "react";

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
import { ruleQuery } from "@/core/alerts";
import { byPosition } from "@/core/position";
import { canFilter } from "@/core/query";
import {
  limits,
  type Column,
  type Filter,
  type Rule,
  type Table,
} from "@/core/types";
import { isNumeric } from "@/core/values";
import { FilterEditor, startFilter } from "@/features/workspace/filter-editor";
import { useWorkspace } from "@/features/workspace/workspace-provider";

import { suggestName } from "./describe";

type SaveRule = (
  rule: Rule | null,
  input: Omit<Rule, "id" | "enabled">,
) => Promise<boolean>;

export function RuleDialog({
  open,
  onOpenChange,
  ...form
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Fixes the table; otherwise the person picks one. */
  table?: Table;
  rule?: Rule;
  onSave: SaveRule;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {form.rule ? "Edit alert rule" : "New alert rule"}
          </DialogTitle>
          <DialogDescription>
            You get an alert when a row starts to match every condition.
          </DialogDescription>
        </DialogHeader>
        <RuleForm {...form} onDone={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

/** A first condition to adjust: a number if the table has one. */
function firstFilters(columns: Column[]): Filter[] {
  const usable = columns.filter(canFilter);
  const number = usable.find((column) => isNumeric(column.type));
  if (number) return [{ ...startFilter(number), op: "lte" }];
  return usable[0] ? [startFilter(usable[0])] : [];
}

function RuleForm({
  table: givenTable,
  rule,
  onSave,
  onDone,
}: {
  table?: Table;
  rule?: Rule;
  onSave: SaveRule;
  onDone: () => void;
}) {
  const workspace = useWorkspace();
  const tables = workspace.tables.toSorted(byPosition);
  const columnsOf = (id: string) =>
    workspace.columns
      .filter((column) => column.tableId === id)
      .toSorted(byPosition);

  const id = useId();
  const fixedId = rule?.tableId ?? givenTable?.id;
  const [tableId, setTableId] = useState(
    fixedId ?? (tables.length === 1 ? tables[0]!.id : ""),
  );
  const columns = columnsOf(tableId);
  const exists = (filter: Filter) =>
    columns.some((column) => column.id === filter.columnId);
  const [filters, setFilters] = useState<Filter[]>(() =>
    // Conditions on deleted columns can't be shown, so they are dropped.
    rule ? rule.filters.filter(exists) : firstFilters(columns),
  );
  /** Null while the suggested name is used. */
  const [typedName, setTypedName] = useState<string | null>(rule?.name ?? null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const name = typedName ?? suggestName(filters, columns);

  async function save() {
    const input = { tableId, name: name.trim(), filters };
    if (!tableId) return setProblem("Choose a table.");
    if (filters.length === 0) return setProblem("Add at least one condition.");
    if (!ruleQuery({ ...input, id: "", enabled: true }, columns)) {
      return setProblem(
        "Fill in every condition, or remove the ones you don't need.",
      );
    }
    if (!input.name) return setProblem("Give the rule a name.");
    setProblem(null);
    setBusy(true);
    const saved = await onSave(rule ?? null, input);
    setBusy(false);
    if (saved) onDone();
  }

  if (tables.length === 0) {
    return <p className="text-sm">Create a table first, then come back.</p>;
  }
  return (
    <form
      className="grid gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      {fixedId ? (
        <p className="text-sm">
          Table:{" "}
          <span className="font-medium">
            {tables.find((item) => item.id === fixedId)?.name}
          </span>
        </p>
      ) : (
        <div className="grid gap-2">
          <Label htmlFor={`${id}-table`}>Table</Label>
          <NativeSelect
            id={`${id}-table`}
            value={tableId}
            onChange={(event) => {
              setTableId(event.target.value);
              setFilters(firstFilters(columnsOf(event.target.value)));
              setProblem(null);
            }}
          >
            {!tableId && (
              <option value="" disabled>
                Choose a table
              </option>
            )}
            {tables.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </NativeSelect>
        </div>
      )}
      {tableId && (
        <fieldset
          // Enter would save before the text being typed has been taken in.
          onKeyDown={(event) => {
            if (
              event.key === "Enter" &&
              event.target instanceof HTMLInputElement
            ) {
              event.preventDefault();
            }
          }}
        >
          <legend className="mb-2 text-sm font-medium">
            Alert me when all of these are true
          </legend>
          {columns.some(canFilter) ? (
            <FilterEditor
              columns={columns}
              filters={filters}
              onChange={setFilters}
              addLabel="Add condition"
            />
          ) : (
            <p className="text-sm text-muted-foreground">
              This table has no columns to check yet. Add one first.
            </p>
          )}
          {rule && !rule.filters.every(exists) && (
            <p className="mt-2 text-sm text-muted-foreground">
              A condition was removed because its column was deleted.
            </p>
          )}
        </fieldset>
      )}
      <div className="grid gap-2">
        <Label htmlFor={`${id}-name`}>Name</Label>
        <Input
          id={`${id}-name`}
          value={name}
          onChange={(event) => setTypedName(event.target.value)}
          maxLength={limits.name}
          autoComplete="off"
        />
      </div>
      <p className="text-sm text-muted-foreground">
        Rows that already match are reported once, right after you save.
      </p>
      <p role="alert" className="text-sm text-destructive empty:hidden">
        {problem}
      </p>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={busy}>
          {rule ? "Save changes" : "Create rule"}
        </Button>
      </DialogFooter>
    </form>
  );
}
