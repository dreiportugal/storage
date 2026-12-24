-- Access to views, queries and uploaded files, when running on Supabase.

alter table public.data_views enable row level security;
revoke all on public.data_views from anon, authenticated;
grant select on public.data_views to authenticated;
grant insert (id, table_id, workspace_id, name, type, config, position),
  update (name, config, position, deleted_at)
  on public.data_views to authenticated;

create policy "Members read views" on public.data_views
  for select to authenticated
  using (private.has_role(workspace_id, '{owner,editor,viewer}'));
create policy "Editors add views" on public.data_views
  for insert to authenticated
  with check (private.has_role(workspace_id, '{owner,editor}'));
create policy "Editors change views" on public.data_views
  for update to authenticated
  using (private.has_role(workspace_id, '{owner,editor}'))
  with check (private.has_role(workspace_id, '{owner,editor}'));

revoke all on function
  public.cell_matches(jsonb, jsonb),
  public.row_matches(jsonb, jsonb),
  public.query_rows(uuid, jsonb, integer, integer),
  public.search_rows(uuid, jsonb, integer)
  from public, anon;
grant execute on function
  public.cell_matches(jsonb, jsonb),
  public.row_matches(jsonb, jsonb),
  public.query_rows(uuid, jsonb, integer, integer),
  public.search_rows(uuid, jsonb, integer)
  to authenticated;

-- Files live in a private bucket at "<workspace id>/<file id>".
insert into storage.buckets (id, name, public, file_size_limit)
values ('files', 'files', false, 26214400);

-- A name that doesn't start with a workspace id is refused, not an error.
create function private.can_use_file(p_name text, p_roles text[])
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select case
    when p_name ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/[0-9a-f-]{36}$'
    then private.has_role(split_part(p_name, '/', 1)::uuid, p_roles)
    else false
  end;
$$;
revoke all on function private.can_use_file(text, text[]) from public;
grant execute on function private.can_use_file(text, text[]) to authenticated;

create policy "Members read workspace files" on storage.objects
  for select to authenticated
  using (bucket_id = 'files' and private.can_use_file(name, '{owner,editor,viewer}'));
create policy "Editors upload workspace files" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'files' and private.can_use_file(name, '{owner,editor}'));
