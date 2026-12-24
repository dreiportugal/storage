import {
  binColors,
  limits,
  type CellValue,
  type Column,
  type ColumnOptions,
  type ColumnType,
} from "./types";
import { parseCell, parseNumber } from "./values";

/** A cell as spreadsheet readers return it. */
export type SheetCell = string | number | boolean | Date | null;
export type DateOrder = "dmy" | "mdy" | null;

type ColumnShape = { type: ColumnType; options: ColumnOptions };

const months = "jan feb mar apr may jun jul aug sep oct nov dec".split(" ");
const currencySymbols: Record<string, string> = {
  "₱": "PHP",
  $: "USD",
  "€": "EUR",
  "£": "GBP",
  "₹": "INR",
  "₩": "KRW",
  "₫": "VND",
  "฿": "THB",
};
const yes = new Set(["true", "yes", "y", "x", "✓"]);
const no = new Set(["false", "no", "n"]);

const isBlank = (cell: SheetCell | undefined) =>
  cell === null || cell === undefined || String(cell).trim() === "";

const pad = (value: number | string) => String(value).padStart(2, "0");

/**
 * Whether dates like 03/04/2026 put the day first. Decided from the whole
 * column; null when nothing in it settles the question.
 */
export function findDateOrder(cells: SheetCell[]): DateOrder {
  let dayFirst = false;
  let monthFirst = false;
  for (const cell of cells) {
    const parts = /^(\d{1,2})[/.-](\d{1,2})[/.-]\d{4}\b/.exec(
      String(cell ?? "").trim(),
    );
    if (Number(parts?.[1]) > 12) dayFirst = true;
    if (Number(parts?.[2]) > 12) monthFirst = true;
  }
  return dayFirst === monthFirst ? null : dayFirst ? "dmy" : "mdy";
}

/** Reads a date as YYYY-MM-DD, or null when it isn't clearly one. */
export function readDate(cell: SheetCell, order: DateOrder): string | null {
  if (cell instanceof Date) {
    return Number.isNaN(cell.getTime())
      ? null
      : cell.toISOString().slice(0, 10);
  }
  const text = String(cell ?? "").trim();
  const iso = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T ].*)?$/.exec(text);
  const numeric = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})(?: .*)?$/.exec(text);
  const dayName = /^(\d{1,2})[ -]([a-z]{3,9})\.?,?[ -](\d{4})$/i.exec(text);
  const nameDay = /^([a-z]{3,9})\.? (\d{1,2}),? (\d{4})$/i.exec(text);
  const month = (name: string) =>
    months.indexOf(name.slice(0, 3).toLowerCase()) + 1;

  let date: string | null = null;
  if (iso) date = `${iso[1]}-${pad(iso[2]!)}-${pad(iso[3]!)}`;
  else if (numeric && order) {
    const [first, second] = [pad(numeric[1]!), pad(numeric[2]!)];
    date =
      order === "dmy"
        ? `${numeric[3]}-${second}-${first}`
        : `${numeric[3]}-${first}-${second}`;
  } else if (dayName) {
    date = `${dayName[3]}-${pad(month(dayName[2]!))}-${pad(dayName[1]!)}`;
  } else if (nameDay) {
    date = `${nameDay[3]}-${pad(month(nameDay[1]!))}-${pad(nameDay[2]!)}`;
  }
  if (!date) return null;
  const parsed = parseCell({ type: "date", options: {} }, date);
  return parsed.ok ? (parsed.value as string) : null;
}

