"use client";

import { useState } from "react";

import { AddIcon, ChevronLeftIcon, ChevronRightIcon } from "@/components/icons";
import { Button } from "@/components/ui/button";
import type { Row } from "@/core/types";
import { cn } from "@/lib/utils";

import {
  addMonths,
  firstWeekday,
  formatDate,
  localToday,
  monthDays,
} from "./calendar-dates";
import { MissingColumn, rowTitle } from "./fields";
import type { LayoutProps } from "./view-props";

/** Rows a day shows before the rest are folded away. */
const perDay = 3;

/** `month` is "YYYY-MM". Rows are already limited to that month. */
export function CalendarView({
  rows,
  allColumns,
  config,
  month,
  onMonthChange,
  onOpenRow,
  onAddRow,
}: LayoutProps & { month: string; onMonthChange: (month: string) => void }) {
  const [unfolded, setUnfolded] = useState<string | null>(null);
  const dateColumn = allColumns.find(
    (column) => column.id === config.dateBy && column.type === "date",
  );
  if (!dateColumn) {
    return (
      <MissingColumn>
        A calendar needs a date column to place rows by. Add one, or pick
        another column for this view.
      </MissingColumn>
    );
  }

  const today = localToday();
  const days = monthDays(month, firstWeekday(navigator.language));
  const byDay = Map.groupBy(rows, (row) =>
    String(row.values[dateColumn.id] ?? ""),
  );
  const busyDays = days.filter(
    (day) => day.startsWith(month) && byDay.has(day),
  );
  const fullDate = (day: string) => formatDate(day, { dateStyle: "full" });

  const rowButton = (row: Row) => (
    <button
      type="button"
      onClick={() => onOpenRow(row.id)}
      className="block w-full truncate rounded-sm bg-secondary px-2 py-1 text-left text-xs font-medium text-secondary-foreground outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring max-md:py-2.5 max-md:text-sm"
    >
      {rowTitle(row, allColumns)}
    </button>
  );
  const addButton = (day: string, className?: string) => (
    <Button
      variant="ghost"
      size="icon-xs"
      aria-label={`Add row on ${fullDate(day)}`}
      className={className}
      onClick={() => onAddRow({ [dateColumn.id]: day })}
    >
      <AddIcon />
    </Button>
  );

  return (
    <div className="px-6 py-4 md:px-10">
      <div className="mb-3 flex items-center gap-1">
        <h2 aria-live="polite" className="mr-auto font-semibold">
          {formatDate(`${month}-01`, { month: "long", year: "numeric" })}
        </h2>
        <Button
          variant="outline"
          size="sm"
          onClick={() => onMonthChange(today.slice(0, 7))}
        >
          Today
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Previous month"
          onClick={() => onMonthChange(addMonths(month, -1))}
        >
          <ChevronLeftIcon />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Next month"
          onClick={() => onMonthChange(addMonths(month, 1))}
        >
          <ChevronRightIcon />
        </Button>
      </div>

      <div className="hidden overflow-hidden rounded-md border md:block">
        <div className="grid grid-cols-7 border-b bg-muted text-xs text-muted-foreground">
          {days.slice(0, 7).map((day) => (
            <div key={day} className="px-2 py-1.5">
              {formatDate(day, { weekday: "short" })}
            </div>
          ))}
        </div>
        <ul className="-mr-px -mb-px grid grid-cols-7">
          {days.map((day) => {
            const items = byDay.get(day) ?? [];
            const shown = unfolded === day ? items : items.slice(0, perDay);
            const inMonth = day.startsWith(month);
            return (
              <li
                key={day}
                className={cn(
                  "group flex min-h-28 min-w-0 flex-col gap-1 border-r border-b p-1.5",
                  !inMonth && "bg-muted/60 text-muted-foreground",
                )}
              >
                <div className="flex h-6 items-center justify-between">
                  <time
                    dateTime={day}
                    aria-label={fullDate(day)}
                    aria-current={day === today ? "date" : undefined}
                    className={cn(
                      "grid h-6 min-w-6 place-items-center rounded-sm px-1 text-xs tabular-nums",
                      day === today &&
                        "bg-primary font-semibold text-primary-foreground",
                    )}
                  >
                    {Number(day.slice(8))}
                  </time>
                  {inMonth &&
                    addButton(
                      day,
                      "opacity-0 group-hover:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100",
                    )}
                </div>
                {shown.map((row) => (
                  <div key={row.id}>{rowButton(row)}</div>
                ))}
                {items.length > perDay && (
                  <button
                    type="button"
                    aria-expanded={unfolded === day}
                    onClick={() => setUnfolded(unfolded === day ? null : day)}
                    className="rounded-sm px-2 text-left text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {unfolded === day
                      ? "Show fewer"
                      : `Show ${items.length - perDay} more`}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      </div>

      <div className="md:hidden">
        {busyDays.length === 0 && (
          <p className="py-4 text-sm text-muted-foreground">
            No rows have a date in this month.
          </p>
        )}
        <ul className="grid gap-4">
          {busyDays.map((day) => (
            <li key={day}>
              <div className="mb-1.5 flex items-center justify-between border-b pb-1">
                <h3
                  className={cn(
                    "text-sm font-medium",
                    day === today && "text-primary",
                  )}
                >
                  {formatDate(day, {
                    weekday: "long",
                    month: "short",
                    day: "numeric",
                  })}
                </h3>
                {addButton(day, "size-9")}
              </div>
              <ul className="grid gap-1.5">
                {byDay.get(day)?.map((row) => (
                  <li key={row.id}>{rowButton(row)}</li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
        <Button
          variant="outline"
          size="sm"
          className="mt-4"
          onClick={() =>
            onAddRow({
              [dateColumn.id]: today.startsWith(month) ? today : `${month}-01`,
            })
          }
        >
          <AddIcon />
          Add row
        </Button>
      </div>
    </div>
  );
}
