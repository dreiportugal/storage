import {
  columnNames,
  convertCells,
  guessType,
  withChoices,
  type SheetCell,
} from "@/core/import";
import {
  limits,
  type CellValue,
  type Column,
  type ColumnOptions,
  type ColumnType,
  type RowValues,
} from "@/core/types";

import type { ImportPlan } from "../workspace/workspace-provider";
import type { Sheet, SourceRow } from "./read-file";

/** Where a spreadsheet column goes. */
export type Target =
  | { kind: "skip" }
  | { kind: "existing"; columnId: string }
  | { kind: "new"; type: ColumnType };

/** One spreadsheet column, and what the person decided about it. */
export type Draft = {
  /** Its place in the spreadsheet. */
  index: number;
  /** The id a new column gets. */
  id: string;
  /** Its name in the file. */
  source: string;
  /** The name a new column gets. */
  name: string;
  target: Target;
  /** Set when the cells carry a currency symbol. */
  currency?: string;
  samples: string[];
};

export type Rejected = { column: string; row: number; text: string };

export type Preview = {
  plan: Pick<ImportPlan, "newColumns" | "changedColumns" | "rows">;
  rejectedCount: number;
  /** The first few cells that will be left empty. */
  examples: Rejected[];
  problem: string | null;
};

const show = (cell: SheetCell) =>
  cell instanceof Date
    ? Number.isNaN(cell.getTime())
      ? ""
      : cell.toISOString().slice(0, 10)
    : String(cell ?? "").trim();

const cellsAt = (rows: SourceRow[], index: number) =>
  rows.map((row) => row.cells[index] ?? null);

export function splitSheet(sheet: Sheet, hasHeader: boolean) {
  const width = sheet.rows.reduce(
    (most, row) => Math.max(most, row.cells.length),
    0,
  );
  const header = hasHeader ? (sheet.rows[0]?.cells ?? []) : [];
  return {
    header,
    names: columnNames(header, width),
    rows: hasHeader ? sheet.rows.slice(1) : sheet.rows,
  };
}

/** Suggests what to do with every spreadsheet column. */
export function suggestDrafts(
  { header, names, rows }: ReturnType<typeof splitSheet>,
  existing: Column[],
): Draft[] {
  const taken = new Set<string>();
  return names.flatMap((name, index) => {
    const cells = cellsAt(rows, index);
    const samples: string[] = [];
    for (const cell of cells) {
      const text = show(cell);
      if (text && !samples.includes(text)) samples.push(text);
      if (samples.length === 3) break;
    }
    // Spreadsheets often report unused columns to the right of the data.
    if (samples.length === 0 && !show(header[index] ?? null)) return [];

    const guess = guessType(cells);
    const match = existing.find(
      (column) =>
        !taken.has(column.id) &&
        column.name.trim().toLowerCase() === name.toLowerCase(),
    );
    let target: Target = { kind: "new", type: guess.type };
    if (samples.length === 0) target = { kind: "skip" };
    else if (match) {
      taken.add(match.id);
      target = { kind: "existing", columnId: match.id };
    }
    return [
      {
        index,
        id: crypto.randomUUID(),
        source: name,
        name,
        target,
        currency: guess.options.currency,
        samples,
      },
    ];
  });
}

/** Works out exactly what an import would save, without saving anything. */
export function previewImport({
  drafts,
  rows,
  existing,
  currency,
}: {
  drafts: Draft[];
  rows: SourceRow[];
  existing: Column[];
  /** For new money columns whose cells have no currency symbol. */
  currency: string;
}): Preview {
  const newColumns: ImportPlan["newColumns"] = [];
  const changedColumns: ImportPlan["changedColumns"] = [];
  const values: RowValues[] = rows.map(() => ({}));
  const examples: Rejected[] = [];
  let rejectedCount = 0;
  const stop = (problem: string): Preview => ({
    plan: { newColumns: [], changedColumns: [], rows: [] },
    rejectedCount: 0,
    examples: [],
    problem,
  });

  if (rows.length > limits.importRows) {
    return stop(
      `This sheet has ${rows.length.toLocaleString()} rows. The most you can import at once is ${limits.importRows.toLocaleString()}, so split it into smaller files.`,
    );
  }
  const used = new Map<string, string>();
  for (const { target, source, name } of drafts) {
    if (target.kind === "new" && !name.trim()) {
      return stop(`Give the new column for "${source}" a name.`);
    }
    if (target.kind !== "existing") continue;
    const other = used.get(target.columnId);
    if (other !== undefined) {
      const column = existing.find((item) => item.id === target.columnId);
      return stop(
        `"${other}" and "${source}" both go into ${column?.name ?? "the same column"}. Choose another place for one of them.`,
      );
    }
    used.set(target.columnId, source);
  }

  for (const draft of drafts) {
    const { target } = draft;
    if (target.kind === "skip") continue;
    const column =
      target.kind === "existing"
        ? existing.find((item) => item.id === target.columnId)
        : undefined;
    if (target.kind === "existing" && !column) continue;
    const type = target.kind === "new" ? target.type : column!.type;
    let cells = cellsAt(rows, draft.index);
    let options: ColumnOptions = column?.options ?? {};

    if (type === "select") {
      cells = cells.map((cell) => (cell instanceof Date ? show(cell) : cell));
      options = withChoices(options, cells);
    } else if (!column && type === "currency") {
      options = { currency: draft.currency ?? currency };
    }
    const id = column?.id ?? draft.id;
    if (!column) {
      newColumns.push({ id, name: draft.name.trim(), type, options });
    } else if (
      (options.choices?.length ?? 0) > (column.options.choices?.length ?? 0)
    ) {
      changedColumns.push({ id, options });
    }

    const converted = convertCells({ type, options }, cells);
    converted.values.forEach((value: CellValue, index) => {
      if (value !== null) values[index]![id] = value;
    });
    rejectedCount += converted.rejected.length;
    for (const { row, text } of converted.rejected) {
      if (examples.length === 3) break;
      examples.push({
        column: column?.name ?? draft.name.trim(),
        row: rows[row]!.number,
        text,
      });
    }
  }

  const filled = values.filter((row) => Object.keys(row).length > 0);
  const nothingChosen = drafts.every((draft) => draft.target.kind === "skip");
  return {
    plan: { newColumns, changedColumns, rows: filled },
    rejectedCount,
    examples,
    problem: nothingChosen
      ? "Choose where at least one column goes."
      : filled.length === 0
        ? "There are no rows to import with these choices."
        : null,
  };
}
