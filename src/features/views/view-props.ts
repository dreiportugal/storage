import type { CellValue, Column, Row, RowValues, View } from "@/core/types";

/** What the table page gives every layout except the grid. */
export type LayoutProps = {
  rows: Row[];
  /** Columns this view shows, in order. */
  columns: Column[];
  /** Every column of the table. The first one names a row. */
  allColumns: Column[];
  config: View["config"];
  /** Opens the row's side panel. */
  onOpenRow: (rowId: string) => void;
  onCommit: (row: Row, columnId: string, value: CellValue) => void;
  /** Adds a row with these values and opens it. */
  onAddRow: (values?: RowValues) => void;
};
