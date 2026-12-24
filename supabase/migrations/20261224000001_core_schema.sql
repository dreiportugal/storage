-- Core schema. Plain PostgreSQL with nothing Supabase-specific, so the desktop
-- app can apply this same file to its own database.

create table public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  owner_id uuid not null,
  created_at timestamptz not null default now()
);
create index workspaces_owner_idx on public.workspaces (owner_id);

create table public.workspace_members (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id uuid not null,
  role text not null check (role in ('owner', 'editor', 'viewer')),
  created_at timestamptz not null default now(),
  primary key (workspace_id, user_id)
);
create index workspace_members_user_idx on public.workspace_members (user_id);

-- A person's table. "Data" prefixes keep these apart from SQL's own terms.
create table public.data_tables (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  icon text not null check (char_length(icon) between 1 and 40),
  color text not null check (char_length(color) between 1 and 40),
  position double precision not null,
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  -- Lets children prove they belong to the same workspace as their table.
  unique (id, workspace_id)
);
create index data_tables_workspace_idx on public.data_tables (workspace_id, position);

create table public.data_columns (
  id uuid primary key default gen_random_uuid(),
  table_id uuid not null,
  workspace_id uuid not null,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  type text not null check (
    type in ('text', 'note', 'number', 'currency', 'date', 'select', 'checkbox', 'url')
  ),
  options jsonb not null default '{}' check (
    jsonb_typeof(options) = 'object' and pg_column_size(options) < 65536
  ),
  position double precision not null,
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  foreign key (table_id, workspace_id)
    references public.data_tables (id, workspace_id) on delete cascade
);
create index data_columns_table_idx on public.data_columns (table_id, workspace_id, position);

create table public.data_rows (
  id uuid primary key default gen_random_uuid(),
  table_id uuid not null,
  workspace_id uuid not null,
  seq bigint generated always as identity,
  -- { "<column id>": value }. Empty cells have no key.
  "values" jsonb not null default '{}' check (
    jsonb_typeof("values") = 'object' and pg_column_size("values") < 1048576
  ),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  foreign key (table_id, workspace_id)
    references public.data_tables (id, workspace_id) on delete cascade
);
create index data_rows_live_idx on public.data_rows (table_id, seq) where deleted_at is null;
create index data_rows_table_idx on public.data_rows (table_id, workspace_id);

-- Merges changed cells into a row, so two people editing different cells of the
-- same row don't overwrite each other.
create function public.update_row_values(p_row_id uuid, p_patch jsonb)
returns jsonb
language sql
security invoker
set search_path = ''
as $$
  update public.data_rows
  set "values" = jsonb_strip_nulls("values" || p_patch),
      updated_at = now()
  where id = p_row_id
    and deleted_at is null
    and jsonb_typeof(p_patch) = 'object'
  returning "values";
$$;

create function public.count_rows(p_workspace_id uuid)
returns table (table_id uuid, row_count bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  select r.table_id, count(*)
  from public.data_rows r
  join public.data_tables t on t.id = r.table_id
  where t.workspace_id = p_workspace_id
    and t.deleted_at is null
    and r.deleted_at is null
  group by r.table_id;
$$;
