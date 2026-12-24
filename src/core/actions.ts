import type {
  ActionSource,
  ButtonAction,
  CellValue,
  Column,
  Row,
  RowValues,
} from "./types";
import { cellValue, isNumeric, mergeValues, tidy } from "./values";

/** One change to a row, ready for the database. `run_action` applies it. */
export type RowChange = {
  column: string;
  op: "set" | "add";
  value: CellValue;
  /** Refuse the whole action when the result would be negative. */
  floor?: boolean;
};

export type PlannedAction = {
  changes: RowChange[];
  newRow: { tableId: string; values: RowValues } | null;
};

/** Something the person has to fix before the button can run. */
export class ActionError extends Error {
  override name = "ActionError";
}

/** Works out what pressing a button does to this row. */
export function planAction(
  action: ButtonAction,
  row: Row,
  columns: Column[],
  asked: number | null,
  today: string,
): PlannedAction {
  const byId = new Map(columns.map((column) => [column.id, column]));
  const resolve = (source: ActionSource): CellValue => {
    switch (source.from) {
      case "asked":
        if (asked === null) throw new ActionError("Enter a number.");
        return asked;
      case "fixed":
        return source.value;
      case "row":
        return row.id;
      case "today":
        return today;
      case "column": {
        const column = byId.get(source.columnId);
        if (!column) {
          throw new ActionError(
            "This button uses a column that was deleted. Edit the button to fix it.",
          );
        }
        return cellValue(row, column);
      }
    }
  };

  const changes = action.changes.map((change): RowChange => {
    const column = byId.get(change.columnId);
    if (!column) {
      throw new ActionError(
        "This button changes a column that was deleted. Edit the button to fix it.",
      );
    }
    const value = resolve(change.source);
    if (change.op === "set") return { column: column.id, op: "set", value };
    if (typeof value !== "number") {
      throw new ActionError(
        `There is no number to ${change.op === "add" ? "add to" : "subtract from"} ${column.name}.`,
      );
    }
    return {
      column: column.id,
      op: "add",
      value: change.op === "add" ? value : -value,
      ...(change.stopBelowZero && { floor: true }),
    };
  });

  const { newRow } = action;
  if (newRow && newRow.values.some(({ columnId }) => !byId.has(columnId))) {
    throw new ActionError(
      "This button fills in a column that was deleted. Edit the button to fix it.",
    );
  }
  return {
    changes,
    newRow: newRow && {
      tableId: newRow.tableId,
      values: mergeValues(
        {},
        Object.fromEntries(
          newRow.values.map(({ columnId, source }) => [
            columnId,
            resolve(source),
          ]),
        ),
      ),
    },
  };
}

/** Must behave like `run_action` in supabase/migrations. */
export function applyChanges(
  values: RowValues,
  changes: RowChange[],
): RowValues | "below zero" {
  let result = values;
  for (const { column, op, value, floor } of changes) {
    let next = value;
    if (op === "add") {
      const current = result[column];
      next = tidy((typeof current === "number" ? current : 0) + Number(value));
      if (floor && next < 0) return "below zero";
    }
    result = mergeValues(result, { [column]: next });
  }
  return result;
}

/** The changes that put a row back. Numbers others changed since are kept. */
export const undoChanges = (
  changes: RowChange[],
  before: RowValues,
): RowChange[] =>
  changes
    .map(({ column, op, value }): RowChange =>
      op === "add"
        ? { column, op, value: -Number(value) }
        : { column, op, value: before[column] ?? null },
    )
    .reverse();

/** Whether a value from one column can be put into another. */
export function canCopy(from: Column, to: Column): boolean {
  if (from.id === to.id) return true;
  if (isNumeric(to.type))
    return isNumeric(from.type) || from.type === "formula";
  switch (to.type) {
    case "text":
    case "note":
      return ["text", "note", "url"].includes(from.type);
    case "date":
    case "checkbox":
    case "url":
    case "file":
      return from.type === to.type;
    case "link":
      return (
        from.type === "link" && from.options.tableId === to.options.tableId
      );
    default:
      // Each choice column has choices of its own.
      return false;
  }
}
