import { expect, it } from "vitest";

import { byPosition, stepPosition } from "./position";

const items = [
  { id: "a", position: 1 },
  { id: "b", position: 2 },
  { id: "c", position: 3 },
];
const move = (id: string, step: -1 | 1) => {
  const position = stepPosition(items, id, step);
  return items
    .map((item) =>
      item.id === id && position !== null ? { ...item, position } : item,
    )
    .toSorted(byPosition)
    .map((item) => item.id)
    .join("");
};

it("moves an item one step and stops at the ends", () => {
  expect(move("a", 1)).toBe("bac");
  expect(move("b", 1)).toBe("acb");
  expect(move("c", -1)).toBe("acb");
  expect(move("b", -1)).toBe("bac");
  expect(stepPosition(items, "a", -1)).toBeNull();
  expect(stepPosition(items, "c", 1)).toBeNull();
});
