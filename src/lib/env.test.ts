import { describe, expect, it } from "vitest";

import { getPublicEnv, getServerEnv, getSupabaseConfig } from "./env";

describe("env", () => {
  it("applies defaults", () => {
    expect(getServerEnv({}).LOG_LEVEL).toBe("info");
    expect(getPublicEnv({}).NEXT_PUBLIC_SITE_URL).toBe("http://localhost:3000");
  });

  it("needs both Supabase variables, and never a secret key", () => {
    const url = "https://example.supabase.co";
    expect(getSupabaseConfig({})).toBeNull();
    expect(getSupabaseConfig({ NEXT_PUBLIC_SUPABASE_URL: "" })).toBeNull();
    expect(() => getSupabaseConfig({ NEXT_PUBLIC_SUPABASE_URL: url })).toThrow(
      /both Supabase variables/,
    );
    const token = (role: string) =>
      `header.${Buffer.from(JSON.stringify({ role })).toString("base64url")}.x`;
    const withKey = (key: string) => () =>
      getSupabaseConfig({
        NEXT_PUBLIC_SUPABASE_URL: url,
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: key,
      });
    expect(withKey("sb_secret_x")).toThrow(/secret key/);
    expect(withKey(token("service_role"))).toThrow(/secret key/);
    expect(withKey(token("anon"))()?.url).toBe(url);
    expect(withKey("sb_publishable_x")()?.url).toBe(url);
  });

  it("names the invalid variable", () => {
    expect(() => getServerEnv({ LOG_LEVEL: "loud" })).toThrow(/LOG_LEVEL/);
    expect(() => getPublicEnv({ NEXT_PUBLIC_SITE_URL: "nope" })).toThrow(
      /NEXT_PUBLIC_SITE_URL/,
    );
  });
});
