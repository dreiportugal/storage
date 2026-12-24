import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

import type { Column, Row } from "@/core/types";

import { ButtonCell } from "./button-cell";
import { LinkCell } from "./link-cell";

const mocks = vi.hoisted(() => ({
  runButton: vi.fn(),
  queryRows: vi.fn(),
  addRow: vi.fn(),
}));
const items = vi.hoisted(() => ({
  id: "name",
  tableId: "items",
  name: "Item",
  type: "text",
  options: {},
  position: 1,
}));
vi.mock("@/features/workspace/workspace-provider", () => {
  const workspace = {
    store: mocks,
    workspace: { id: "w" },
    tables: [{ id: "items", name: "Items", position: 1 }],
    columns: [items],
    runButton: mocks.runButton,
    adjustRowCount: () => {},
    rowsChanged: () => {},
  };
  return {
    useWorkspace: () => workspace,
    attempt: async (save: () => Promise<unknown>) => {
      await save();
      return true;
    },
  };
});

const row: Row = { id: "r", tableId: "sales", seq: 1, values: {} };
const cell = (column: Partial<Column>) => ({
  row,
  value: undefined,
  onCommit: vi.fn(),
  column: {
    id: "c",
    tableId: "sales",
    name: "Sell",
    position: 1,
    options: {},
    ...column,
  } as Column,
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.addRow.mockResolvedValue({});
});

it("runs a button once, however often it is pressed", async () => {
  let finish: (done: boolean) => void = () => {};
  mocks.runButton.mockReturnValue(
    new Promise<boolean>((resolve) => (finish = resolve)),
  );
  render(<ButtonCell {...cell({ type: "button" })} label="Sell, row 1" />);
  const button = screen.getByRole("button", { name: "Sell, row 1" });
  fireEvent.click(button);
  fireEvent.click(button);
  expect(mocks.runButton).toHaveBeenCalledTimes(1);
  await act(async () => finish(true));
  fireEvent.click(button);
  expect(mocks.runButton).toHaveBeenCalledTimes(2);
  await act(async () => finish(true));
});

it("asks for a number above zero first", async () => {
  mocks.runButton.mockResolvedValue(true);
  const props = cell({
    type: "button",
    options: { action: { ask: "How many?", changes: [], newRow: null } },
  });
  render(<ButtonCell {...props} label="Sell, row 1" />);
  fireEvent.click(screen.getByRole("button", { name: "Sell, row 1" }));
  const input = await screen.findByLabelText("How many?");
  const submit = () =>
    fireEvent.click(screen.getByRole("button", { name: "Sell" }));
  fireEvent.change(input, { target: { value: "0" } });
  submit();
  expect(screen.getByRole("alert")).toBeTruthy();
  expect(mocks.runButton).not.toHaveBeenCalled();
  fireEvent.change(input, { target: { value: "5" } });
  await act(async () => submit());
  expect(mocks.runButton).toHaveBeenCalledWith(row, props.column, 5);
  expect(screen.queryByLabelText("How many?")).toBeNull();
});

it("links a row, and adds one that doesn't exist yet", async () => {
  mocks.queryRows.mockImplementation(async (_table, { search }) => {
    const rows = search
      ? []
      : [{ id: "h", tableId: "items", seq: 1, values: { name: "Hammer" } }];
    return { rows, total: rows.length };
  });
  const props = cell({ type: "link", options: { tableId: "items" } });
  render(<LinkCell {...props} label="Product, row 1" />);
  const trigger = screen.getByRole("button", { name: "Product, row 1: empty" });
  fireEvent.click(trigger);
  fireEvent.click(await screen.findByRole("button", { name: "Hammer" }));
  expect(props.onCommit).toHaveBeenLastCalledWith("h");

  fireEvent.click(trigger);
  const search = await screen.findByLabelText("Search Items");
  fireEvent.change(search, { target: { value: "Drill" } });
  await screen.findByRole("button", { name: "Add “Drill”" });
  await act(async () => {
    fireEvent.keyDown(search, { key: "Enter" });
  });
  const [added] = mocks.addRow.mock.calls[0]!;
  expect(added).toMatchObject({ tableId: "items", values: { name: "Drill" } });
  expect(props.onCommit).toHaveBeenLastCalledWith(added.id);
});
