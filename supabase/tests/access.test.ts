// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";

import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

import { actionCases, caseRows, queryCases } from "../../src/core/query-cases";

const ana = "00000000-0000-4000-8000-00000000000a";
const ben = "00000000-0000-4000-8000-00000000000b";
const db = new PGlite();

/** Runs a query the way Supabase's API would for that person. */
async function as<T>(user: string | null, sql: string, params: unknown[] = []) {
  return db.transaction(async (tx) => {
    await tx.query("select set_config('test.uid', $1, true)", [user ?? ""]);
    await tx.exec(`set local role ${user ? "authenticated" : "anon"}`);
    return (await tx.query<T>(sql, params)).rows;
  });
}

const addTable = (user: string, workspace: string) =>
  as<{ id: string }>(
    user,
    `insert into data_tables (workspace_id, name, icon, color, position)
     values ($1, 'Items', 'box', 'green', 1) returning id`,
    [workspace],
  );

let anaSpace: string;
let benSpace: string;
let anaTable: string;

beforeAll(async () => {
  // The parts of Supabase that the migrations rely on.
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable
      as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    grant usage on schema auth, public to anon, authenticated;
    alter default privileges in schema public grant all on tables to anon, authenticated;
    alter default privileges in schema public grant all on functions to anon, authenticated;
    create schema storage;
    create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint);
    create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
    alter table storage.objects enable row level security;
    grant usage on schema storage to anon, authenticated;
    grant all on storage.objects to anon, authenticated;
    insert into auth.users values ('${ana}'), ('${ben}');
  `);
  const folder = new URL("../migrations/", import.meta.url);
  for (const file of readdirSync(folder).sort()) {
    await db.exec(readFileSync(new URL(file, folder), "utf8"));
  }
  const ensure = async (user: string) =>
    (await as<{ id: string }>(user, "select * from ensure_workspace()"))[0]!.id;
  anaSpace = await ensure(ana);
  benSpace = await ensure(ben);
  anaTable = (await addTable(ana, anaSpace))[0]!.id;
}, 30_000);

it("creates one workspace per person, once", async () => {
  await as(ana, "select * from ensure_workspace()");
  expect(await as(ana, "select id from workspaces")).toEqual([
    { id: anaSpace },
  ]);
  expect(benSpace).not.toBe(anaSpace);
});

it("hides one person's data from another", async () => {
  await as(
    ana,
    "insert into data_rows (table_id, workspace_id) values ($1, $2)",
    [anaTable, anaSpace],
  );
  expect(await as(ana, "select id from data_rows")).toHaveLength(1);
  for (const table of [
    "data_tables",
    "data_columns",
    "data_rows",
    "data_views",
  ]) {
    expect(await as(ben, `select id from ${table}`)).toEqual([]);
  }
  expect(
    await as(ben, "update data_tables set name = 'Mine' returning id"),
  ).toEqual([]);
  await expect(addTable(ben, anaSpace)).rejects.toThrow(/row-level security/);
});

it("refuses rows that claim another workspace's table", async () => {
  await expect(
    as(ben, "insert into data_rows (table_id, workspace_id) values ($1, $2)", [
      anaTable,
      benSpace,
    ]),
  ).rejects.toThrow(/foreign key/);
});

it("gives signed-out visitors nothing", async () => {
  await expect(as(null, "select * from data_rows")).rejects.toThrow(
    /permission denied/,
  );
  await expect(as(null, "select * from ensure_workspace()")).rejects.toThrow(
    /permission denied/,
  );
});

it("stops people from promoting themselves or moving data", async () => {
  await expect(
    as(ben, "insert into workspace_members values ($1, $2, 'owner')", [
      anaSpace,
      ben,
    ]),
  ).rejects.toThrow(/permission denied/);
  await expect(
    as(ana, "update data_tables set workspace_id = $1", [benSpace]),
  ).rejects.toThrow(/permission denied/);
});

it("lets viewers read but not write", async () => {
  await db.query("insert into workspace_members values ($1, $2, 'viewer')", [
    anaSpace,
    ben,
  ]);
  expect(await as(ben, "select id from data_tables")).toHaveLength(1);
  await expect(addTable(ben, anaSpace)).rejects.toThrow(/row-level security/);
  await db.query(
    "delete from workspace_members where workspace_id = $1 and user_id = $2",
    [anaSpace, ben],
  );
});

it("merges cell changes and removes emptied cells", async () => {
  const [row] = await as<{ id: string }>(
    ana,
    `insert into data_rows (table_id, workspace_id, "values")
     values ($1, $2, '{"a": 1, "b": "x"}') returning id`,
    [anaTable, anaSpace],
  );
  const patch = `select update_row_values($1, '{"a": null, "c": 0}') as v`;
  expect(await as(ana, patch, [row!.id])).toEqual([{ v: { b: "x", c: 0 } }]);
  expect(await as(ben, patch, [row!.id])).toEqual([{ v: null }]);
});

it("counts only rows the person can see", async () => {
  const count = "select row_count::int as n from count_rows($1)";
  const [mine] = await as<{ n: number }>(ana, count, [anaSpace]);
  expect(mine!.n).toBeGreaterThan(0);
  expect(await as(ben, count, [anaSpace])).toEqual([]);
});

describe("rows from the database", () => {
  let table: string;
  beforeAll(async () => {
    table = (await addTable(ana, anaSpace))[0]!.id;
    for (const values of Object.values(caseRows)) {
      await as(
        ana,
        'insert into data_rows (table_id, workspace_id, "values") values ($1, $2, $3)',
        [table, anaSpace, JSON.stringify(values)],
      );
    }
  });
  const names = Object.keys(caseRows);
  const query = (user: string, value: unknown, offset = 0, limit = 100) =>
    as<{ seq: number; total: number }>(
      user,
      "select seq::int, total::int from query_rows($1, $2, $3, $4)",
      [table, JSON.stringify(value), offset, limit],
    );

  it.each(queryCases)("%s", async (_name, value, expected) => {
    const first = (await query(ana, queryCases[0]![1]))[0]!.seq;
    const found = await query(ana, value);
    expect(found.map((row) => names[row.seq - first]).join(" ")).toBe(expected);
  });

  it("pages, reports the total, and hides rows from others", async () => {
    const all = queryCases[0]![1];
    const page = await query(ana, all, 3, 2);
    expect(page.map((row) => row.total)).toEqual([5, 5]);
    expect(await query(ben, all)).toEqual([]);
  });

  it("searches a whole workspace, for members only", async () => {
    const search = JSON.stringify({
      text: "drill",
      columns: ["name"],
      choices: [],
    });
    const run = (user: string) =>
      as(user, "select id from search_rows($1, $2, 10)", [anaSpace, search]);
    expect(await run(ana)).toHaveLength(1);
    expect(await run(ben)).toEqual([]);
  });
});

it("keeps each workspace's files private", async () => {
  const file = "00000000-0000-4000-8000-0000000000ff";
  const upload = (user: string | null, name: string) =>
    as(
      user,
      "insert into storage.objects (bucket_id, name) values ('files', $1)",
      [name],
    );
  await upload(ana, `${anaSpace}/${file}`);
  await expect(upload(ben, `${anaSpace}/${file}`)).rejects.toThrow(/row-level/);
  await expect(upload(ana, "loose.txt")).rejects.toThrow(/row-level/);
  await expect(upload(null, `${anaSpace}/${file}`)).rejects.toThrow(
    /row-level/,
  );
  const read = "select name from storage.objects";
  expect(await as(ana, read)).toHaveLength(1);
  expect(await as(ben, read)).toEqual([]);
});

const addRow = async (table: string, values: object) =>
  (
    await as<{ id: string }>(
      ana,
      `insert into data_rows (table_id, workspace_id, "values")
       values ($1, $2, $3) returning id`,
      [table, anaSpace, JSON.stringify(values)],
    )
  )[0]!.id;

describe("buttons", () => {
  const run = (user: string, row: string, changes: unknown, added: unknown) =>
    as<{ v: unknown }>(user, "select run_action($1, $2, $3) as v", [
      row,
      JSON.stringify(changes),
      JSON.stringify(added),
    ]);

  it.each(actionCases)("%s", async (_name, changes, expected) => {
    const row = await addRow(anaTable, { qty: 3, note: "x" });
    const result = run(ana, row, changes, null);
    if (expected === "below zero") {
      await expect(result).rejects.toMatchObject({ code: "ST001" });
    } else {
      expect(await result).toEqual([{ v: expected }]);
    }
  });

  it("changes a row and adds another together, or does neither", async () => {
    const sales = (await addTable(ana, anaSpace))[0]!.id;
    const theirs = (await addTable(ben, benSpace))[0]!.id;
    const row = await addRow(anaTable, { qty: 3 });
    const take = [{ column: "qty", op: "add", value: -1 }];
    const sale = (tableId: string) => ({
      id: crypto.randomUUID(),
      tableId,
      values: { item: row },
    });
    await expect(run(ana, row, take, sale(theirs))).rejects.toThrow(
      /foreign key/,
    );
    expect(await run(ana, row, take, sale(sales))).toEqual([{ v: { qty: 2 } }]);
    expect(
      await as(ana, 'select "values" from data_rows where table_id = $1', [
        sales,
      ]),
    ).toEqual([{ values: { item: row } }]);
    expect(await run(ben, row, take, null)).toEqual([{ v: null }]);
  });
});

it("fetches rows by id for members only", async () => {
  const row = await addRow(anaTable, { a: 1 });
  const get = (user: string) =>
    as(user, "select id from get_rows($1, $2)", [anaTable, [row]]);
  expect(await get(ana)).toEqual([{ id: row }]);
  expect(await get(ben)).toEqual([]);
});

describe("alerts", () => {
  type Notice = { id: string; row_ids: string[]; title: string };
  const low = JSON.stringify({
    filters: [{ column: "qty", kind: "number", op: "lte", value: 5 }],
    search: null,
    sort: null,
  });

  it("reports a row once per time it starts to match a rule", async () => {
    const table = (await addTable(ana, anaSpace))[0]!.id;
    const [rule] = await as<{ id: string }>(
      ana,
      `insert into data_rules (table_id, workspace_id, name, filters)
       values ($1, $2, 'Low', '[]') returning id`,
      [table, anaSpace],
    );
    const check = (user = ana, query = low) =>
      as<Notice>(user, "select * from check_rule($1, $2)", [rule!.id, query]);
    const setQty = (row: string, qty: number) =>
      as(ana, "select update_row_values($1, $2)", [
        row,
        JSON.stringify({ qty }),
      ]);
    const a = await addRow(table, { qty: 2 });
    const b = await addRow(table, { qty: 9 });

    expect(await check(ben)).toEqual([]);
    const [first] = await check();
    expect(first).toMatchObject({ title: "Low", row_ids: [a] });
    expect(await check()).toEqual([]);

    await setQty(b, 1);
    const [second] = await check();
    expect(second).toMatchObject({ id: first!.id, row_ids: [a, b] });

    await as(ana, "update data_notices set read_at = now() where id = $1", [
      first!.id,
    ]);
    await setQty(a, 50);
    expect(await check()).toEqual([]);
    await setQty(a, 0);
    const [third] = await check();
    expect(third!.row_ids).toEqual([a]);
    expect(third!.id).not.toBe(first!.id);

    // Without conditions a rule would match everything.
    expect(await check(ana, '{"filters": [], "search": null}')).toEqual([]);
  });

  it("fires a reminder once, then moves it on", async () => {
    const due = "2026-12-24T09:00:00.000Z";
    const next = "2026-12-25T09:00:00.000Z";
    const [reminder] = await as<{ id: string }>(
      ana,
      `insert into data_reminders (workspace_id, title, start_at, due_at, repeat)
       values ($1, 'Count stock', $2, $2, 'daily') returning id`,
      [anaSpace, due],
    );
    const fire = (user: string) =>
      as<Notice>(user, "select * from fire_reminder($1, $2, $3)", [
        reminder!.id,
        due,
        next,
      ]);
    expect(await fire(ben)).toEqual([]);
    expect(await fire(ana)).toMatchObject([{ title: "Count stock" }]);
    expect(await fire(ana)).toEqual([]);
  });

  it("are hidden from other people", async () => {
    for (const table of [
      "data_rules",
      "data_rule_hits",
      "data_reminders",
      "data_notices",
    ]) {
      expect((await as(ana, `select 1 from ${table}`)).length).toBeGreaterThan(
        0,
      );
      expect(await as(ben, `select 1 from ${table}`)).toEqual([]);
      await expect(as(null, `select 1 from ${table}`)).rejects.toThrow(
        /permission denied/,
      );
    }
    await expect(
      as(
        ben,
        "insert into data_notices (workspace_id, title) values ($1, 'Hi')",
        [anaSpace],
      ),
    ).rejects.toThrow(/row-level security/);
  });
});
