"use client";

import { AddIcon } from "@/components/icons";
import { toFiles } from "@/core/values";
import { FileImage } from "@/features/files/file-image";

import { FieldList, rowTitle } from "./fields";
import type { LayoutProps } from "./view-props";

const card =
  "flex w-full flex-col rounded-xl border outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function CardsView({
  rows,
  columns,
  allColumns,
  onOpenRow,
  onAddRow,
}: LayoutProps) {
  const titleId = allColumns[0]?.id;
  const fields = columns.filter((column) => column.id !== titleId);
  const fileColumns = columns.filter((column) => column.type === "file");

  return (
    <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,15rem),1fr))] gap-3 p-4 md:px-6">
      {rows.map((row) => {
        const cover = fileColumns
          .flatMap((column) => toFiles(row.values[column.id]))
          .find((file) => file.type.startsWith("image/"));
        return (
          <li key={row.id} className="flex">
            <button
              type="button"
              onClick={() => onOpenRow(row.id)}
              className={`${card} overflow-hidden bg-card text-left shadow-xs transition duration-200 hover:-translate-y-0.5 hover:shadow-md`}
            >
              {cover && (
                <span className="block aspect-[4/3] w-full shrink-0 bg-muted">
                  <FileImage file={cover} className="size-full object-cover" />
                </span>
              )}
              <span className="grid w-full gap-3 p-4">
                <span className="line-clamp-2 font-medium wrap-anywhere">
                  {rowTitle(row, allColumns)}
                </span>
                <FieldList row={row} columns={fields} />
              </span>
            </button>
          </li>
        );
      })}
      <li className="flex">
        <button
          type="button"
          onClick={() => onAddRow()}
          className={`${card} min-h-24 items-center justify-center gap-1 border-dashed border-input text-sm font-medium text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground`}
        >
          <AddIcon className="size-5" />
          Add row
        </button>
      </li>
    </ul>
  );
}
