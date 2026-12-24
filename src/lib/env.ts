import { z } from "zod";

const serverSchema = z.object({
  LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),
});

// An unset Docker build argument arrives as an empty string.
const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess(
    (value) => (value === "" ? undefined : value),
    schema.optional(),
  );

/** Covers today's secret keys and the older service_role tokens. */
function isSecretKey(key: string) {
  if (key.startsWith("sb_secret_")) return true;
  const claims = key.split(".")[1];
  if (!claims) return false;
  try {
    const text = atob(claims.replace(/-/g, "+").replace(/_/g, "/"));
    return JSON.parse(text).role === "service_role";
  } catch {
    return false;
  }
}

const publicSchema = z
  .object({
    NEXT_PUBLIC_SITE_URL: z.url().default("http://localhost:3000"),
    NEXT_PUBLIC_SUPABASE_URL: optional(z.url({ protocol: /^https?$/ })),
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: optional(
      // Everyone can read this value, so refuse the key that skips access rules.
      z.string().refine((key) => !isSecretKey(key), "This is a secret key"),
    ),
    // Shows "Continue with Google". Google must be set up in Supabase first.
    NEXT_PUBLIC_GOOGLE_LOGIN: optional(z.enum(["true", "false"])),
  })
  .refine(
    (env) =>
      Boolean(env.NEXT_PUBLIC_SUPABASE_URL) ===
      Boolean(env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY),
    {
      path: ["NEXT_PUBLIC_SUPABASE_URL"],
      message: "Set both Supabase variables, or neither",
    },
  );

function parse<T extends z.ZodType>(schema: T, values: unknown): z.output<T> {
  const result = schema.safeParse(values);
  if (!result.success) {
    throw new Error(
      `Invalid environment variables:\n${z.prettifyError(result.error)}`,
    );
  }
  return result.data;
}

type Source = Record<string, string | undefined>;

/** Read at runtime, so one build can run in several environments. Server only. */
export function getServerEnv(source: Source = process.env) {
  return parse(serverSchema, source);
}

/** Inlined at build time. Each variable must be referenced literally here. */
export function getPublicEnv(
  source: Source = {
    NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    NEXT_PUBLIC_GOOGLE_LOGIN: process.env.NEXT_PUBLIC_GOOGLE_LOGIN,
  },
) {
  return parse(publicSchema, source);
}

/** Null when no project is set up; the app then saves in the browser. */
export function getSupabaseConfig(source?: Source) {
  const env = getPublicEnv(source);
  return env.NEXT_PUBLIC_SUPABASE_URL &&
    env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
    ? {
        url: env.NEXT_PUBLIC_SUPABASE_URL,
        key: env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
      }
    : null;
}
