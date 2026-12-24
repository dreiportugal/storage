-- Access to alert rules, reminders and the inbox, when running on Supabase.

alter table public.data_rules enable row level security;
alter table public.data_rule_hits enable row level security;
alter table public.data_reminders enable row level security;
alter table public.data_notices enable row level security;

revoke all on public.data_rules, public.data_rule_hits, public.data_reminders,
  public.data_notices from anon, authenticated;
grant select on public.data_rules, public.data_rule_hits, public.data_reminders,
  public.data_notices to authenticated;
grant insert (id, table_id, workspace_id, name, filters, enabled),
  update (name, filters, enabled, deleted_at)
  on public.data_rules to authenticated;
grant insert (rule_id, row_id, workspace_id), delete
  on public.data_rule_hits to authenticated;
grant insert (id, workspace_id, title, table_id, row_id, start_at, due_at, repeat),
  update (title, table_id, row_id, start_at, due_at, repeat, deleted_at)
  on public.data_reminders to authenticated;
grant insert (workspace_id, title, rule_id, reminder_id, table_id, row_ids),
  update (title, row_ids, created_at, read_at)
  on public.data_notices to authenticated;

create policy "Members read rules" on public.data_rules
  for select to authenticated
  using (private.has_role(workspace_id, '{owner,editor,viewer}'));
create policy "Editors add rules" on public.data_rules
  for insert to authenticated
  with check (private.has_role(workspace_id, '{owner,editor}'));
create policy "Editors change rules" on public.data_rules
  for update to authenticated
  using (private.has_role(workspace_id, '{owner,editor}'))
  with check (private.has_role(workspace_id, '{owner,editor}'));

create policy "Editors read rule hits" on public.data_rule_hits
  for select to authenticated
  using (private.has_role(workspace_id, '{owner,editor}'));
create policy "Editors add rule hits" on public.data_rule_hits
  for insert to authenticated
  with check (private.has_role(workspace_id, '{owner,editor}'));
create policy "Editors remove rule hits" on public.data_rule_hits
  for delete to authenticated
  using (private.has_role(workspace_id, '{owner,editor}'));

create policy "Members read reminders" on public.data_reminders
  for select to authenticated
  using (private.has_role(workspace_id, '{owner,editor,viewer}'));
create policy "Editors add reminders" on public.data_reminders
  for insert to authenticated
  with check (private.has_role(workspace_id, '{owner,editor}'));
create policy "Editors change reminders" on public.data_reminders
  for update to authenticated
  using (private.has_role(workspace_id, '{owner,editor}'))
  with check (private.has_role(workspace_id, '{owner,editor}'));

create policy "Members read notices" on public.data_notices
  for select to authenticated
  using (private.has_role(workspace_id, '{owner,editor,viewer}'));
create policy "Editors add notices" on public.data_notices
  for insert to authenticated
  with check (private.has_role(workspace_id, '{owner,editor}'));
create policy "Editors change notices" on public.data_notices
  for update to authenticated
  using (private.has_role(workspace_id, '{owner,editor}'))
  with check (private.has_role(workspace_id, '{owner,editor}'));

revoke all on function
  public.get_rows(uuid, uuid[]),
  public.run_action(uuid, jsonb, jsonb),
  public.check_rule(uuid, jsonb),
  public.fire_reminder(uuid, timestamptz, timestamptz)
  from public, anon;
grant execute on function
  public.get_rows(uuid, uuid[]),
  public.run_action(uuid, jsonb, jsonb),
  public.check_rule(uuid, jsonb),
  public.fire_reminder(uuid, timestamptz, timestamptz)
  to authenticated;
