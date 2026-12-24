import {
  limits,
  type CellValue,
  type Column,
  type ColumnType,
  type FileRef,
  type Row,
  type RowValues,
} from "./types";

export type ParseResult =
  { ok: true; value: CellValue } | { ok: false; message: string };

const ok = (value: CellValue): ParseResult => ({ ok: true, value });
const fail = (message: string): ParseResult => ({ ok: false, message });

/**
 * Reads a number the way people type one: "1,250.50", "₱1 250", "-3".
 * Returns null when it isn't clearly a number.
 */
export function parseNumber(input: string): number | null {
  const text = input
    .trim()
    .replace(/^([-+]?)\s*\p{Sc}\s*/u, "$1")
    .replace(/\s*\p{Sc}$/u, "")
    .replace(/[\s\u00a0\u202f]/g, "");
  // Commas are accepted only as thousands separators, never guessed as decimals.
  if (!/^[-+]?(\d+|\d{1,3}(,\d{3})+)?(\.\d+)?$/.test(text)) return null;
  if (!/\d/.test(text)) return null;
  const value = Number(text.replaceAll(",", ""));
  return Number.isFinite(value) && Math.abs(value) <= Number.MAX_SAFE_INTEGER
    ? value
    : null;
}

export function isRealDate(text: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const date = new Date(`${text}T00:00:00Z`);
  return (
    !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === text
  );
}

/** Only http(s) links are stored, so a cell can never run a script. */
function parseUrl(text: string): string | null {
  const candidate = /^[a-z][a-z\d+.-]*:/i.test(text) ? text : `https://${text}`;
  try {
    const url = new URL(candidate);
    const isWeb = url.protocol === "https:" || url.protocol === "http:";
    return isWeb && url.hostname.includes(".") ? url.href : null;
  } catch {
    return null;
  }
}

/** Turns what a person typed into the value stored for that column. */
export function parseCell(
  column: Pick<Column, "type" | "options">,
  input: string | boolean,
): ParseResult {
  if (column.type === "checkbox") return ok(input === true || input === "true");

  const text = String(input).trim();
  if (text === "") return ok(null);

  switch (column.type) {
    case "text":
      return text.length > limits.text
        ? fail(
            `Keep this under ${limits.text} characters, or use a Note column.`,
          )
        : ok(text);
    case "note":
      return text.length > limits.note
        ? fail(`Keep this under ${limits.note} characters.`)
        : ok(text);
    case "number":
    case "currency": {
      const value = parseNumber(text);
      return value === null
        ? fail("Enter a number, such as 1250.50.")
        : ok(value);
    }
    case "date":
      return isRealDate(text) ? ok(text) : fail("Enter a valid date.");
    case "link":
      return ok(text);
    case "formula":
    case "button":
      return fail("This column fills itself in.");
    case "file":
      return fail("Files can't be typed in. Upload them instead.");
    case "select":
      return column.options.choices?.some((choice) => choice.id === text)
        ? ok(text)
        : fail("Pick one of the choices.");
    case "url": {
      const value = parseUrl(text);
      return value === null
        ? fail("Enter a web address, such as example.com.")
        : ok(value);
    }
  }
}

/** The text shown in a cell, and later in exports. */
export function formatCell(
  column: Pick<Column, "type" | "options">,
  value: CellValue | undefined,
  locale?: string,
): string {
  if (column.type === "checkbox") return value === true ? "Yes" : "No";
  if (value === null || value === undefined) return "";
  if (Array.isArray(value)) return value.map((file) => file.name).join(", ");

  switch (column.type) {
    case "number":
      return typeof value === "number"
        ? new Intl.NumberFormat(locale, { maximumFractionDigits: 10 }).format(
            value,
          )
        : String(value);
    case "currency":
      return typeof value === "number"
        ? new Intl.NumberFormat(locale, {
            style: "currency",
            currency: column.options.currency ?? "USD",
          }).format(value)
        : String(value);
    case "date":
      return isRealDate(String(value))
        ? new Intl.DateTimeFormat(locale, {
            dateStyle: "medium",
            timeZone: "UTC",
          }).format(new Date(`${value}T00:00:00Z`))
        : String(value);
    case "select":
      // A removed choice leaves the cell looking empty.
      return (
        column.options.choices?.find((choice) => choice.id === value)?.label ??
        ""
      );
    // Shown through `cellText`, which knows the linked row and the result.
    case "link":
    case "formula":
    case "button":
      return "";
    default:
      return String(value);
  }
}

/** A row's text for any column, including links and formulas. */
export const cellText = (row: Row, column: Column) =>
  row.derived?.[column.id]?.text ?? formatCell(column, row.values[column.id]);

/** A row's value for any column, including formula results. */
export const cellValue = (row: Row, column: Column): CellValue =>
  (column.type === "formula"
    ? row.derived?.[column.id]?.value
    : row.values[column.id]) ?? null;

/** The text an editor starts with: unformatted, so it can be parsed again. */
export function editText(value: CellValue | undefined): string {
  return value === null || value === undefined || Array.isArray(value)
    ? ""
    : String(value);
}

export const toFiles = (value: CellValue | undefined): FileRef[] =>
  Array.isArray(value) ? value : [];

export function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  const isSmall = bytes < 1024 * 1024;
  const amount = bytes / (isSmall ? 1024 : 1024 * 1024);
  return `${amount.toLocaleString(undefined, { maximumFractionDigits: 1 })} ${isSmall ? "KB" : "MB"}`;
}

/** Avoids results such as 0.1 + 0.2 = 0.30000000000000004. */
export const tidy = (value: number) => Number(value.toFixed(10));

export const isNumeric = (type: ColumnType) =>
  type === "number" || type === "currency";

/** Applies a change to a row's values; empty cells are removed, not stored. */
export function mergeValues(values: RowValues, patch: RowValues): RowValues {
  return Object.fromEntries(
    Object.entries({ ...values, ...patch }).filter(
      ([, value]) => value !== null,
    ),
  );
}
