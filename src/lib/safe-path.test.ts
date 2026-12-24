import { expect, it } from "vitest";

import { safeAppPath } from "./safe-path";

it("keeps app pages and refuses everything else", () => {
  expect(safeAppPath("/app/tables/1?x=2")).toBe("/app/tables/1?x=2");
  for (const bad of [
    null,
    "https://evil.example/app",
    "//evil.example/app",
    "/\\evil.example/app",
    "/application",
    "/app/../login",
    "javascript:alert(1)",
  ]) {
    expect(safeAppPath(bad)).toBe("/app");
  }
});
