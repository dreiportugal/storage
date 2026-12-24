// @vitest-environment node
import { NextRequest } from "next/server";
import { beforeEach, expect, it, vi } from "vitest";

const exchange = vi.fn();
const store = {
  getAll: () => [],
  set: vi.fn(),
  get: vi.fn(),
  delete: vi.fn(),
};
vi.mock("@supabase/ssr", () => ({
  createServerClient: () => ({ auth: { exchangeCodeForSession: exchange } }),
}));
vi.mock("next/headers", () => ({ cookies: async () => store }));
vi.mock("@/lib/env", () => ({
  getSupabaseConfig: () => ({ url: "https://example.supabase.co", key: "k" }),
}));

import { GET } from "./route";

const open = async (query: string) =>
  (
    await GET(new NextRequest(`https://storage.test/auth/callback${query}`))
  ).headers.get("location");

beforeEach(() => {
  exchange.mockReset().mockResolvedValue({ error: null });
  store.delete.mockClear();
  store.get.mockReset();
});

it("returns to the page the person wanted after Google", async () => {
  store.get.mockReturnValue({ value: "/app/alerts?tab=rules" });
  expect(await open("?flow=google&code=x")).toBe(
    "https://storage.test/app/alerts?tab=rules",
  );
  expect(store.delete).toHaveBeenCalledWith({
    name: "login-return",
    path: "/auth/callback",
  });
});

it("never leaves the site, whatever the cookie says", async () => {
  for (const value of ["https://evil.test/app", "//evil.test/app", "/login"]) {
    store.get.mockReturnValue({ value });
    expect(await open("?flow=google&code=x")).toBe("https://storage.test/app");
  }
});

it("explains a cancelled or failed login", async () => {
  expect(await open("?flow=google&error=access_denied")).toBe(
    "https://storage.test/login?problem=google",
  );
  expect(exchange).not.toHaveBeenCalled();
  exchange.mockResolvedValue({ error: new Error("bad code") });
  expect(await open("?flow=google&code=x")).toMatch(/problem=google$/);
  expect(await open("?code=x")).toMatch(/problem=link$/);
});

it("keeps email links working", async () => {
  store.get.mockReturnValue({ value: "/app/alerts" });
  expect(await open("?code=x")).toBe("https://storage.test/app");
  expect(await open("?flow=recovery&code=x")).toBe(
    "https://storage.test/reset-password",
  );
});
