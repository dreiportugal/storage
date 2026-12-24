import type { SheetCell } from "@/core/import";
import { limits } from "@/core/types";
import { formatBytes } from "@/core/values";

/** A row and its number as a spreadsheet app shows it, counted from 1. */
export type SourceRow = { number: number; cells: SheetCell[] };
export type Sheet = { name: string; rows: SourceRow[] };

export const acceptedFiles = ".xlsx,.csv,.tsv,.txt";

/** Its message can be shown to the person. */
export class ImportFileError extends Error {
  override name = "ImportFileError";
}

const isBlank = (cell: SheetCell | undefined) =>
  cell === null || cell === undefined || String(cell).trim() === "";

/** Drops blank rows, but remembers where the others were. */
function toSheet(name: string, data: SheetCell[][]): Sheet {
  return {
    name,
    rows: data
      .map((cells, index) => ({ number: index + 1, cells }))
      .filter((row) => !row.cells.every(isBlank)),
  };
}

/** Excel still saves CSV files in the older Windows encoding. */
function decode(bytes: ArrayBuffer) {
  try {
    // TextDecoder also removes a byte order mark.
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

async function readText(file: File, extension: string): Promise<Sheet[]> {
  const { default: Papa } = await import("papaparse");
  // Blank lines are kept here so that row numbers match the file.
  const { data } = Papa.parse<string[]>(decode(await file.arrayBuffer()), {
    delimiter: extension === "tsv" ? "\t" : "",
    skipEmptyLines: false,
  });
  return [toSheet(file.name, data)];
}

async function readExcel(file: File): Promise<Sheet[]> {
  // The library's browser build starts workers from blob: addresses, which the
  // Content Security Policy blocks. This one runs on the page.
  const { default: readXlsxFile } =
    await import("read-excel-file/universal-single-thread");
  try {
    const sheets = await readXlsxFile(await file.arrayBuffer());
    return sheets.map(({ sheet, data }) => toSheet(sheet, data));
  } catch {
    throw new ImportFileError(
      "This file can't be read. It may be damaged or protected with a password. Open it in Excel, save a new copy, and try that one.",
    );
  }
}

/** Reads the sheets that have something in them. */
export async function readSpreadsheet(file: File): Promise<Sheet[]> {
  const extension = /\.([^.]+)$/.exec(file.name)?.[1]?.toLowerCase() ?? "";
  if (extension === "xls") {
    throw new ImportFileError(
      "This is an older Excel file. Open it in Excel, save it as .xlsx, and import that copy.",
    );
  }
  if (!acceptedFiles.split(",").includes(`.${extension}`)) {
    throw new ImportFileError("Choose an Excel (.xlsx) or CSV file.");
  }
  if (file.size > limits.importBytes) {
    throw new ImportFileError(
      `This file is ${formatBytes(file.size)}. The most you can import at once is ${formatBytes(limits.importBytes)}, so split it into smaller files.`,
    );
  }
  const sheets =
    extension === "xlsx"
      ? await readExcel(file)
      : await readText(file, extension);
  const filled = sheets.filter((sheet) => sheet.rows.length > 0);
  if (filled.length === 0) {
    throw new ImportFileError("This file is empty.");
  }
  if (
    filled.some(({ rows }) =>
      rows.some(({ cells }) => cells.length > limits.importColumns),
    )
  ) {
    throw new ImportFileError(
      `This file has more than ${limits.importColumns} columns. Remove the ones you don't need, then import it again.`,
    );
  }
  return filled;
}
