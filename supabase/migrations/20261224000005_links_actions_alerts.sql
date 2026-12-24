-- Links between tables, formulas, buttons, alert rules, reminders and the inbox.
-- Plain PostgreSQL, like the core schema.

alter table public.data_columns drop constraint data_columns_type_check;
alter table public.data_columns add constraint data_columns_type_check check (
  type in (
    'text', 'note', 'number', 'currency', 'date', 'select', 'checkbox', 'url',
    'file', 'link', 'formula', 'button'
  )
);

create table public.data_rules (
  id uuid primary key default gen_random_uuid(),
  table_id uuid not null,
  workspace_id uuid not null,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  filters jsonb not null check (
    jsonb_typeof(filters) = 'array' and pg_column_size(filters) < 65536
  ),
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  foreign key (table_id, workspace_id)
    references public.data_tables (id, workspace_id) on delete cascade,
  unique (id, workspace_id)
);
create index data_rules_workspace_idx on public.data_rules (workspace_id);
create index data_rules_table_idx on public.data_rules (table_id, workspace_id);

-- The rows that matched a rule when it was last checked. A row is reported when
-- it enters this list, and can be reported again after it has left.
create table public.data_rule_hits (
  rule_id uuid not null,
  row_id uuid not null references public.data_rows (id) on delete cascade,
  workspace_id uuid not null,
  primary key (rule_id, row_id),
  foreign key (rule_id, workspace_id)
    references public.data_rules (id, workspace_id) on delete cascade
);
create index data_rule_hits_row_idx on public.data_rule_hits (row_id);

create table public.data_reminders (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 80),
  table_id uuid,
  row_id uuid references public.data_rows (id) on delete set null,
  start_at timestamptz not null,
  -- Null once a reminder that doesn't repeat has gone off.
  due_at timestamptz,
  repeat text not null default 'none' check (
    repeat in ('none', 'daily', 'weekly', 'monthly')
  ),
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  foreign key (table_id, workspace_id)
    references public.data_tables (id, workspace_id) on delete cascade,
  unique (id, workspace_id)
);
create index data_reminders_workspace_idx on public.data_reminders (workspace_id);
create index data_reminders_table_idx on public.data_reminders (table_id, workspace_id);
create index data_reminders_row_idx on public.data_reminders (row_id);

create table public.data_notices (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  title text not null,
  rule_id uuid,
  reminder_id uuid,
  table_id uuid,
  row_ids uuid[] not null default '{}' check (cardinality(row_ids) <= 1000),
  created_at timestamptz not null default now(),
  read_at timestamptz,
  foreign key (rule_id, workspace_id)
    references public.data_rules (id, workspace_id) on delete cascade,
  foreign key (reminder_id, workspace_id)
    references public.data_reminders (id, workspace_id) on delete cascade,
  foreign key (table_id, workspace_id)
    references public.data_tables (id, workspace_id) on delete cascade
);
create index data_notices_recent_idx on public.data_notices (workspace_id, created_at desc);
create index data_notices_table_idx on public.data_notices (table_id, workspace_id);
create index data_notices_reminder_idx on public.data_notices (reminder_id, workspace_id);
create index data_notices_rule_idx on public.data_notices (rule_id, workspace_id);
-- A rule adds to its unread notice instead of filling the inbox.
create unique index data_notices_unread_rule_idx on public.data_notices (rule_id)
  where read_at is null;