/** Suggests a type for a new column from everything in it. */
export function guessType(cells: SheetCell[]): ColumnShape {
  const filled = cells.filter((cell) => !isBlank(cell));
  const all = (test: (cell: SheetCell) => boolean) =>
    filled.length > 0 && filled.every(test);
  const text = (cell: SheetCell) => String(cell).trim();

  if (
    all(
      (cell) =>
        typeof cell === "boolean" || /^(true|false|yes|no)$/i.test(text(cell)),
    )
  ) {
    return { type: "checkbox", options: {} };
  }
  // Codes such as 00123 lose their zeros as numbers, so they stay text.
  const isCode = (cell: SheetCell) =>
    typeof cell === "string" && /^[+-]?0\d/.test(cell.trim());
  if (
    all(
      (cell) =>
        typeof cell === "number" ||
        (typeof cell === "string" &&
          !isCode(cell) &&
          parseNumber(cell) !== null),
    )
  ) {
    const symbol = filled
      .map((cell) => /\p{Sc}/u.exec(text(cell))?.[0])
      .find(Boolean);
    const currency = symbol && currencySymbols[symbol];
    return currency
      ? { type: "currency", options: { currency } }
      : { type: "number", options: {} };
  }
  const order = findDateOrder(filled);
  if (all((cell) => readDate(cell, order) !== null)) {
    return { type: "date", options: {} };
  }
  if (all((cell) => /^https?:\/\/\S+$/i.test(text(cell)))) {
    return { type: "url", options: {} };
  }
  if (filled.some((cell) => text(cell).length > 200 || /\n/.test(text(cell)))) {
    return { type: "note", options: {} };
  }
  return { type: "text", options: {} };
}

/** A choice column's options, extended with any labels it doesn't have yet. */
export function withChoices(
  options: ColumnOptions,
  cells: SheetCell[],
): ColumnOptions {
  const choices = [...(options.choices ?? [])];
  const known = new Set(choices.map((choice) => choice.label.toLowerCase()));
  for (const cell of cells) {
    if (isBlank(cell)) continue;
    const label = String(cell).trim().slice(0, limits.name);
    if (known.has(label.toLowerCase())) continue;
    if (choices.length >= limits.choices) break;
    known.add(label.toLowerCase());
    choices.push({
      id: crypto.randomUUID(),
      label,
      color: binColors[choices.length % binColors.length]!,
    });
  }
  return { ...options, choices };
}

export type Converted = {
  values: CellValue[];
  /** Cells whose contents don't fit the column's type; imported as empty. */
  rejected: { row: number; text: string }[];
};

/** Converts a spreadsheet column to the values its table column stores. */
export function convertCells(
  column: Pick<Column, "type" | "options">,
  cells: SheetCell[],
): Converted {
  const order = column.type === "date" ? findDateOrder(cells) : null;
  const byLabel = new Map(
    column.options.choices?.map((choice) => [
      choice.label.toLowerCase(),
      choice.id,
    ]),
  );
  const rejected: Converted["rejected"] = [];

  const values = cells.map((cell, row): CellValue => {
    if (isBlank(cell)) return null;
    const text = String(cell).trim();
    let value: CellValue = null;
    switch (column.type) {
      case "date":
        value = readDate(cell, order);
        break;
      case "checkbox":
        value =
          cell === 1 || yes.has(text.toLowerCase())
            ? true
            : cell === 0 || no.has(text.toLowerCase())
              ? false
              : null;
        break;
      case "select":
        value = byLabel.get(text.slice(0, limits.name).toLowerCase()) ?? null;
        break;
      default: {
        const parsed = parseCell(
          column,
          cell instanceof Date ? (readDate(cell, null) ?? "") : text,
        );
        if (parsed.ok) value = parsed.value;
      }
    }
    if (value === null) rejected.push({ row, text });
    return value;
  });
  return { values, rejected };
}

/** Gives every spreadsheet column a usable, distinct name. */
export function columnNames(header: SheetCell[], width: number): string[] {
  const used = new Set<string>();
  return Array.from({ length: width }, (_, index) => {
    const cell = header[index] ?? null;
    const base = isBlank(cell)
      ? `Column ${index + 1}`
      : String(cell)
          .trim()
          .replace(/\s+/g, " ")
          .slice(0, limits.name - 4);
    let name = base;
    for (let n = 2; used.has(name.toLowerCase()); n++) name = `${base} ${n}`;
    used.add(name.toLowerCase());
    return name;
  });
}
