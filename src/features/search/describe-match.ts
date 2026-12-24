import { byPosition } from "@/core/position";
import type { SearchQuery } from "@/core/query";
import type { Column, Row } from "@/core/types";
import { cellText, editText, formatCell, toFiles } from "@/core/values";

const lead = 20;
const maxLength = 80;

/** Shortens text to the part around the match, marking what was cut. */
export function excerpt(text: string, needle: string): string {
  const flat = text.replace(/\s+/g, " ").trim();
  if (flat.length <= maxLength) return flat;
  const at = flat.toLowerCase().indexOf(needle.toLowerCase());
  const start = Math.max(0, Math.min(at - lead, flat.length - maxLength));
  const end = start + maxLength;
  return `${start > 0 ? "…" : ""}${flat.slice(start, end).trim()}${end < flat.length ? "…" : ""}`;
}

/** The text to show for a column that matched, or null when it didn't match. */
function matchIn(column: Column, row: Row, search: SearchQuery): string | null {
  const value = row.values[column.id];
  if (column.type === "select") {
    return typeof value === "string" && search.choices.includes(value)
      ? formatCell(column, value)
      : null;
  }
  if (!search.columns.includes(column.id)) return null;
  const has = (text: string) =>
    text.toLowerCase().includes(search.text.toLowerCase());
  if (column.type === "file") {
    return toFiles(value).find((file) => has(file.name))?.name ?? null;
  }
  // The stored value is what was searched; the formatted one reads better.
  return has(editText(value)) ? formatCell(column, value) : null;
}

/** What to call a found row, and why it was found if its name doesn't say. */
export function describeMatch(
  row: Row,
  tableColumns: Column[],
  search: SearchQuery,
) {
  const columns = tableColumns.toSorted(byPosition);
  const [first] = columns;
  const title = first ? cellText(row, first).replace(/\s+/g, " ").trim() : "";
  let match: { column: string; text: string } | null = null;
  for (const column of columns) {
    const text = matchIn(column, row, search);
    if (text === null) continue;
    if (column !== first) {
      match = { column: column.name, text: excerpt(text, search.text) };
    }
    break;
  }
  return { title: title || "Untitled row", match };
}