-- As before, and a filter can now name another column of the same row to
-- compare with. Must behave like src/core/query.ts.
create or replace function public.row_matches(p_values jsonb, p_query jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_filter jsonb;
  v_other jsonb;
  v_search jsonb := nullif(p_query -> 'search', 'null'::jsonb);
  v_text text;
begin
  for v_filter in select * from jsonb_array_elements(p_query -> 'filters') loop
    if v_filter ? 'other' then
      v_other := p_values -> (v_filter ->> 'other');
      if v_other is null or v_other = 'null'::jsonb then return false; end if;
      v_filter := jsonb_set(v_filter, '{value}', v_other);
    end if;
    if not public.cell_matches(p_values -> (v_filter ->> 'column'), v_filter) then
      return false;
    end if;
  end loop;

  if v_search is null then return true; end if;
  v_text := lower(v_search ->> 'text');
  return exists (
    select 1
    from jsonb_each(p_values) as cell (key, value)
    where (jsonb_typeof(cell.value) = 'string'
        and v_search -> 'choices' ? (cell.value #>> '{}'))
      or (v_search -> 'columns' ? cell.key and case
        when jsonb_typeof(cell.value) = 'array' then exists (
          select 1 from jsonb_array_elements(cell.value) as file
          where strpos(lower(file ->> 'name'), v_text) > 0
        )
        else strpos(lower(cell.value #>> '{}'), v_text) > 0
      end)
  );
end;
$$;

create function public.get_rows(p_table_id uuid, p_ids uuid[])
returns table (id uuid, table_id uuid, seq bigint, "values" jsonb)
language sql
stable
security invoker
set search_path = ''
as $$
  select r.id, r.table_id, r.seq, r."values"
  from public.data_rows r
  where r.id = any (p_ids)
    and r.table_id = p_table_id
    and r.deleted_at is null;
$$;

-- Does everything a button does, or nothing. The row stays locked meanwhile, so
-- two sales at the same moment both count. Must behave like applyChanges in
-- src/core/actions.ts, which describes the shape of p_changes.
create function public.run_action(
  p_row_id uuid, p_changes jsonb, p_new_row jsonb
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_values jsonb;
  v_workspace uuid;
  v_change jsonb;
  v_column text;
  v_next jsonb;
begin
  select r."values", r.workspace_id into v_values, v_workspace
  from public.data_rows r
  where r.id = p_row_id and r.deleted_at is null
  for update;
  if not found then return null; end if;

  for v_change in select * from jsonb_array_elements(p_changes) loop
    v_column := v_change ->> 'column';
    v_next := coalesce(v_change -> 'value', 'null'::jsonb);
    if v_change ->> 'op' = 'add' then
      v_next := to_jsonb(trim_scale(round(
        case when jsonb_typeof(v_values -> v_column) = 'number'
          then (v_values ->> v_column)::numeric else 0 end
        + (v_change ->> 'value')::numeric, 10)));
      if coalesce((v_change ->> 'floor')::boolean, false)
        and (v_next #>> '{}')::numeric < 0 then
        raise exception 'Below zero' using errcode = 'ST001';
      end if;
    end if;
    v_values := v_values || jsonb_build_object(v_column, v_next);
  end loop;
  v_values := jsonb_strip_nulls(v_values);

  update public.data_rows
  set "values" = v_values, updated_at = now()
  where id = p_row_id;
  if not found then return null; end if;

  if p_new_row is not null and p_new_row <> 'null'::jsonb then
    insert into public.data_rows (id, table_id, workspace_id, "values")
    values (
      (p_new_row ->> 'id')::uuid,
      (p_new_row ->> 'tableId')::uuid,
      v_workspace,
      p_new_row -> 'values'
    );
  end if;
  return v_values;
end;
$$;

-- Reports the rows that started to match a rule. The app resolves the rule's
-- conditions into p_query first, because "3 days away" depends on where the
-- person is.
create function public.check_rule(p_rule_id uuid, p_query jsonb)
returns setof public.data_notices
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_rule public.data_rules;
  v_new uuid[];
begin
  -- The lock makes two open tabs take turns.
  select * into v_rule
  from public.data_rules
  where id = p_rule_id and enabled and deleted_at is null
  for update;
  if not found or coalesce(jsonb_array_length(p_query -> 'filters'), 0) = 0 then
    return;
  end if;

  delete from public.data_rule_hits h
  where h.rule_id = p_rule_id
    and not exists (
      select 1 from public.data_rows r
      where r.id = h.row_id
        and r.deleted_at is null
        and public.row_matches(r."values", p_query)
    );

  with added as (
    insert into public.data_rule_hits (rule_id, row_id, workspace_id)
    select p_rule_id, r.id, v_rule.workspace_id
    from public.data_rows r
    where r.table_id = v_rule.table_id
      and r.deleted_at is null
      and public.row_matches(r."values", p_query)
    on conflict do nothing
    returning row_id
  )
  select array_agg(added.row_id order by r.seq) into v_new
  from added join public.data_rows r on r.id = added.row_id;
  if v_new is null then return; end if;

  return query
    update public.data_notices n
    set title = v_rule.name,
        created_at = now(),
        row_ids = (n.row_ids || array(
          select u.id from unnest(v_new) with ordinality as u (id, place)
          where u.id <> all (n.row_ids)
          order by u.place
        ))[1:1000]
    where n.rule_id = p_rule_id and n.read_at is null
    returning n.*;
  if found then return; end if;
  return query
    insert into public.data_notices
      (workspace_id, title, rule_id, table_id, row_ids)
    values
      (v_rule.workspace_id, v_rule.name, p_rule_id, v_rule.table_id, v_new[1:1000])
    returning *;
end;
$$;

-- Only the first caller finds the reminder still due at p_due.
create function public.fire_reminder(
  p_reminder_id uuid, p_due timestamptz, p_next timestamptz
)
returns setof public.data_notices
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_reminder public.data_reminders;
begin
  update public.data_reminders
  set due_at = p_next
  where id = p_reminder_id and due_at = p_due and deleted_at is null
  returning * into v_reminder;
  if not found then return; end if;
  return query
    insert into public.data_notices
      (workspace_id, title, reminder_id, table_id, row_ids)
    values (
      v_reminder.workspace_id, v_reminder.title, v_reminder.id,
      v_reminder.table_id,
      case when v_reminder.row_id is null then '{}'::uuid[]
        else array[v_reminder.row_id] end
    )
    returning *;
end;
$$;
