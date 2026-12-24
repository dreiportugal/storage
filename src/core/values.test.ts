import { describe, expect, it } from "vitest";

import { formatCell, mergeValues, parseCell, parseNumber } from "./values";

const column = (
  type: Parameters<typeof parseCell>[0]["type"],
  options: Parameters<typeof parseCell>[0]["options"] = {},
) => ({ type, options });

describe("parseNumber", () => {
  it.each([
    ["12", 12],
    ["1,250.50", 1250.5],
    ["₱1,250", 1250],
    ["-₱3", -3],
    [".5", 0.5],
    ["1 250", 1250],
  ])("reads %s", (text, value) => expect(parseNumber(text)).toBe(value));

  it.each(["abc", "1,5", "12kg", "1.2.3", "-", "1e999", "0x10"])(
    "rejects %s",
    (text) => expect(parseNumber(text)).toBeNull(),
  );
});

describe("parseCell", () => {
  it("treats blank input as empty, and keeps zero", () => {
    expect(parseCell(column("number"), "  ")).toEqual({
      ok: true,
      value: null,
    });
    expect(parseCell(column("number"), "0")).toEqual({ ok: true, value: 0 });
  });

  it("rejects dates that don't exist", () => {
    expect(parseCell(column("date"), "2026-02-30").ok).toBe(false);
    expect(parseCell(column("date"), "2028-02-29").ok).toBe(true);
  });

  it("completes web addresses and refuses scripts", () => {
    expect(parseCell(column("url"), "example.com")).toEqual({
      ok: true,
      value: "https://example.com/",
    });
    expect(parseCell(column("url"), "javascript:alert(1)").ok).toBe(false);
  });

  it("only accepts a select column's own choices", () => {
    const select = column("select", {
      choices: [{ id: "a", label: "New", color: "green" }],
    });
    expect(parseCell(select, "a").ok).toBe(true);
    expect(parseCell(select, "b").ok).toBe(false);
    expect(formatCell(select, "a")).toBe("New");
    expect(formatCell(select, "removed")).toBe("");
  });
});

it("formats by column settings without shifting dates", () => {
  expect(formatCell(column("currency", { currency: "PHP" }), 1250, "en")).toBe(
    "₱1,250.00",
  );
  expect(formatCell(column("date"), "2026-01-01", "en")).toBe("Jan 1, 2026");
});

it("drops emptied cells and keeps the others", () => {
  expect(mergeValues({ a: 1, b: "x" }, { a: null, c: 0 })).toEqual({
    b: "x",
    c: 0,
  });
});
