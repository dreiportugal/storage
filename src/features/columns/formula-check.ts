import {
  columnRefs,
  compileFormula,
  FormulaError,
  formulaColumns,
  parseFormula,
} from "@/core/formula";
import type { Column } from "@/core/types";

/** The columns a formula reads: for a linked row's column, that column. */
function reads(formula: string): string[] {
  try {
    return columnRefs(parseFormula(formula)).map((ref) =>
      ref.slice(ref.indexOf(".") + 1),
    );
  } catch {
    return [];
  }
}

/** Whether a formula leads back to its own column through other formulas. */
export function dependsOnItself(
  columnId: string,
  formula: string,
  columns: Column[],
): boolean {
  const byId = new Map(columns.map((column) => [column.id, column]));
  const seen = new Set<string>();
  const waiting = reads(formula);
  for (let next = waiting.pop(); next; next = waiting.pop()) {
    if (next === columnId) return true;
    if (seen.has(next)) continue;
    seen.add(next);
    waiting.push(...reads(byId.get(next)?.options.formula ?? ""));
  }
  return false;
}

/** Turns what was typed into the formula to store, or says what to fix. */
export function readFormula(
  text: string,
  tableId: string,
  columns: Column[],
  columnId?: string,
): { formula: string } | { problem: string } {
  if (!text.trim()) return { problem: "Write a formula." };
  try {
    const formula = compileFormula(
      text,
      formulaColumns(tableId, columns, columnId),
    );
    if (columnId && dependsOnItself(columnId, formula, columns)) {
      return {
        problem:
          "This formula uses a column that is worked out from this one. Take one of them out.",
      };
    }
    return { formula };
  } catch (error) {
    if (error instanceof FormulaError) return { problem: error.message };
    throw error;
  }
}
