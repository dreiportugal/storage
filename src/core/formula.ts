import { addDays, daysBetween, localToday } from "./dates";
import { limits, type Column } from "./types";
import { isRealDate, tidy } from "./values";

/**
 * Formulas such as `{Price} * {Quantity}`. People write column names; ids are
 * stored, so renaming a column doesn't break anything. A formula is only ever
 * read by the small interpreter below, never run as code.
 *
 * Dates are YYYY-MM-DD text: a date plus a number is a date, and a date minus
 * a date is a number of days.
 */
export type FormulaValue = string | number | boolean | null;

type Node =
  | { kind: "value"; value: FormulaValue }
  | { kind: "column"; ref: string }
  | { kind: "call"; name: string; args: Node[] }
  | { kind: "unary"; value: Node }
  | { kind: "binary"; op: string; left: Node; right: Node };

export class FormulaError extends Error {
  override name = "FormulaError";
}

const binding: Record<string, number> = {
  "=": 1,
  "<>": 1,
  "<": 1,
  "<=": 1,
  ">": 1,
  ">=": 1,
  "&": 2,
  "+": 3,
  "-": 3,
  "*": 4,
  "/": 4,
};

/** The number of values each function takes: [fewest, most]. */
const functions: Record<string, [number, number]> = {
  IF: [3, 3],
  ROUND: [1, 2],
  MIN: [1, 50],
  MAX: [1, 50],
  SUM: [1, 50],
  ABS: [1, 1],
  AND: [1, 50],
  OR: [1, 50],
  NOT: [1, 1],
  TODAY: [0, 0],
};
export const formulaFunctions = Object.keys(functions);

const token =
  /\s*(?:(\d+(?:\.\d+)?|\.\d+)|"([^"]*)"|\{([^{}]*)\}|([A-Za-z]+)|(<>|<=|>=|[-+*/&=<>(),]))/y;

function tokenize(text: string) {
  const tokens: { kind: string; text: string }[] = [];
  let at = 0;
  const end = text.trimEnd().length;
  while (at < end) {
    token.lastIndex = at;
    const match = token.exec(text);
    if (!match) {
      throw new FormulaError(
        `Can't read the formula from "${text.slice(at, at + 15).trim()}".`,
      );
    }
    const [, number, string, column, word, symbol] = match;
    if (number !== undefined) tokens.push({ kind: "number", text: number });
    else if (string !== undefined) tokens.push({ kind: "text", text: string });
    else if (column !== undefined) {
      tokens.push({ kind: "column", text: column.trim() });
    } else if (word !== undefined) {
      tokens.push({ kind: "word", text: word.toUpperCase() });
    } else tokens.push({ kind: "symbol", text: symbol! });
    at = token.lastIndex;
  }
  return tokens;
}

export function parseFormula(text: string): Node {
  if (text.length > limits.formula) {
    throw new FormulaError("This formula is too long.");
  }
  const tokens = tokenize(text);
  let at = 0;
  let depth = 0;
  const peek = () => tokens[at];
  const isSymbol = (symbol: string) =>
    peek()?.kind === "symbol" && peek()?.text === symbol;
  const expect = (symbol: string) => {
    if (!isSymbol(symbol)) throw new FormulaError(`A "${symbol}" is missing.`);
    at++;
  };

  function primary(): Node {
    const next = tokens[at++];
    if (!next) throw new FormulaError("The formula isn't finished.");
    switch (next.kind) {
      case "number":
        return { kind: "value", value: Number(next.text) };
      case "text":
        return { kind: "value", value: next.text };
      case "column":
        return { kind: "column", ref: next.text };
      case "word": {
        if (next.text === "TRUE" || next.text === "FALSE") {
          return { kind: "value", value: next.text === "TRUE" };
        }
        const arity = Object.hasOwn(functions, next.text)
          ? functions[next.text]
          : undefined;
        if (!arity) {
          throw new FormulaError(
            `"${next.text}" isn't a function. Put column names in braces, such as {Name}.`,
          );
        }
        expect("(");
        const args: Node[] = [];
        while (!isSymbol(")")) {
          if (args.length > 0) expect(",");
          args.push(expression(0));
        }
        expect(")");
        if (args.length < arity[0] || args.length > arity[1]) {
          throw new FormulaError(
            `${next.text} needs ${arity[0]}${arity[1] > arity[0] ? " or more" : ""} values.`,
          );
        }
        return { kind: "call", name: next.text, args };
      }
    }
    if (next.text === "(") {
      const inner = expression(0);
      expect(")");
      return inner;
    }
    if (next.text === "-") return { kind: "unary", value: expression(5) };
    throw new FormulaError(`"${next.text}" is in the wrong place.`);
  }

  function expression(min: number): Node {
    if (++depth > 100) throw new FormulaError("This formula is too long.");
    let left = primary();
    for (;;) {
      const op = peek();
      const power = op?.kind === "symbol" ? binding[op.text] : undefined;
      if (!op || power === undefined || power <= min) break;
      at++;
      left = { kind: "binary", op: op.text, left, right: expression(power) };
    }
    depth--;
    return left;
  }

  const result = expression(0);
  const extra = peek();
  if (extra) {
    throw new FormulaError(`Something is missing before "${extra.text}".`);
  }
  return result;
}

