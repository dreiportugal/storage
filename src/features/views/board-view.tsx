"use client";

import { useState } from "react";

import { AddIcon } from "@/components/icons";
import { Button } from "@/components/ui/button";
import type { Choice, Row } from "@/core/types";
import { Chip } from "@/features/workspace/cell";
import { cn } from "@/lib/utils";

import { FieldList, MissingColumn, rowTitle } from "./fields";
import type { LayoutProps } from "./view-props";

type Lane = { id: string | null; choice?: Choice; rows: Row[] };

export function BoardView({
  rows,
  columns,
  allColumns,
  config,
  onOpenRow,
  onCommit,
  onAddRow,
}: LayoutProps) {
  const [dragged, setDragged] = useState<Row | null>(null);
  /** Undefined when nothing is being dragged over; null is the last lane. */
  const [target, setTarget] = useState<string | null | undefined>(undefined);

  const group = allColumns.find(
    (column) => column.id === config.groupBy && column.type === "select",
  );
  if (!group) {
    return (
      <MissingColumn>
        A board needs a choice column to group rows by. Add one, or pick another
        column for this view.
      </MissingColumn>
    );
  }

  const choices = group.options.choices ?? [];
  const laneOf = (row: Row) =>
    choices.find((choice) => choice.id === row.values[group.id])?.id ?? null;
  const lanes: Lane[] = [
    ...choices.map((choice) => ({ id: choice.id, choice })),
    { id: null },
  ].map((lane) => ({
    ...lane,
    rows: rows.filter((row) => laneOf(row) === lane.id),
  }));
  const fields = columns.filter(
    (column) => column.id !== allColumns[0]?.id && column.id !== group.id,
  );
  const stopDragging = () => {
    setDragged(null);
    setTarget(undefined);
  };

  return (
    <div className="flex min-h-0 flex-1 items-start gap-3 overflow-x-auto p-4 md:px-6">
      {lanes.map((lane) => {
        const name = lane.choice?.label ?? `No ${group.name}`;
        return (
          <section
            key={lane.id ?? "none"}
            aria-label={name}
            onDragOver={(event) => {
              // Files and text from elsewhere can't be dropped here.
              if (!dragged) return;
              event.preventDefault();
              event.dataTransfer.dropEffect = "move";
              setTarget(lane.id);
            }}
            onDrop={(event) => {
              if (!dragged) return;
              event.preventDefault();
              if (laneOf(dragged) !== lane.id) {
                onCommit(dragged, group.id, lane.id);
              }
              stopDragging();
            }}
            className={cn(
              "flex w-72 shrink-0 flex-col gap-2 rounded-xl bg-muted p-2",
              dragged && target === lane.id && "ring-2 ring-ring",
            )}
          >
            <h2 className="flex items-center gap-2 px-1 py-1 text-sm">
              {lane.choice ? (
                <Chip choice={lane.choice} />
              ) : (
                <span className="truncate font-medium text-muted-foreground">
                  {name}
                </span>
              )}
              <span className="ml-auto text-muted-foreground tabular-nums">
                {lane.rows.length.toLocaleString()}
                <span className="sr-only"> rows</span>
              </span>
            </h2>
            <ul className="grid gap-2">
              {lane.rows.map((row) => (
                <li key={row.id}>
                  <button
                    type="button"
                    draggable
                    onDragStart={(event) => {
                      event.dataTransfer.effectAllowed = "move";
                      // Firefox only starts a drag that carries data.
                      event.dataTransfer.setData(
                        "text/plain",
                        rowTitle(row, allColumns),
                      );
                      setDragged(row);
                    }}
                    onDragEnd={stopDragging}
                    onClick={() => onOpenRow(row.id)}
                    className={cn(
                      "grid w-full gap-2 rounded-lg border bg-card p-3 text-left shadow-xs transition-shadow outline-none hover:shadow-md focus-visible:ring-2 focus-visible:ring-ring",
                      dragged?.id === row.id && "opacity-50",
                    )}
                  >
                    <span className="line-clamp-2 text-sm font-medium wrap-anywhere">
                      {rowTitle(row, allColumns)}
                    </span>
                    <FieldList row={row} columns={fields} />
                  </button>
                </li>
              ))}
            </ul>
            <Button
              variant="ghost"
              size="sm"
              className="justify-start"
              aria-label={`Add row to ${name}`}
              onClick={() =>
                onAddRow(lane.id === null ? undefined : { [group.id]: lane.id })
              }
            >
              <AddIcon />
              Add row
            </Button>
          </section>
        );
      })}
    </div>
  );
}
