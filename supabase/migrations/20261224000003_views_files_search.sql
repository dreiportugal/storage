-- Saved views, file columns, and filtering, sorting and searching rows.
-- Plain PostgreSQL, like the core schema.

alter table public.data_columns drop constraint data_columns_type_check;
alter table public.data_columns add constraint data_columns_type_check check (
  type in ('text', 'note', 'number', 'currency', 'date', 'select', 'checkbox', 'url', 'file')
);

create table public.data_views (
  id uuid primary key default gen_random_uuid(),
  table_id uuid not null,
  workspace_id uuid not null,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  type text not null check (type in ('grid', 'cards', 'board', 'calendar')),
  config jsonb not null default '{}' check (
    jsonb_typeof(config) = 'object' and pg_column_size(config) < 65536
  ),
  position double precision not null,
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  foreign key (table_id, workspace_id)
    references public.data_tables (id, workspace_id) on delete cascade
);
create index data_views_table_idx on public.data_views (table_id, workspace_id, position);
create index data_views_workspace_idx on public.data_views (workspace_id);
create index data_rows_recent_idx on public.data_rows (workspace_id, updated_at desc)
  where deleted_at is null;

-- The functions below must behave like src/core/query.ts, which describes the
-- shape of p_query. src/core/query-cases.ts is tested against both.

create function public.cell_matches(p_value jsonb, p_filter jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_op text := p_filter ->> 'op';
  v_kind text := p_filter ->> 'kind';
  v_empty boolean := p_value is null
    or p_value = 'null'::jsonb
    or p_value = '[]'::jsonb;
  v_left text := lower(p_value #>> '{}');
  v_right text := lower(p_filter ->> 'value');
  v_order integer;
begin
  if v_op = 'empty' then return v_empty; end if;
  if v_op = 'filled' then return not v_empty; end if;
  if v_kind = 'checkbox' then
    return (coalesce(p_value = 'true'::jsonb, false)
      = coalesce(p_filter -> 'value' = 'true'::jsonb, false)) = (v_op <> 'neq');
  end if;
  if v_empty then return v_op = 'neq'; end if;
  if v_op = 'contains' then return strpos(v_left, v_right) > 0; end if;

  if v_kind = 'number' then
    if jsonb_typeof(p_value) <> 'number' then return v_op = 'neq'; end if;
    v_order := sign(v_left::numeric - v_right::numeric);
  else
    v_order := case
      when v_left collate "C" < v_right collate "C" then -1
      when v_left collate "C" > v_right collate "C" then 1
      else 0
    end;
  end if;

  return coalesce(case v_op
    when 'eq' then v_order = 0
    when 'neq' then v_order <> 0
    when 'lt' then v_order < 0
    when 'lte' then v_order <= 0
    when 'gt' then v_order > 0
    when 'gte' then v_order >= 0
  end, false);
end;
$$;

create function public.row_matches(p_values jsonb, p_query jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_filter jsonb;
  v_search jsonb := nullif(p_query -> 'search', 'null'::jsonb);
  v_text text;
begin
  for v_filter in select * from jsonb_array_elements(p_query -> 'filters') loop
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

create function public.query_rows(
  p_table_id uuid, p_query jsonb, p_offset integer, p_limit integer
)
returns table (id uuid, table_id uuid, seq bigint, "values" jsonb, total bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  with sort as (
    select
      s ->> 'column' as col,
      s ->> 'kind' as kind,
      coalesce((s ->> 'desc')::boolean, false) as is_desc,
      s -> 'rank' as rank
    from (select nullif(p_query -> 'sort', 'null'::jsonb) as s) as given
  ),
  matched as (
    select r.id, r.table_id, r.seq, r."values", sort.is_desc,
      case sort.kind
        when 'number' then case
          when jsonb_typeof(r."values" -> sort.col) = 'number'
          then (r."values" ->> sort.col)::numeric
        end
        when 'checkbox' then
          case when r."values" -> sort.col = 'true'::jsonb then 1 else 0 end
        when 'rank' then (
          select choice.position
          from jsonb_array_elements_text(sort.rank)
            with ordinality as choice (id, position)
          where choice.id = r."values" ->> sort.col
        )
      end as number_key,
      case when sort.kind = 'text'
        then lower(r."values" ->> sort.col) end as text_key
    from public.data_rows r
    cross join sort
    where r.table_id = p_table_id
      and r.deleted_at is null
      and public.row_matches(r."values", p_query)
  )
  select m.id, m.table_id, m.seq, m."values", count(*) over ()
  from matched m
  order by
    (m.number_key is null and m.text_key is null),
    case when not m.is_desc then m.number_key end,
    case when m.is_desc then m.number_key end desc,
    case when not m.is_desc then m.text_key end,
    case when m.is_desc then m.text_key end desc,
    m.seq
  offset greatest(p_offset, 0)
  limit least(greatest(p_limit, 1), 1000);
$$;

create function public.search_rows(
  p_workspace_id uuid, p_search jsonb, p_limit integer
)
returns table (id uuid, table_id uuid, seq bigint, "values" jsonb)
language sql
stable
security invoker
set search_path = ''
as $$
  select r.id, r.table_id, r.seq, r."values"
  from public.data_rows r
  join public.data_tables t on t.id = r.table_id
  where r.workspace_id = p_workspace_id
    and r.deleted_at is null
    and t.deleted_at is null
    and public.row_matches(
      r."values", jsonb_build_object('filters', '[]'::jsonb, 'search', p_search)
    )
  order by r.updated_at desc, r.seq desc
  limit least(greatest(p_limit, 1), 100);
$$;