export function columnRefs(node: Node): string[] {
  switch (node.kind) {
    case "value":
      return [];
    case "column":
      return [node.ref];
    case "unary":
      return columnRefs(node.value);
    case "call":
      return node.args.flatMap(columnRefs);
    case "binary":
      return [...columnRefs(node.left), ...columnRefs(node.right)];
  }
}

const isDate = (value: FormulaValue): value is string =>
  typeof value === "string" && isRealDate(value);

const isBlank = (value: FormulaValue) => value === null || value === "";

function toNumber(value: FormulaValue): number {
  if (typeof value === "number") return value;
  if (typeof value === "boolean") return value ? 1 : 0;
  throw new FormulaError("This only works with numbers.");
}

function arithmetic(op: string, a: FormulaValue, b: FormulaValue) {
  if (op === "+" || op === "-") {
    // A blank counts as nothing added, so partly filled rows still total up.
    if (isBlank(a) && isBlank(b)) return null;
    if (isDate(a) || isDate(b)) {
      if (isBlank(a) || isBlank(b)) return null;
      if (isDate(a) && isDate(b)) {
        if (op === "-") return daysBetween(b, a);
        throw new FormulaError("Two dates can't be added together.");
      }
      if (isDate(a)) {
        const days = Math.trunc(toNumber(b));
        return addDays(a, op === "+" ? days : -days);
      }
      if (op === "+") return addDays(String(b), Math.trunc(toNumber(a)));
    }
    const left = isBlank(a) ? 0 : toNumber(a);
    const right = isBlank(b) ? 0 : toNumber(b);
    return tidy(op === "+" ? left + right : left - right);
  }
  if (isBlank(a) || isBlank(b)) return null;
  if (op === "*") return tidy(toNumber(a) * toNumber(b));
  if (toNumber(b) === 0) throw new FormulaError("Can't divide by zero.");
  return tidy(toNumber(a) / toNumber(b));
}

function compare(op: string, a: FormulaValue, b: FormulaValue): boolean {
  const [x, y] = [isBlank(a) ? null : a, isBlank(b) ? null : b];
  if (op === "=" || op === "<>") {
    const same =
      typeof x === "string" && typeof y === "string"
        ? x.toLowerCase() === y.toLowerCase()
        : x === y;
    return same === (op === "=");
  }
  if (x === null || y === null) return false;
  const order =
    typeof x === "string" && typeof y === "string"
      ? x.localeCompare(y)
      : toNumber(x) - toNumber(y);
  if (op === "<") return order < 0;
  if (op === "<=") return order <= 0;
  return op === ">" ? order > 0 : order >= 0;
}

