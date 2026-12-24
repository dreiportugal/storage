import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { toast } from "sonner";
import { beforeEach, expect, it, vi } from "vitest";

import { limits, type CellValue, type FileRef } from "@/core/types";

import { FileCell } from "./file-cell";

const { saveFile } = vi.hoisted(() => ({ saveFile: vi.fn() }));
vi.mock("@/features/workspace/workspace-provider", () => ({
  attempt: vi.fn(),
  useWorkspace: () => ({
    store: { saveFile, readFile: vi.fn() },
    workspace: { id: "w" },
  }),
}));

const ref = (id: string): FileRef => ({
  id,
  name: `${id}.pdf`,
  size: 10,
  type: "application/pdf",
});
const commit = vi.fn<(value: CellValue) => void>();
const cell = (value: CellValue) => (
  <FileCell value={value} label="Receipts, row 1" onCommit={commit} />
);
const names = (call = 0) =>
  (commit.mock.calls[call]?.[0] as FileRef[] | null)?.map((file) => file.name);
const choose = (...files: File[]) =>
  fireEvent.change(screen.getByLabelText("Upload files to Receipts, row 1"), {
    target: { files },
  });

beforeEach(() => {
  commit.mockReset();
  saveFile.mockReset().mockResolvedValue(undefined);
});

function open(value: CellValue) {
  const view = render(cell(value));
  fireEvent.click(screen.getByRole("button", { name: /^Receipts, row 1/ }));
  return view;
}

it("keeps files that uploaded when others are too large or fail", async () => {
  const error = vi.spyOn(toast, "error");
  const huge = new File(["x"], "huge.mov");
  Object.defineProperty(huge, "size", { value: limits.fileBytes + 1 });
  saveFile.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error());
  open(null);
  choose(huge, new File(["a"], "good.txt"), new File(["b"], "bad.txt"));

  await waitFor(() => expect(commit).toHaveBeenCalledOnce());
  expect(names()).toEqual(["good.txt"]);
  expect(error.mock.calls.map(([text]) => String(text))).toEqual([
    expect.stringContaining("huge.mov is too large"),
    expect.stringContaining("bad.txt:"),
  ]);
});

it("stops at the number of files a cell can hold", async () => {
  const error = vi.spyOn(toast, "error");
  open(Array.from({ length: limits.filesPerCell - 1 }, (_, i) => ref(`f${i}`)));
  choose(new File(["a"], "last.txt"), new File(["b"], "extra.txt"));

  await waitFor(() => expect(commit).toHaveBeenCalledOnce());
  expect(names()).toHaveLength(limits.filesPerCell);
  expect(saveFile).toHaveBeenCalledOnce();
  expect(error).toHaveBeenCalledWith(expect.stringContaining("extra.txt"));
});

it("adds to what the cell holds when the upload finishes", async () => {
  let finish = () => {};
  saveFile.mockReturnValue(new Promise<void>((done) => (finish = done)));
  const { rerender } = open([ref("old")]);
  choose(new File(["a"], "new.txt"));
  rerender(cell([ref("old"), ref("meanwhile")]));
  await act(async () => finish());

  expect(names()).toEqual(["old.pdf", "meanwhile.pdf", "new.txt"]);
});

it("removes a file and puts it back in place on undo", () => {
  const { rerender } = open([ref("a"), ref("b")]);
  fireEvent.click(screen.getByRole("button", { name: "Remove a.pdf" }));
  expect(names()).toEqual(["b.pdf"]);
  rerender(cell([ref("b")]));

  const shown = toast.getHistory().at(-1) as {
    action?: { onClick: () => void };
  };
  act(() => shown.action?.onClick());
  expect(names(1)).toEqual(["a.pdf", "b.pdf"]);
});

it("empties the cell when its last file is removed", () => {
  open([ref("a")]);
  fireEvent.click(screen.getByRole("button", { name: "Remove a.pdf" }));
  expect(commit).toHaveBeenCalledWith(null);
});
