import { expect, it } from "vitest";

import { securityHeaders } from "./security-headers";

const csp = (isDev: boolean, supabaseUrl?: string) =>
  securityHeaders(isDev, supabaseUrl).find(
    (h) => h.key === "Content-Security-Policy",
  )?.value;

it("allows eval in development only", () => {
  expect(csp(true)).toContain("'unsafe-eval'");
  expect(csp(false)).not.toContain("'unsafe-eval'");
});

it("allows connections to the configured Supabase project only", () => {
  expect(csp(false, "https://x.supabase.co/rest")).toContain(
    "connect-src 'self' https://x.supabase.co;",
  );
  expect(csp(false)).toContain("connect-src 'self';");
});
