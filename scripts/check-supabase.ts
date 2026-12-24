/**
 * Checks that the project in .env.local is reachable, has this app's tables,
 * and shows nothing to people who aren't logged in. Run: pnpm supabase:check
 * It uses the public key only, creates nothing and changes nothing.
 */
import { readdirSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

import { getPublicEnv, getSupabaseConfig } from "../src/lib/env.ts";

type Result = { ok: boolean; text: string };
const good = (text: string): Result => ({ ok: true, text });
const bad = (text: string): Result => ({ ok: false, text });

const pushFirst = "Run: pnpm supabase db push --remote";
const migrations = new URL("../supabase/migrations/", import.meta.url);

/** Every table the migrations create, so a new one is never forgotten. */
export function appTables() {
  return readdirSync(migrations)
    .filter((name) => name.endsWith(".sql"))
    .flatMap((name) => [
      ...readFileSync(new URL(name, migrations), "utf8").matchAll(
        /create table public\.(\w+)/g,
      ),
    ])
    .map((match) => match[1]!);
}

export async function checkSupabase(
  { url, key, google }: { url: string; key: string; google?: boolean },
  request: typeof fetch = fetch,
): Promise<Result[]> {
  const call = async (path: string, body?: object) => {
    const response = await request(new URL(path, url), {
      method: body ? "POST" : "GET",
      headers: { apikey: key, "Content-Type": "application/json" },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
    const text = await response.text();
    let data: Record<string, unknown> = {};
    try {
      data = JSON.parse(text) ?? {};
    } catch {
      // An error page instead of an answer; the status says enough.
    }
    return { status: response.status, ok: response.ok, data };
  };

  let settings;
  try {
    settings = await call("/auth/v1/settings");
  } catch {
    return [bad(`Can't reach ${new URL(url).host}. Check the project URL.`)];
  }
  if (settings.status === 401 || settings.status === 403) {
    return [
      bad("The project refused the key. Copy the publishable key again."),
    ];
  }
  if (!settings.ok) {
    return [
      bad(
        `The project answered with error ${settings.status}. It may be paused or still starting.`,
      ),
    ];
  }

  const results = [good("The project answers and accepts the key")];
  results.push(
    settings.data.mailer_autoconfirm === false
      ? good("New accounts must confirm their email")
      : bad(
          "New accounts don't have to confirm their email. Run: pnpm supabase config push",
        ),
  );

  if (google) {
    const external = settings.data.external as
      Record<string, boolean> | undefined;
    results.push(
      external?.google
        ? good("Google login is on")
        : bad(
            "Google login is off in Supabase. Turn it on under Authentication > Providers > Google.",
          ),
    );
  }

  const checks = [
    ...appTables().map(async (name) => ({
      name,
      ...(await call(`/rest/v1/${name}?select=*&limit=1`)),
    })),
    call("/rest/v1/rpc/ensure_workspace", {}).then((answer) => ({
      name: "ensure_workspace()",
      ...answer,
    })),
  ];
  const answers = await Promise.all(checks);
  // PostgreSQL's code for "permission denied", which is what a stranger gets.
  const locked = answers.filter(({ data }) => data.code === "42501");
  const missing = answers.filter(({ status }) => status === 404);
  const open = answers.filter(({ ok }) => ok);
  const unclear = answers.filter(
    (answer) => ![locked, missing, open].some((list) => list.includes(answer)),
  );
  const names = (list: typeof answers) =>
    list.map(({ name }) => name).join(", ");
  if (missing.length > 0) {
    results.push(bad(`Missing: ${names(missing)}. ${pushFirst}`));
  }
  if (open.length > 0) {
    results.push(
      bad(`DANGER: anyone can use ${names(open)} without logging in`),
    );
  }
  if (unclear.length > 0) {
    results.push(
      bad(
        `Unexpected answer from ${unclear.map(({ name, status }) => `${name} (${status})`).join(", ")}`,
      ),
    );
  }
  if (locked.length === answers.length) {
    results.push(good("All tables exist and are closed to strangers"));
  }

  // A public bucket looks for the file; a private one denies having a bucket.
  const file = await call("/storage/v1/object/public/files/check");
  results.push(
    !file.ok && /bucket/i.test(String(file.data.message))
      ? good("Uploaded files are not public")
      : bad("Couldn't confirm that the files bucket is private"),
  );
  return results;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const config = getSupabaseConfig();
  const results = config
    ? await checkSupabase({
        ...config,
        google: getPublicEnv().NEXT_PUBLIC_GOOGLE_LOGIN === "true",
      })
    : [bad("Fill in the two Supabase lines in .env.local first")];
  for (const { ok, text } of results)
    console.log(`${ok ? "ok  " : "FAIL"} ${text}`);
  process.exitCode = results.every(({ ok }) => ok) ? 0 : 1;
}
