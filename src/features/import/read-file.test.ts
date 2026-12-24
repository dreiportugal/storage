// @vitest-environment node
import { createRequire } from "node:module";

import { expect, it } from "vitest";

import { limits } from "@/core/types";

import { readSpreadsheet } from "./read-file";

// fflate comes with the Excel reader; it isn't a dependency of ours.
const { zipSync, strToU8 } = createRequire(
  createRequire(import.meta.url).resolve("read-excel-file/node"),
)("fflate") as {
  zipSync: (files: Record<string, Uint8Array>) => Uint8Array<ArrayBuffer>;
  strToU8: (text: string) => Uint8Array;
};

const file = (name: string, ...parts: BlobPart[]) => new File(parts, name);

function workbook(sheets: Record<string, string>) {
  const names = Object.keys(sheets);
  const xml = '<?xml version="1.0" encoding="UTF-8"?>';
  const main = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
  const rel =
    "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const pkg = "http://schemas.openxmlformats.org/package/2006";
  const files: Record<string, string> = {
    "[Content_Types].xml": `${xml}<Types xmlns="${pkg}/content-types"><Default Extension="xml" ContentType="application/xml"/></Types>`,
    "_rels/.rels": `${xml}<Relationships xmlns="${pkg}/relationships"><Relationship Id="r1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    "xl/workbook.xml": `${xml}<workbook xmlns="${main}" xmlns:r="${rel}"><sheets>${names
      .map(
        (name, i) =>
          `<sheet name="${name}" sheetId="${i + 1}" r:id="s${i + 1}"/>`,
      )
      .join("")}</sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": `${xml}<Relationships xmlns="${pkg}/relationships">${names
      .map(
        (_, i) =>
          `<Relationship Id="s${i + 1}" Type="${rel}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`,
      )
      .join(
        "",
      )}<Relationship Id="st" Type="${rel}/styles" Target="styles.xml"/></Relationships>`,
    "xl/styles.xml": `${xml}<styleSheet xmlns="${main}"><cellStyleXfs count="1"><xf numFmtId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" xfId="0"/><xf numFmtId="14" xfId="0" applyNumberFormat="1"/></cellXfs></styleSheet>`,
  };
  names.forEach((name, i) => {
    files[`xl/worksheets/sheet${i + 1}.xml`] =
      `${xml}<worksheet xmlns="${main}"><sheetData>${sheets[name]}</sheetData></worksheet>`;
  });
  return zipSync(
    Object.fromEntries(
      Object.entries(files).map(([path, text]) => [path, strToU8(text)]),
    ),
  );
}
const text = (ref: string, value: string) =>
  `<c r="${ref}" t="inlineStr"><is><t>${value}</t></is></c>`;

it("reads quoted CSV cells and keeps the file's row numbers", async () => {
  const [sheet] = await readSpreadsheet(
    file(
      "a.csv",
      'Item,Note\r\n"Tape, 5 m","say ""hi""\nnow"\r\n\r\n,\r\nSaw,x',
    ),
  );
  expect(sheet!.rows).toEqual([
    { number: 1, cells: ["Item", "Note"] },
    { number: 2, cells: ["Tape, 5 m", 'say "hi"\nnow'] },
    { number: 5, cells: ["Saw", "x"] },
  ]);
});

it("detects semicolons and reads tab-separated files", async () => {
  const [semicolons] = await readSpreadsheet(file("a.csv", "a;b\n1;2\n3;4"));
  expect(semicolons!.rows[1]!.cells).toEqual(["1", "2"]);
  const [tabs] = await readSpreadsheet(file("a.tsv", "a\tb, c\n1\t2"));
  expect(tabs!.rows[0]!.cells).toEqual(["a", "b, c"]);
});

it("reads UTF-8 with a byte order mark, and older Windows files", async () => {
  const [utf8] = await readSpreadsheet(file("a.csv", "\ufeffName\nPiña ₱"));
  expect(utf8!.rows.map((row) => row.cells[0])).toEqual(["Name", "Piña ₱"]);
  const windows = new Uint8Array([0x50, 0x69, 0xf1, 0x61, 0x0a, 0x80]);
  const [older] = await readSpreadsheet(file("a.csv", windows));
  expect(older!.rows.map((row) => row.cells[0])).toEqual(["Piña", "€"]);
});

it("reads every filled sheet of an Excel file, with real dates", async () => {
  const contents = workbook({
    Stock: `<row r="1">${text("A1", "Item")}${text("B1", "Bought")}</row><row r="3">${text("A3", "Saw")}<c r="B3" s="1"><v>46358</v></c></row>`,
    Blank: "",
    Prices: `<row r="1"><c r="A1"><v>12.5</v></c><c r="B1" t="b"><v>1</v></c></row>`,
  });
  const sheets = await readSpreadsheet(file("a.xlsx", contents));
  expect(sheets.map((sheet) => sheet.name)).toEqual(["Stock", "Prices"]);
  expect(sheets[0]!.rows).toEqual([
    { number: 1, cells: ["Item", "Bought"] },
    { number: 3, cells: ["Saw", new Date("2026-12-02T00:00:00Z")] },
  ]);
  expect(sheets[1]!.rows[0]!.cells).toEqual([12.5, true]);
});

it("explains files it can't import", async () => {
  const reading = (name: string, ...parts: BlobPart[]) =>
    expect(readSpreadsheet(file(name, ...parts))).rejects;
  await reading("old.xls", "x").toThrow(/save it as \.xlsx/);
  await reading("photo.png", "x").toThrow(/Excel \(\.xlsx\) or CSV/);
  await reading("a.csv", " \n\n").toThrow(/empty/);
  await reading("a.csv", "x,".repeat(limits.importColumns) + "x").toThrow(
    /more than 200 columns/,
  );
  await reading("a.xlsx", "not a zip").toThrow(/can't be read/);
  await reading("a.csv", new Uint8Array(limits.importBytes + 1)).toThrow(
    /10 MB/,
  );
});
