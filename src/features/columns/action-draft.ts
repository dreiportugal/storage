import { canCopy } from "@/core/actions";
import { byPosition } from "@/core/position";
import {
  isVirtual,
  type ActionSource,
  type ButtonAction,
  type Column,
} from "@/core/types";
import { editText, isNumeric, parseCell } from "@/core/values";

type Change = ButtonAction["changes"][number];

/** A value's origin as a form holds it: a menu choice and any typed text. */
export type SourceDraft = {
  /** "asked", "fixed", "row", "today", "column:<id>", or "" for none. */
  kind: string;
  text: string;
};
export type ChangeDraft = {
  key: string;
  columnId: string;
  op: Change["op"];
  source: SourceDraft;
  stopBelowZero: boolean;
};
export type ActionDraft = {
  asks: boolean;
  question: string;
  changes: ChangeDraft[];
  /** The table that gets a new row, or "". */
  newRowTable: string;
  newRowValues: Record<string, SourceDraft>;
};

export const noSource: SourceDraft = { kind: "", text: "" };

/** Columns a button can fill in. */
export const settable = (columns: Column[], tableId: string) =>
  columns
    .filter(
      (column) =>
        column.tableId === tableId &&
        !isVirtual(column.type) &&
        column.type !== "file",
    )
    .toSorted(byPosition);

/** Where a column's new value can come from, for a button in `tableId`. */
export function sourceChoices(
  target: Column,
  tableId: string,
  columns: Column[],
): { fixed: { value: string; label: string }[]; columns: Column[] } {
  return {
    fixed: [
      ...(isNumeric(target.type)
        ? [{ value: "asked", label: "The number asked for" }]
        : []),
      ...(target.type === "date" ? [{ value: "today", label: "Today" }] : []),
      ...(target.type === "link" && target.options.tableId === tableId
        ? [{ value: "row", label: "This row" }]
        : []),
      { value: "fixed", label: "A fixed value" },
    ],
    columns: columns
      .filter(
        (column) =>
          column.tableId === tableId &&
          column.id !== target.id &&
          canCopy(column, target),
      )
      .toSorted(byPosition),
  };
}

export const newChange = (column: Column): ChangeDraft => ({
  key: crypto.randomUUID(),
  columnId: column.id,
  op: isNumeric(column.type) ? "add" : "set",
  source: { kind: "fixed", text: startText(column) },
  stopBelowZero: false,
});

/** The first option of the menu a fixed value is picked from, if any. */
export const startText = (column: Column) =>
  column.type === "checkbox" ? "true" : "";

/** Links back to the button's own row are filled in; the rest is a choice. */
export const startValues = (
  newRowTable: string,
  tableId: string,
  columns: Column[],
): Record<string, SourceDraft> =>
  Object.fromEntries(
    settable(columns, newRowTable)
      .filter(
        (column) =>
          column.type === "link" && column.options.tableId === tableId,
      )
      .map((column) => [column.id, { kind: "row", text: "" }]),
  );

const toDraft = (source: ActionSource): SourceDraft => ({
  kind: source.from === "column" ? `column:${source.columnId}` : source.from,
  text: source.from === "fixed" ? editText(source.value) : "",
});

export function draftAction(
  action: ButtonAction | undefined,
  tableId: string,
  columns: Column[],
): ActionDraft {
  const [first] = settable(columns, tableId);
  if (!action) {
    return {
      asks: false,
      question: "How many?",
      changes: first ? [newChange(first)] : [],
      newRowTable: "",
      newRowValues: {},
    };
  }
  return {
    asks: action.ask !== null,
    question: action.ask ?? "How many?",
    changes: action.changes.map((change) => ({
      key: crypto.randomUUID(),
      columnId: change.columnId,
      op: change.op,
      source: toDraft(change.source),
      stopBelowZero: change.stopBelowZero ?? false,
    })),
    newRowTable: action.newRow?.tableId ?? "",
    newRowValues: Object.fromEntries(
      (action.newRow?.values ?? []).map(({ columnId, source }) => [
        columnId,
        toDraft(source),
      ]),
    ),
  };
}

export const usesAnswer = (draft: ActionDraft) =>
  [
    ...draft.changes.map((change) => change.source),
    ...Object.values(draft.newRowValues),
  ].some((source) => source.kind === "asked");

class Problem extends Error {}

function readSource(
  target: Column,
  draft: SourceDraft,
  tableId: string,
  columns: Column[],
): ActionSource {
  const choices = sourceChoices(target, tableId, columns);
  const column = choices.columns.find(
    (item) => draft.kind === `column:${item.id}`,
  );
  if (column) return { from: "column", columnId: column.id };
  if (!choices.fixed.some((choice) => choice.value === draft.kind)) {
    throw new Problem(`Choose what to put in ${target.name}.`);
  }
  if (draft.kind !== "fixed") {
    return { from: draft.kind as "asked" | "row" | "today" };
  }
  const parsed = parseCell(target, draft.text);
  if (!parsed.ok) throw new Problem(`${target.name}: ${parsed.message}`);
  // Files are never typed in, so a list can't come back.
  const value = Array.isArray(parsed.value) ? null : parsed.value;
  return { from: "fixed", value };
}

/** Turns the form into the action to store, or says what to fix. */
export function readAction(
  draft: ActionDraft,
  tableId: string,
  columns: Column[],
  tableIds: string[],
): { action: ButtonAction } | { problem: string } {
  try {
    const own = settable(columns, tableId);
    const changes = draft.changes.map((change): Change => {
      const column = own.find((item) => item.id === change.columnId);
      if (!column) throw new Problem("Choose which column to change.");
      const source = readSource(column, change.source, tableId, columns);
      if (change.op === "set" || !isNumeric(column.type)) {
        return { columnId: column.id, op: "set", source };
      }
      if (
        source.from === "fixed" &&
        !(typeof source.value === "number" && source.value > 0)
      ) {
        throw new Problem(
          `Enter a number above zero to ${change.op === "add" ? "add to" : "subtract from"} ${column.name}.`,
        );
      }
      return {
        columnId: column.id,
        op: change.op,
        source,
        ...(change.stopBelowZero && { stopBelowZero: true }),
      };
    });

    let newRow: ButtonAction["newRow"] = null;
    if (draft.newRowTable) {
      if (!tableIds.includes(draft.newRowTable)) {
        throw new Problem("Choose which table gets the new row.");
      }
      newRow = {
        tableId: draft.newRowTable,
        // Going through live columns drops values for deleted ones.
        values: settable(columns, draft.newRowTable).flatMap((column) => {
          const source = draft.newRowValues[column.id];
          return source?.kind
            ? [
                {
                  columnId: column.id,
                  source: readSource(column, source, tableId, columns),
                },
              ]
            : [];
        }),
      };
    }

    if (changes.length === 0 && !newRow) {
      throw new Problem("Add a change, or choose a table to add a row to.");
    }
    const question = draft.question.trim();
    const isUsed = usesAnswer({
      ...draft,
      newRowValues: Object.fromEntries(
        (newRow?.values ?? []).map(({ columnId, source }) => [
          columnId,
          toDraft(source),
        ]),
      ),
    });
    if (isUsed && !(draft.asks && question)) {
      throw new Problem("Write the question that asks for the number.");
    }
    if (draft.asks && !isUsed) {
      throw new Problem(
        "Use the number asked for in one of the columns, or turn the question off.",
      );
    }
    return { action: { ask: draft.asks ? question : null, changes, newRow } };
  } catch (error) {
    if (error instanceof Problem) return { problem: error.message };
    throw error;
  }
}
