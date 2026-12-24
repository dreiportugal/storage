"use client";

import { useId } from "react";

import { AddIcon, DeleteIcon } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { byPosition } from "@/core/position";
import { limits, type Column } from "@/core/types";
import { isNumeric } from "@/core/values";
import { useWorkspace } from "@/features/workspace/workspace-provider";

import {
  newChange,
  noSource,
  settable,
  sourceChoices,
  startText,
  startValues,
  type ActionDraft,
  type ChangeDraft,
  type SourceDraft,
} from "./action-draft";
import { LinkPicker } from "./link-picker";

/** Describes, in plain steps, what pressing a button does. */
export function ButtonFields({
  tableId,
  draft,
  onChange,
}: {
  tableId: string;
  draft: ActionDraft;
  onChange: (draft: ActionDraft) => void;
}) {
  const { tables, columns } = useWorkspace();
  const id = useId();
  const own = settable(columns, tableId);
  const target = tables.find((table) => table.id === draft.newRowTable);

  /** Picking the asked number turns the question on. */
  const update = (patch: Partial<ActionDraft>, source?: SourceDraft) =>
    onChange({
      ...draft,
      ...patch,
      ...(source?.kind === "asked" && { asks: true }),
    });

  return (
    <div className="grid gap-5">
      <fieldset className="grid gap-3">
        <legend className="mb-2 text-sm font-medium">
          When it&apos;s pressed
        </legend>
        {draft.changes.map((change, index) => (
          <ChangeFields
            key={change.key}
            number={index + 1}
            tableId={tableId}
            own={own}
            change={change}
            onChange={(next) =>
              update(
                {
                  changes: draft.changes.map((item) =>
                    item.key === change.key ? next : item,
                  ),
                },
                next.source,
              )
            }
            onRemove={() =>
              update({
                changes: draft.changes.filter(
                  (item) => item.key !== change.key,
                ),
              })
            }
          />
        ))}
        {own.length > 0 ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="justify-self-start"
            onClick={() =>
              update({ changes: [...draft.changes, newChange(own[0]!)] })
            }
          >
            <AddIcon />
            Add change
          </Button>
        ) : (
          <p className="text-sm text-muted-foreground">
            This table has no columns a button can change yet.
          </p>
        )}
      </fieldset>

      <div className="grid gap-2">
        <Label htmlFor={`${id}-table`}>Also add a row to</Label>
        <NativeSelect
          id={`${id}-table`}
          value={target?.id ?? ""}
          onChange={(event) =>
            update({
              newRowTable: event.target.value,
              newRowValues: startValues(event.target.value, tableId, columns),
            })
          }
        >
          <option value="">No table</option>
          {tables.toSorted(byPosition).map((table) => (
            <option key={table.id} value={table.id}>
              {table.name}
            </option>
          ))}
        </NativeSelect>
        {target && (
          <div className="mt-1 grid gap-3 border-l-2 pl-3">
            {settable(columns, target.id).map((column) => (
              <div key={column.id} className="grid gap-1.5">
                <span aria-hidden className="truncate text-sm">
                  {column.name}
                </span>
                <SourceFields
                  label={`New row, ${column.name}`}
                  emptyLabel="Leave empty"
                  target={column}
                  tableId={tableId}
                  source={draft.newRowValues[column.id] ?? noSource}
                  onChange={(source) =>
                    update(
                      {
                        newRowValues: {
                          ...draft.newRowValues,
                          [column.id]: source,
                        },
                      },
                      source,
                    )
                  }
                />
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="grid gap-2">
        <div className="flex items-center gap-2 text-sm">
          <Checkbox
            id={`${id}-asks`}
            checked={draft.asks}
            onCheckedChange={(checked) => update({ asks: checked === true })}
          />
          <label htmlFor={`${id}-asks`}>Ask for a number first</label>
        </div>
        {draft.asks && (
          <Input
            aria-label="Question"
            value={draft.question}
            onChange={(event) => update({ question: event.target.value })}
            maxLength={limits.name}
            autoComplete="off"
          />
        )}
      </div>
    </div>
  );
}

function ChangeFields({
  number,
  tableId,
  own,
  change,
  onChange,
  onRemove,
}: {
  number: number;
  tableId: string;
  own: Column[];
  change: ChangeDraft;
  onChange: (change: ChangeDraft) => void;
  onRemove: () => void;
}) {
  const id = useId();
  const column = own.find((item) => item.id === change.columnId);
  const numeric = column !== undefined && isNumeric(column.type);
  return (
    <div className="grid gap-2 rounded-md border p-3">
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] gap-2">
        <NativeSelect
          aria-label={`Change ${number}`}
          value={change.op}
          onChange={(event) =>
            onChange({ ...change, op: event.target.value as ChangeDraft["op"] })
          }
        >
          <option value="set">Set</option>
          {numeric && (
            <>
              <option value="add">Add to</option>
              <option value="subtract">Subtract from</option>
            </>
          )}
        </NativeSelect>
        <NativeSelect
          aria-label={`Column of change ${number}`}
          value={column?.id ?? ""}
          onChange={(event) => {
            const next = own.find((item) => item.id === event.target.value)!;
            onChange({ ...newChange(next), key: change.key });
          }}
        >
          {!column && (
            <option value="" disabled>
              Choose a column
            </option>
          )}
          {own.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </NativeSelect>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={`Remove change ${number}`}
          onClick={onRemove}
        >
          <DeleteIcon />
        </Button>
      </div>
      {column && (
        <SourceFields
          label={`Value of change ${number}`}
          target={column}
          tableId={tableId}
          source={change.source}
          onChange={(source) => onChange({ ...change, source })}
        />
      )}
      {numeric && change.op !== "set" && (
        <div className="flex items-center gap-2 text-sm">
          <Checkbox
            id={`${id}-floor`}
            checked={change.stopBelowZero}
            onCheckedChange={(checked) =>
              onChange({ ...change, stopBelowZero: checked === true })
            }
          />
          <label htmlFor={`${id}-floor`}>Don&apos;t let it go below zero</label>
        </div>
      )}
    </div>
  );
}

function SourceFields({
  label,
  emptyLabel,
  target,
  tableId,
  source,
  onChange,
}: {
  label: string;
  /** Offers no value at all, under this name. */
  emptyLabel?: string;
  target: Column;
  tableId: string;
  source: SourceDraft;
  onChange: (source: SourceDraft) => void;
}) {
  const { columns } = useWorkspace();
  const choices = sourceChoices(target, tableId, columns);
  const isKnown =
    choices.fixed.some((choice) => choice.value === source.kind) ||
    choices.columns.some((column) => source.kind === `column:${column.id}`);
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      <NativeSelect
        aria-label={label}
        value={isKnown ? source.kind : ""}
        onChange={(event) =>
          onChange({ kind: event.target.value, text: startText(target) })
        }
      >
        {emptyLabel ? (
          <option value="">{emptyLabel}</option>
        ) : (
          !isKnown && (
            <option value="" disabled>
              Choose a value
            </option>
          )
        )}
        {choices.fixed.map((choice) => (
          <option key={choice.value} value={choice.value}>
            {choice.label}
          </option>
        ))}
        {choices.columns.length > 0 && (
          <optgroup label="This row's">
            {choices.columns.map((column) => (
              <option key={column.id} value={`column:${column.id}`}>
                {column.name}
              </option>
            ))}
          </optgroup>
        )}
      </NativeSelect>
      {source.kind === "fixed" && (
        <FixedValue
          label={`${label}: fixed value`}
          column={target}
          text={source.text}
          onChange={(text) => onChange({ kind: "fixed", text })}
        />
      )}
    </div>
  );
}

function FixedValue({
  label,
  column,
  text,
  onChange,
}: {
  label: string;
  column: Column;
  text: string;
  onChange: (text: string) => void;
}) {
  switch (column.type) {
    case "link":
      return (
        <LinkPicker
          label={label}
          tableId={column.options.tableId}
          value={text || null}
          onChange={(rowId) => onChange(rowId ?? "")}
        />
      );
    case "checkbox":
    case "select":
      return (
        <NativeSelect
          aria-label={label}
          value={text}
          onChange={(event) => onChange(event.target.value)}
        >
          {column.type === "checkbox" ? (
            <>
              <option value="true">Checked</option>
              <option value="false">Not checked</option>
            </>
          ) : (
            <>
              <option value="">Empty</option>
              {column.options.choices?.map((choice) => (
                <option key={choice.id} value={choice.id}>
                  {choice.label}
                </option>
              ))}
            </>
          )}
        </NativeSelect>
      );
    default:
      return (
        <Input
          aria-label={label}
          type={column.type === "date" ? "date" : "text"}
          inputMode={isNumeric(column.type) ? "decimal" : undefined}
          value={text}
          onChange={(event) => onChange(event.target.value)}
          autoComplete="off"
        />
      );
  }
}
