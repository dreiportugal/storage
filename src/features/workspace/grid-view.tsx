"use client";

import { useEffect, useRef, type KeyboardEvent } from "react";

import {
  AlarmIcon,
  ArrowLeftIcon,
  ArrowRightIcon,
  CopyIcon,
  DeleteIcon,
  EditIcon,
  MoreIcon,
  OpenIcon,
} from "@/components/icons";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { stepPosition } from "@/core/position";
import type { CellValue, Column, Row } from "@/core/types";
import { isNumeric } from "@/core/values";
import { cn } from "@/lib/utils";

import { Cell } from "./cell";
import { columnTypeInfo } from "./column-types";
import { useWorkspace } from "./workspace-provider";

export function GridView({
  rows,
  columns,
  allColumns,
  focusRow,
  onEditColumn,
  onOpenRow,
  onDuplicateRow,
  onDeleteRow,
  onRemind,
  onCommit,
}: {
  rows: Row[];
  columns: Column[];
  allColumns: Column[];
  /** A row that was just added; its first cell takes the focus. */
  focusRow: string | null;
  onEditColumn: (column: Column) => void;
  onOpenRow: (rowId: string) => void;
  onDuplicateRow: (row: Row) => void;
  onDeleteRow: (row: Row) => void;
  onRemind: (row: Row) => void;
  onCommit: (row: Row, columnId: string, value: CellValue) => void;
}) {
  const grid = useRef<HTMLTableElement>(null);
  useEffect(() => {
    if (!focusRow) return;
    grid.current
      ?.querySelector<HTMLElement>(`[data-row="${focusRow}"] [data-cell]`)
      ?.focus();
  }, [focusRow]);

  return (
    <table
      ref={grid}
      onKeyDown={moveWithArrows}
      className="w-max min-w-full border-separate border-spacing-0 text-sm"
    >
      <thead>
        <tr>
          <th className="sticky top-0 z-10 w-12 border-r border-b bg-muted text-muted-foreground">
            <span className="sr-only">Row options</span>
          </th>
          {columns.map((column) => (
            <ColumnHeader
              key={column.id}
              column={column}
              columns={allColumns}
              onEdit={() => onEditColumn(column)}
            />
          ))}
          <th className="sticky top-0 z-10 w-full border-b bg-muted text-muted-foreground">
            <span className="sr-only">Empty space</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row, index) => (
          <tr key={row.id} data-row={row.id} className="group">
            <td className="border-r border-b p-0 text-center transition-colors group-hover:bg-muted/50">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Options for row ${index + 1}`}
                    className="text-muted-foreground"
                  >
                    <MoreIcon />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start">
                  <DropdownMenuItem onSelect={() => onOpenRow(row.id)}>
                    <OpenIcon />
                    Open row
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => onDuplicateRow(row)}>
                    <CopyIcon />
                    Duplicate row
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => onRemind(row)}>
                    <AlarmIcon />
                    Remind me
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    variant="destructive"
                    onSelect={() => onDeleteRow(row)}
                  >
                    <DeleteIcon />
                    Delete row
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </td>
            {columns.map((column) => (
              <td
                key={column.id}
                className="max-w-72 min-w-40 border-r border-b p-0 transition-colors group-hover:bg-muted/50"
              >
                <Cell
                  row={row}
                  column={column}
                  label={`${column.name}, row ${index + 1}`}
                  onCommit={(value) => onCommit(row, column.id, value)}
                />
              </td>
            ))}
            <td className="border-b" />
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Arrow keys move between cells, unless a cell is being edited. */
function moveWithArrows(event: KeyboardEvent<HTMLTableElement>) {
  const steps: Record<string, [number, number]> = {
    ArrowUp: [-1, 0],
    ArrowDown: [1, 0],
    ArrowLeft: [0, -1],
    ArrowRight: [0, 1],
  };
  const step = steps[event.key];
  const cell = (event.target as HTMLElement).closest<HTMLElement>(
    "[data-cell]",
  );
  if (!step || !cell || event.defaultPrevented) return;
  const td = cell.closest("td");
  const tr = td?.closest("tr");
  const body = tr?.parentElement as HTMLTableSectionElement | null | undefined;
  if (!td || !tr || !body) return;
  const next =
    body.rows[tr.sectionRowIndex + step[0]]?.cells[
      td.cellIndex + step[1]
    ]?.querySelector<HTMLElement>("[data-cell]");
  if (!next) return;
  event.preventDefault();
  next.focus();
}

function ColumnHeader({
  column,
  columns,
  onEdit,
}: {
  column: Column;
  columns: Column[];
  onEdit: () => void;
}) {
  const { updateColumn, deleteColumn } = useWorkspace();
  const { Icon, label } = columnTypeInfo[column.type];
  const left = stepPosition(columns, column.id, -1);
  const right = stepPosition(columns, column.id, 1);
  return (
    <th
      scope="col"
      className="sticky top-0 z-10 max-w-72 min-w-40 border-r border-b bg-muted p-0 text-left font-medium text-muted-foreground"
    >
      <DropdownMenu>
        <DropdownMenuTrigger
          title={`${label} column`}
          className={cn(
            "flex h-10 w-full items-center gap-2 px-3 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
            isNumeric(column.type) && "justify-end",
          )}
        >
          <Icon className="size-4 shrink-0" />
          <span className="truncate">{column.name}</span>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          <DropdownMenuItem onSelect={onEdit}>
            <EditIcon />
            Edit column
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={left === null}
            onSelect={() =>
              left !== null && void updateColumn(column.id, { position: left })
            }
          >
            <ArrowLeftIcon />
            Move left
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={right === null}
            onSelect={() =>
              right !== null &&
              void updateColumn(column.id, { position: right })
            }
          >
            <ArrowRightIcon />
            Move right
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            variant="destructive"
            onSelect={() => void deleteColumn(column)}
          >
            <DeleteIcon />
            Delete column
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </th>
  );
}
