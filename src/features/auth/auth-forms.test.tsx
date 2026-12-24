import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const signInWithOAuth = vi.fn();
let search = "";
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(search),
}));
vi.mock("@/data/supabase-client", () => ({
  getSupabase: () => ({ auth: { signInWithOAuth } }),
}));

async function show(form: "LoginForm" | "SignupForm", google: string) {
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_GOOGLE_LOGIN", google);
  const Form = (await import("./auth-forms"))[form];
  render(<Form />);
}
const button = () =>
  screen.queryByRole("button", { name: "Continue with Google" });

beforeEach(() => {
  search = "";
  signInWithOAuth.mockReset().mockResolvedValue({ error: null });
});
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

it("offers Google only when it is turned on", async () => {
  await show("LoginForm", "");
  expect(button()).toBeNull();
  cleanup();
  await show("SignupForm", "true");
  expect(button()).not.toBeNull();
});

it("leaves for Google with an exact return address", async () => {
  search = "next=%2Fapp%2Falerts";
  const cookie = vi.spyOn(document, "cookie", "set");
  await show("LoginForm", "true");
  fireEvent.click(button()!);
  await vi.waitFor(() => expect(signInWithOAuth).toHaveBeenCalledOnce());
  expect(signInWithOAuth.mock.calls[0]![0]).toMatchObject({
    provider: "google",
    options: {
      redirectTo: `${window.location.origin}/auth/callback?flow=google`,
    },
  });
  expect(cookie.mock.calls[0]![0]).toMatch(
    /^login-return=%2Fapp%2Falerts; Path=\/auth\/callback; Max-Age=600; SameSite=Lax/,
  );
});

it("says when Google didn't work", async () => {
  search = "problem=google";
  await show("LoginForm", "true");
  expect(screen.getByRole("alert").textContent).toMatch(
    /weren't logged in with Google/,
  );
});
