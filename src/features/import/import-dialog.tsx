"use client";

import { useRouter } from "next/navigation";
import { useId, useMemo, useState } from "react";
import { toast } from "sonner";

import { UploadIcon } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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
import { byPosition } from "@/core/position";
import {
  binColors,
  columnTypes,
  limits,
  type Column,
  type ColumnType,
  type Table,
} from "@/core/types";
import { formatBytes } from "@/core/values";

import { columnTypeInfo } from "../workspace/column-types";
import {
  useWorkspace,
  type ImportResult,
} from "../workspace/workspace-provider";
import {
  previewImport,
  splitSheet,
  suggestDrafts,
  type Draft,
  type Target,
} from "./plan";
import {
  acceptedFiles,
  ImportFileError,
  readSpreadsheet,
  type Sheet,
} from "./read-file";

const plural = (count: number, one: string) =>
  `${count.toLocaleString()} ${one}${count === 1 ? "" : "s"}`;

/** Imports a spreadsheet into `table`, or into a new table without one. */
export function ImportDialog({
  open,
  onOpenChange,
  table,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  table?: Table;
}) {
  const [running, setRunning] = useState(false);
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!running) onOpenChange(next);
      }}
    >
      <DialogContent
        showCloseButton={!running}
        className="max-h-[calc(100dvh-2rem)] grid-cols-[minmax(0,1fr)] overflow-y-auto sm:max-w-2xl"
      >
        <DialogHeader>
          <DialogTitle className="pr-6 leading-tight">
            {table ? `Import into ${table.name}` : "Import a spreadsheet"}
          </DialogTitle>
          <DialogDescription>
            {table
              ? "Adds the file's rows to this table. Rows you already have stay as they are."
              : "Turns an Excel or CSV file into a new table."}
          </DialogDescription>
        </DialogHeader>
        {/* Unmounts when the dialog closes, so each import starts fresh. */}
        <ImportSteps
          table={table}
          running={running}
          onRunningChange={setRunning}
          onDone={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  );
}

type StepProps = {
  table?: Table;
  running: boolean;
  onRunningChange: (running: boolean) => void;
  onDone: () => void;
};

function ImportSteps(props: StepProps) {
  const id = useId();
  const [file, setFile] = useState<{ name: string; sheets: Sheet[] } | null>(
    null,
  );
  const [sheetIndex, setSheetIndex] = useState(0);
  const [hasHeader, setHasHeader] = useState(true);
  const [tableName, setTableName] = useState("");

  if (!file) {
    return (
      <ChooseFile
        onRead={(name, sheets) => {
          setFile({ name, sheets });
          setTableName(
            name
              .replace(/\.[^.]+$/, "")
              .trim()
              .slice(0, limits.name) || "Imported table",
          );
        }}
      />
    );
  }

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
      <div className="flex items-center gap-3 text-sm">
        <span className="min-w-0 flex-1 truncate font-medium">{file.name}</span>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={props.running}
          onClick={() => {
            setFile(null);
            setSheetIndex(0);
            setHasHeader(true);
          }}
        >
          Choose another file
        </Button>
      </div>
      {file.sheets.length > 1 && (
        <div className="grid gap-2">
          <Label htmlFor={`${id}-sheet`}>Sheet</Label>
          <NativeSelect
            id={`${id}-sheet`}
            value={sheetIndex}
            disabled={props.running}
            onChange={(event) => setSheetIndex(Number(event.target.value))}
          >
            {file.sheets.map((sheet, index) => (
              <option key={index} value={index}>
                {sheet.name} ({plural(sheet.rows.length, "row")})
              </option>
            ))}
          </NativeSelect>
        </div>
      )}
      {!props.table && (
        <div className="grid gap-2">
          <Label htmlFor={`${id}-name`}>Table name</Label>
          <Input
            id={`${id}-name`}
            value={tableName}
            disabled={props.running}
            onChange={(event) => setTableName(event.target.value)}
            maxLength={limits.name}
            autoComplete="off"
            required
          />
        </div>
      )}
      <Label className="flex items-center gap-2 font-normal">
        <Checkbox
          checked={hasHeader}
          disabled={props.running}
          onCheckedChange={(checked) => setHasHeader(checked === true)}
        />
        First row has column names
      </Label>
      <Review
        // Another sheet or header setting means other columns, so start over.
        key={`${sheetIndex}-${hasHeader}`}
        {...props}
        sheet={file.sheets[sheetIndex]!}
        hasHeader={hasHeader}
        tableName={tableName.trim()}
      />
    </div>
  );
}

