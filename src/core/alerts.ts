import { buildQuery, emptyConfig, isActive, type RowQuery } from "./query";
import type { Column, Rule } from "./types";

/**
 * The rows a rule is about, or null when it can't be checked. Dropping a
 * condition whose column was deleted would make the rule match too much.
 */
export function ruleQuery(
  rule: Rule,
  columns: Column[],
  today?: string,
): RowQuery | null {
  const own = columns.filter((column) => column.tableId === rule.tableId);
  if (
    rule.filters.length === 0 ||
    !rule.filters.every((filter) => isActive(filter, own))
  ) {
    return null;
  }
  return buildQuery({ ...emptyConfig, filters: rule.filters }, own, "", today);
}
