import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { Row } from "@/core/types";
import { StoreError } from "@/data/store";

import { SearchDialog } from "./search-dialog";

const searchRows = vi.fn();
const table = {
  id: "t",
  workspaceId: "w",
  name: "Tools",
  icon: "box",
  color: "green",
  position: 1,
};
const workspace = {
  onRowsChanged: () => () => {},
  store: { searchRows },
  workspace: { id: "w", name: "Mine" },
  tables: [table],
  columns: [
    {
      id: "item",
      tableId: "t",
      name: "Item",
      type: "text",
      options: {},
      position: 1,
    },
  ],
};
vi.mock("@/features/workspace/workspace-provider", () => ({
  useWorkspace: () => workspace,
}));
vi.mock("next/link", () => ({
  default: ({
    onNavigate,
    href,
    ...props
  }: React.ComponentProps<"a"> & { onNavigate: () => void }) => (
    <a
      {...props}
      href={href}
      onClick={(event) => {
        event.preventDefault();
        opened(href);
        onNavigate();
      }}
    />
  ),
}));
const opened = vi.fn();
const onOpenChange = vi.fn();

const row = (id: string, item: string, tableId = "t"): Row => ({
  id,
  tableId,
  seq: 1,
  values: { item },
});
const input = () => screen.getByLabelText("Search tables and rows");
const type = (value: string) =>
  fireEvent.change(input(), { target: { value } });
const pause = () => act(() => vi.advanceTimersByTimeAsync(200));

beforeEach(() => {
  vi.useFakeTimers();
  vi.resetAllMocks();
  render(<SearchDialog open onOpenChange={onOpenChange} />);
});
afterEach(() => vi.useRealTimers());

it("drops an answer to text that has since changed", async () => {
  let answerFirst: (rows: Row[]) => void = () => {};
  searchRows
    .mockReturnValueOnce(new Promise((resolve) => (answerFirst = resolve)))
    .mockResolvedValueOnce([row("new", "Hammer")]);
  type("dri");
  await pause();
  type("ham");
  await pause();
  await act(async () => answerFirst([row("old", "Drill")]));

  expect(screen.getByRole("link", { name: /Hammer/ })).toHaveAttribute(
    "href",
    "/app/tables/t?row=new",
  );
  expect(screen.queryByText("Drill")).not.toBeInTheDocument();
});

it("moves with the arrow keys, and Enter opens the first result", async () => {
  searchRows.mockResolvedValue([row("a", "Toolbox"), row("b", "Lost", "gone")]);
  type("tool");
  await pause();
  const links = screen.getAllByRole("link");
  expect(links).toHaveLength(2);
  expect(screen.getByRole("status")).toHaveTextContent("2 results");

  input().focus();
  const press = (key: string) =>
    fireEvent.keyDown(document.activeElement!, { key });
  press("ArrowDown");
  expect(links[0]).toHaveFocus();
  press("ArrowDown");
  press("ArrowDown");
  expect(links[1]).toHaveFocus();
  press("ArrowUp");
  press("ArrowUp");
  expect(input()).toHaveFocus();

  press("Enter");
  expect(opened).toHaveBeenCalledExactlyOnceWith("/app/tables/t");
  expect(onOpenChange).toHaveBeenCalledWith(false);
});

it("doesn't open rows left over from the previous text", async () => {
  searchRows.mockResolvedValue([row("a", "Drill")]);
  type("dr");
  await pause();
  type("dri");
  fireEvent.keyDown(input(), { key: "Enter" });
  expect(opened).not.toHaveBeenCalled();
});

it("says when nothing matches and when searching failed", async () => {
  searchRows.mockResolvedValueOnce([]);
  type("zzz");
  expect(screen.getByRole("status")).toHaveTextContent("Searching");
  await pause();
  expect(screen.getByRole("status")).toHaveTextContent(
    "Nothing matches “zzz”.",
  );

  searchRows.mockRejectedValueOnce(new StoreError("Can't reach the server."));
  type("zzzz");
  await pause();
  expect(screen.getByRole("status")).toHaveTextContent(
    "Can't reach the server.",
  );
});
