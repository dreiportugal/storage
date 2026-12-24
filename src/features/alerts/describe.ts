import { nextDue } from "@/core/dates";
import { needsValue } from "@/core/query";
import {
  limits,
  type Column,
  type Filter,
  type FilterOp,
  type Reminder,
  type Repeat,
} from "@/core/types";
import { formatCell } from "@/core/values";

const words: Record<FilterOp, string> = {
  contains: "contains",
  eq: "is",
  neq: "is not",
  lt: "is less than",
  lte: "is at most",
  gt: "is more than",
  gte: "is at least",
  within: "is at most",
  empty: "is empty",
  filled: "is not empty",
};
const dateWords: Partial<Record<FilterOp, string>> = {
  lt: "is before",
  lte: "is on or before",
  gt: "is after",
  gte: "is on or after",
};

function describeFilter(filter: Filter, columns: Column[]): string {
  const find = (id: string | undefined) =>
    columns.find((column) => column.id === id);
  const column = find(filter.columnId);
  if (!column) return "a deleted column";
  const verb =
    (column.type === "date" && dateWords[filter.op]) || words[filter.op];
  if (column.type === "checkbox") {
    return `${column.name} is ${filter.value === true ? "checked" : "not checked"}`;
  }
  if (!needsValue(filter.op)) return `${column.name} ${verb}`;
  if (filter.otherId) {
    const other = find(filter.otherId);
    return `${column.name} ${verb} ${other?.name ?? "a deleted column"}`;
  }
  if (filter.value === null || filter.value === "") {
    return `${column.name} ${verb} …`;
  }
  if (filter.op === "within") {
    const days = Number(filter.value);
    return `${column.name} ${verb} ${days} ${days === 1 ? "day" : "days"} away`;
  }
  // The linked row's name isn't loaded here.
  if (column.type === "link") return `${column.name} ${verb} a chosen row`;
  const value =
    filter.op === "contains"
      ? `"${filter.value}"`
      : formatCell(column, filter.value) || "a deleted choice";
  return `${column.name} ${verb} ${value}`;
}

/** Conditions in plain words, such as "Stock is at most 5 and Due is empty". */
export const describeFilters = (filters: Filter[], columns: Column[]) =>
  filters.map((filter) => describeFilter(filter, columns)).join(" and ");

/** A name for a rule whose person hasn't typed one. */
export function suggestName(filters: Filter[], columns: Column[]) {
  const text = describeFilters(filters, columns);
  return text.length > limits.name
    ? `${text.slice(0, limits.name - 1).trimEnd()}…`
    : text;
}

/** "Hammer, Drill and 3 more" */
export function listNames(names: string[], more: number): string {
  const parts = more > 0 ? [...names, `${more.toLocaleString()} more`] : names;
  if (parts.length < 2) return parts.join("");
  return `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`;
}

export const countRows = (count: number) =>
  `${count.toLocaleString()}${count >= limits.noticeRows ? "+" : ""} ${count === 1 ? "row" : "rows"}`;

export function timeAgo(iso: string, now: number, locale?: string): string {
  const minutes = Math.floor((now - Date.parse(iso)) / 60_000);
  if (minutes < 1) return "Just now";
  const format = new Intl.RelativeTimeFormat(locale, { style: "long" });
  if (minutes < 60) return format.format(-minutes, "minute");
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return format.format(-hours, "hour");
  const days = Math.floor(hours / 24);
  if (days < 7) return format.format(-days, "day");
  return new Date(iso).toLocaleDateString(locale, { dateStyle: "medium" });
}

export const formatMoment = (iso: string, locale?: string) =>
  new Date(iso).toLocaleString(locale, {
    dateStyle: "medium",
    timeStyle: "short",
  });

export const repeatLabels: Record<Repeat, string> = {
  none: "Doesn't repeat",
  daily: "Every day",
  weekly: "Every week",
  monthly: "Every month",
};

const pad = (value: number) => String(value).padStart(2, "0");

/** A moment as the local text that date and time fields use. */
export function toFields(moment: Date) {
  return {
    date: `${moment.getFullYear()}-${pad(moment.getMonth() + 1)}-${pad(moment.getDate())}`,
    time: `${pad(moment.getHours())}:${pad(moment.getMinutes())}`,
  };
}

export const tomorrowMorning = (now = new Date()) =>
  new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 9);

/** Turns the form's fields into when a reminder starts and is next due. */
export function schedule(
  fields: { date: string; time: string; repeat: Repeat },
  existing?: Reminder,
  now = new Date(),
): Pick<Reminder, "startAt" | "dueAt"> | { problem: string } {
  if (existing) {
    const shown = toFields(new Date(existing.dueAt ?? existing.startAt));
    // Keeps the original start, so "the 31st" survives a shorter month.
    if (
      shown.date === fields.date &&
      shown.time === fields.time &&
      existing.repeat === fields.repeat
    ) {
      return { startAt: existing.startAt, dueAt: existing.dueAt };
    }
  }
  // Text without a zone is read as local time.
  const start = new Date(`${fields.date}T${fields.time}`);
  if (Number.isNaN(start.getTime())) {
    return { problem: "Enter a date and a time." };
  }
  const startAt = start.toISOString();
  if (start > now) return { startAt, dueAt: startAt };
  if (fields.repeat === "none") {
    return { problem: "That time has already passed. Pick a later one." };
  }
  return {
    startAt,
    dueAt: nextDue({ startAt, repeat: fields.repeat }, now),
  };
}