/** Works out a formula. `read` supplies the value of each column it names. */
export function evaluate(
  node: Node,
  read: (ref: string) => FormulaValue,
): FormulaValue {
  const run = (inner: Node) => evaluate(inner, read);
  switch (node.kind) {
    case "value":
      return node.value;
    case "column":
      return read(node.ref);
    case "unary": {
      const value = run(node.value);
      return isBlank(value) ? null : -toNumber(value);
    }
    case "binary": {
      const [left, right] = [run(node.left), run(node.right)];
      if (node.op === "&") return `${left ?? ""}${right ?? ""}`;
      return ["+", "-", "*", "/"].includes(node.op)
        ? arithmetic(node.op, left, right)
        : compare(node.op, left, right);
    }
    case "call": {
      const { name, args } = node;
      if (name === "TODAY") return localToday();
      // Only the chosen branch is worked out, so IF can guard a division.
      if (name === "IF") return run(run(args[0]!) ? args[1]! : args[2]!);
      const values = args.map(run);
      if (name === "AND") return values.every(Boolean);
      if (name === "OR") return values.some(Boolean);
      if (name === "NOT") return !values[0];
      const filled = values.filter((value) => !isBlank(value));
      if (filled.length === 0) return null;
      if ((name === "MIN" || name === "MAX") && filled.every(isDate)) {
        return filled.toSorted().at(name === "MIN" ? 0 : -1)!;
      }
      const numbers = filled.map(toNumber);
      if (name === "MIN") return Math.min(...numbers);
      if (name === "MAX") return Math.max(...numbers);
      if (name === "SUM") return tidy(numbers.reduce((a, b) => a + b, 0));
      if (name === "ABS") return Math.abs(numbers[0]!);
      if (isBlank(values[0]!)) return null;
      const places = Math.min(10, Math.max(0, Math.trunc(numbers[1] ?? 0)));
      // Shifting the decimal point in text avoids 1.005 rounding down.
      const [digits, power = "0"] = String(Math.abs(numbers[0]!)).split("e");
      const rounded = Math.round(Number(`${digits}e${Number(power) + places}`));
      return tidy(Math.sign(numbers[0]!) * (rounded / 10 ** places));
    }
  }
}

/** A column that can be named in a formula. */
export type FormulaColumn = {
  /** "columnId", or "linkColumnId.columnId" for a linked row's column. */
  ref: string;
  /** What people write between the braces. */
  label: string;
  column: Column;
};

const usable = (column: Column) =>
  !["file", "link", "button"].includes(column.type);

/** Everything a table's formulas can use, its own columns first. */
export function formulaColumns(
  tableId: string,
  columns: Column[],
  /** The formula column being edited; it can't use itself. */
  exceptId?: string,
): FormulaColumn[] {
  const own = columns.filter((column) => column.tableId === tableId);
  return [
    ...own
      .filter((column) => usable(column) && column.id !== exceptId)
      .map((column) => ({ ref: column.id, label: column.name, column })),
    ...own
      .filter((link) => link.type === "link")
      .flatMap((link) =>
        columns
          .filter(
            (column) =>
              column.tableId === link.options.tableId &&
              usable(column) &&
              column.id !== exceptId,
          )
          .map((column) => ({
            ref: `${link.id}.${column.id}`,
            label: `${link.name}.${column.name}`,
            column,
          })),
      ),
  ];
}

const inBraces = /"[^"]*"|\{([^{}]*)\}/g;

/** Turns names into ids. Throws a `FormulaError` that says what to fix. */
export function compileFormula(text: string, available: FormulaColumn[]) {
  const find = (label: string) =>
    available.find((item) => item.label.toLowerCase() === label.toLowerCase());
  const compiled = text.trim().replace(inBraces, (whole, label?: string) => {
    if (label === undefined) return whole;
    const found = find(label.trim());
    if (!found) {
      throw new FormulaError(
        `There is no column called "${label.trim()}" that a formula can use.`,
      );
    }
    return `{${found.ref}}`;
  });
  parseFormula(compiled);
  return compiled;
}

/** Turns ids back into names, for editing. */
export const showFormula = (formula: string, available: FormulaColumn[]) =>
  formula.replace(inBraces, (whole, ref?: string) => {
    if (ref === undefined) return whole;
    const found = available.find((item) => item.ref === ref);
    return `{${found?.label ?? "deleted column"}}`;
  });
