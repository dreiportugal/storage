-- Who can see and change what, when running on Supabase.

alter table public.workspaces
  add constraint workspaces_owner_fk
  foreign key (owner_id) references auth.users (id) on delete cascade;
alter table public.workspace_members
  add constraint workspace_members_user_fk
  foreign key (user_id) references auth.users (id) on delete cascade;

-- Not exposed through the API.
create schema private;
grant usage on schema private to authenticated;

-- Runs as its owner so that policies on workspace_members don't recurse.
create function private.has_role(p_workspace_id uuid, p_roles text[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.workspace_members m
    where m.workspace_id = p_workspace_id
      and m.user_id = (select auth.uid())
      and m.role = any (p_roles)
  );
$$;
revoke all on function private.has_role(uuid, text[]) from public;
grant execute on function private.has_role(uuid, text[]) to authenticated;

alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;
alter table public.data_tables enable row level security;
alter table public.data_columns enable row level security;
alter table public.data_rows enable row level security;

-- Supabase grants everything to both API roles by default. Start from nothing
-- and allow only what the app does.
revoke all on public.workspaces, public.workspace_members, public.data_tables,
  public.data_columns, public.data_rows from anon, authenticated;

grant select on public.workspaces, public.workspace_members, public.data_tables,
  public.data_columns, public.data_rows to authenticated;
grant update (name) on public.workspaces to authenticated;
grant insert (id, workspace_id, name, icon, color, position),
  update (name, icon, color, position, deleted_at)
  on public.data_tables to authenticated;
grant insert (id, table_id, workspace_id, name, type, options, position),
  update (name, options, position, deleted_at)
  on public.data_columns to authenticated;
grant insert (id, table_id, workspace_id, "values"),
  update ("values", updated_at, deleted_at)
  on public.data_rows to authenticated;

create policy "Members read their workspaces" on public.workspaces
  for select to authenticated
  using (private.has_role(id, '{owner,editor,viewer}'));
create policy "Owners rename their workspaces" on public.workspaces
  for update to authenticated
  using (private.has_role(id, '{owner}'))
  with check (private.has_role(id, '{owner}'));

create policy "Members see who is in their workspaces" on public.workspace_members
  for select to authenticated
  using (private.has_role(workspace_id, '{owner,editor,viewer}'));

create policy "Members read tables" on public.data_tables
  for select to authenticated
  using (private.has_role(workspace_id, '{owner,editor,viewer}'));
create policy "Editors add tables" on public.data_tables
  for insert to authenticated
  with check (private.has_role(workspace_id, '{owner,editor}'));
create policy "Editors change tables" on public.data_tables
  for update to authenticated
  using (private.has_role(workspace_id, '{owner,editor}'))
  with check (private.has_role(workspace_id, '{owner,editor}'));

create policy "Members read columns" on public.data_columns
  for select to authenticated
  using (private.has_role(workspace_id, '{owner,editor,viewer}'));
create policy "Editors add columns" on public.data_columns
  for insert to authenticated
  with check (private.has_role(workspace_id, '{owner,editor}'));
create policy "Editors change columns" on public.data_columns
  for update to authenticated
  using (private.has_role(workspace_id, '{owner,editor}'))
  with check (private.has_role(workspace_id, '{owner,editor}'));

create policy "Members read rows" on public.data_rows
  for select to authenticated
  using (private.has_role(workspace_id, '{owner,editor,viewer}'));
create policy "Editors add rows" on public.data_rows
  for insert to authenticated
  with check (private.has_role(workspace_id, '{owner,editor}'));
create policy "Editors change rows" on public.data_rows
  for update to authenticated
  using (private.has_role(workspace_id, '{owner,editor}'))
  with check (private.has_role(workspace_id, '{owner,editor}'));

-- Returns the signed-in person's first workspace, creating it on first use.
-- The lock stops two tabs from each creating one.
create function public.ensure_workspace()
returns table (id uuid, name text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_workspace uuid;
begin
  if v_user is null then
    raise exception 'Not signed in' using errcode = '28000';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_user::text, 0));

  select m.workspace_id into v_workspace
  from public.workspace_members m
  where m.user_id = v_user
  order by m.created_at, m.workspace_id
  limit 1;

  if v_workspace is null then
    insert into public.workspaces (name, owner_id)
    values ('My workspace', v_user)
    returning workspaces.id into v_workspace;
    insert into public.workspace_members (workspace_id, user_id, role)
    values (v_workspace, v_user, 'owner');
  end if;

  return query
    select w.id, w.name from public.workspaces w where w.id = v_workspace;
end;
$$;

revoke all on function public.ensure_workspace() from public, anon;
grant execute on function public.ensure_workspace() to authenticated;
revoke all on function public.update_row_values(uuid, jsonb) from public, anon;
grant execute on function public.update_row_values(uuid, jsonb) to authenticated;
revoke all on function public.count_rows(uuid) from public, anon;
grant execute on function public.count_rows(uuid) to authenticated;
