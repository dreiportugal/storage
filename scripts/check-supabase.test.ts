// @vitest-environment node
import { expect, it } from "vitest";

import { appTables, checkSupabase } from "./check-supabase";

const project = { url: "https://example.supabase.co", key: "sb_publishable_x" };
const denied = { status: 401, body: { code: "42501" } };

/** Answers like a project that is set up well, apart from `changes`. */
const answering = (
  changes: Record<string, { status: number; body: object }> = {},
) =>
  (async (input: URL) => {
    const path = input.pathname;
    const { status, body } =
      changes[path] ??
      (path === "/auth/v1/settings"
        ? { status: 200, body: { mailer_autoconfirm: false } }
        : path.startsWith("/storage/")
          ? { status: 400, body: { message: "Bucket not found" } }
          : denied);
    return new Response(JSON.stringify(body), { status });
  }) as typeof fetch;

const problems = async (request: typeof fetch) =>
  (await checkSupabase(project, request))
    .filter(({ ok }) => !ok)
    .map(({ text }) => text)
    .join("\n");

it("passes a project that is set up and closed", async () => {
  expect(appTables()).toHaveLength(10);
  expect(await problems(answering())).toBe("");
});

it("checks Google login only when the app offers it", async () => {
  const settings = (google: boolean) =>
    answering({
      "/auth/v1/settings": {
        status: 200,
        body: { mailer_autoconfirm: false, external: { google } },
      },
    });
  const failed = async (request: typeof fetch) =>
    (await checkSupabase({ ...project, google: true }, request)).filter(
      ({ ok }) => !ok,
    );
  expect(await failed(settings(true))).toEqual([]);
  expect((await failed(settings(false)))[0]?.text).toMatch(
    /Google login is off/,
  );
  expect(await problems(settings(false))).toBe("");
});

it("says what is wrong", async () => {
  const table = "/rest/v1/data_rows";
  expect(
    await problems(answering({ [table]: { status: 404, body: {} } })),
  ).toMatch(/Missing: data_rows\..*db push --remote/);
  // Even an empty answer means that strangers may read the table.
  expect(
    await problems(answering({ [table]: { status: 200, body: [] } })),
  ).toMatch(/DANGER.*data_rows/);
  expect(
    await problems(answering({ [table]: { status: 500, body: {} } })),
  ).toMatch(/data_rows \(500\)/);
  expect(
    await problems(
      answering({
        "/auth/v1/settings": {
          status: 200,
          body: { mailer_autoconfirm: true },
        },
      }),
    ),
  ).toMatch(/confirm their email/);
  expect(
    await problems(
      answering({ "/auth/v1/settings": { status: 401, body: {} } }),
    ),
  ).toMatch(/refused the key/);
  expect(
    await problems(
      answering({
        "/storage/v1/object/public/files/check": {
          status: 400,
          body: { message: "Object not found" },
        },
      }),
    ),
  ).toMatch(/files bucket/);
  expect(
    await problems(async () => {
      throw new TypeError("fetch failed");
    }),
  ).toMatch(/Can't reach example\.supabase\.co/);
});