function ChooseFile({
  onRead,
}: {
  onRead: (name: string, sheets: Sheet[]) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function read(file: File) {
    setBusy(true);
    setProblem(null);
    try {
      onRead(file.name, await readSpreadsheet(file));
    } catch (error) {
      setProblem(
        error instanceof ImportFileError
          ? error.message
          : "This file couldn't be opened. Try again, or choose another one.",
      );
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-3">
      {/* The input covers the whole area, so files can also be dropped on it. */}
      <label className="relative flex flex-col items-center gap-2 rounded-lg border-2 border-dashed border-input px-4 py-10 text-center focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50 hover:border-primary">
        <UploadIcon className="size-7 text-muted-foreground" />
        <span className="font-medium">
          {busy ? "Reading the file" : "Choose a file, or drop it here"}
        </span>
        <span className="text-sm text-muted-foreground">
          Excel (.xlsx) or CSV, up to {formatBytes(limits.importBytes)} and{" "}
          {limits.importRows.toLocaleString()} rows
        </span>
        <input
          type="file"
          aria-label="Spreadsheet file"
          accept={acceptedFiles}
          disabled={busy}
          onChange={(event) => {
            const [file] = event.target.files ?? [];
            // Lets the same file be chosen again after it was fixed.
            event.target.value = "";
            if (file) void read(file);
          }}
          className="absolute inset-0 size-full cursor-pointer opacity-0"
        />
      </label>
      <p role="alert" className="text-sm text-destructive empty:hidden">
        {problem}
      </p>
    </div>
  );
}

/** Columns whose cells can be filled from a spreadsheet. */
const canImport = (type: ColumnType) =>
  !["file", "link", "formula", "button"].includes(type);
const newTypes = columnTypes.filter(canImport);

const encode = (target: Target) =>
  target.kind === "existing"
    ? `existing:${target.columnId}`
    : target.kind === "new"
      ? `new:${target.type}`
      : "skip";

function decode(value: string): Target {
  const [kind, rest = ""] = value.split(":");
  if (kind === "existing") return { kind, columnId: rest };
  if (kind === "new") return { kind, type: rest as ColumnType };
  return { kind: "skip" };
}

function Review({
  table,
  running,
  onRunningChange,
  onDone,
  sheet,
  hasHeader,
  tableName,
}: StepProps & { sheet: Sheet; hasHeader: boolean; tableName: string }) {
  const { tables, columns, importRows } = useWorkspace();
  const router = useRouter();
  const [rowsDone, setRowsDone] = useState(0);
  const [stopped, setStopped] = useState<ImportResult | null>(null);

  // Fixed for this import, so saving new columns doesn't change the preview.
  const [existing] = useState<Column[]>(() =>
    columns
      .filter(
        (column) => column.tableId === table?.id && canImport(column.type),
      )
      .toSorted(byPosition),
  );
  const [currency] = useState(
    () =>
      columns.findLast((column) => column.type === "currency")?.options
        .currency ?? "USD",
  );
  const source = useMemo(
    () => splitSheet(sheet, hasHeader),
    [sheet, hasHeader],
  );
  const [drafts, setDrafts] = useState<Draft[]>(() =>
    suggestDrafts(source, existing),
  );
  const preview = useMemo(
    () => previewImport({ drafts, rows: source.rows, existing, currency }),
    [drafts, source, existing, currency],
  );
  const { plan, rejectedCount, examples } = preview;
  const problem =
    preview.problem ??
    (!table && !tableName ? "Give the new table a name." : null);

  const change = (index: number, patch: Partial<Draft>) =>
    setDrafts((now) =>
      now.map((draft) =>
        draft.index === index ? { ...draft, ...patch } : draft,
      ),
    );

  async function start() {
    if (problem || running) return;
    onRunningChange(true);
    const result = await importRows(
      {
        ...plan,
        table: table ?? {
          name: tableName,
          icon: "box",
          color: binColors[tables.length % binColors.length]!,
        },
      },
      setRowsDone,
    );
    onRunningChange(false);
    if (result.problem) return setStopped(result);
    toast.success(`Imported ${plural(result.rowsDone, "row")}`);
    onDone();
    if (!table && result.table) router.push(`/app/tables/${result.table.id}`);
  }

  if (stopped) {
    return (
      <div className="grid gap-4">
        <div role="alert" className="grid gap-1 text-sm">
          <p className="font-medium text-destructive">
            The import stopped early
          </p>
          <p>
            {stopped.rowsDone === 0
              ? "No rows were added."
              : `${plural(stopped.rowsDone, "row")} of ${plan.rows.length.toLocaleString()} ${stopped.rowsDone === 1 ? "was" : "were"} added before it stopped, and kept.`}{" "}
            {stopped.problem}
          </p>
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onDone}>
            Close
          </Button>
          {!table && stopped.table && (
            <Button
              type="button"
              onClick={() => {
                onDone();
                router.push(`/app/tables/${stopped.table!.id}`);
              }}
            >
              Open the new table
            </Button>
          )}
        </DialogFooter>
      </div>
    );
  }

  return (
    <form
      className="grid grid-cols-[minmax(0,1fr)] gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        void start();
      }}
    >
      <fieldset disabled={running} className="min-w-0">
        <legend className="mb-1 text-sm font-medium">Columns</legend>
        <ul className="divide-y border-y">
          {drafts.map((draft) => (
            <DraftLine
              key={draft.index}
              draft={draft}
              existing={existing}
              onChange={(patch) => change(draft.index, patch)}
            />
          ))}
        </ul>
      </fieldset>

      {problem ? (
        <p role="alert" className="text-sm text-destructive">
          {problem}
        </p>
      ) : (
        <div className="grid gap-1 text-sm">
          <p>{plural(plan.rows.length, "row")} will be added.</p>
          {rejectedCount > 0 && (
            <div className="rounded-md bg-warning-soft px-3 py-2 text-warning">
              <p className="font-medium">
                {plural(rejectedCount, "cell")}{" "}
                {rejectedCount === 1 ? "doesn't" : "don't"} fit{" "}
                {rejectedCount === 1 ? "its" : "their"} column and will be left
                empty
              </p>
              <ul>
                {examples.map((example, index) => (
                  <li key={index} className="truncate">
                    {example.column}, row {example.row}: {example.text}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {running && (
        <div role="status" className="grid gap-1 text-sm">
          <progress
            aria-label="Rows imported"
            max={plan.rows.length}
            value={rowsDone}
            className="w-full accent-primary"
          />
          <span className="tabular-nums">
            {rowsDone.toLocaleString()} of {plan.rows.length.toLocaleString()}{" "}
            rows added. Keep this page open.
          </span>
        </div>
      )}

      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          disabled={running}
          onClick={onDone}
        >
          Cancel
        </Button>
        <Button type="submit" disabled={running || problem !== null}>
          {problem ? "Import" : `Import ${plural(plan.rows.length, "row")}`}
        </Button>
      </DialogFooter>
    </form>
  );
}

function DraftLine({
  draft,
  existing,
  onChange,
}: {
  draft: Draft;
  existing: Column[];
  onChange: (patch: Partial<Draft>) => void;
}) {
  return (
    <li className="grid gap-2 py-3 sm:grid-cols-[minmax(0,1fr)_14rem] sm:items-center sm:gap-4">
      <div className="min-w-0">
        {draft.target.kind === "new" ? (
          <Input
            aria-label={`Name for ${draft.source}`}
            value={draft.name}
            onChange={(event) => onChange({ name: event.target.value })}
            maxLength={limits.name}
            autoComplete="off"
            className="h-8 font-medium"
          />
        ) : (
          <p className="truncate text-sm font-medium">{draft.source}</p>
        )}
        <p className="mt-1 truncate text-xs text-muted-foreground">
          {draft.samples.length > 0
            ? `Such as ${draft.samples.join("; ")}`
            : "Nothing in this column"}
        </p>
      </div>
      <NativeSelect
        aria-label={`Where ${draft.source} goes`}
        value={encode(draft.target)}
        onChange={(event) => onChange({ target: decode(event.target.value) })}
      >
        <option value="skip">Don&apos;t import</option>
        {existing.length > 0 && (
          <optgroup label="Existing columns">
            {existing.map((column) => (
              <option key={column.id} value={`existing:${column.id}`}>
                {column.name}
              </option>
            ))}
          </optgroup>
        )}
        <optgroup label="New column">
          {newTypes.map((type) => (
            <option key={type} value={`new:${type}`}>
              {existing.length > 0 ? "New: " : ""}
              {columnTypeInfo[type].label}
            </option>
          ))}
        </optgroup>
      </NativeSelect>
    </li>
  );
}
