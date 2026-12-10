-- Flags on the workspace tabs (founder, 10 Dec 2026): each tab shows how many new entries arrived since this
-- person last opened it. nav_seen keeps one time per person, company and tab; nav_flags counts through the
-- caller's own RLS, so a person is only ever told of rows they can read. A tab never opened starts at the first
-- count, so nobody is flagged with the whole history.
create table if not exists merch.nav_seen (
  tenant_id uuid not null references merch.tenants(id) on delete cascade,
  user_id uuid not null,
  section text not null,
  seen_at timestamptz not null default now(),
  primary key (tenant_id, user_id, section)
);
alter table merch.nav_seen enable row level security;
create policy own_read on merch.nav_seen for select using (user_id = auth.uid());
create policy own_insert on merch.nav_seen for insert with check (user_id = auth.uid() and (tenant_id in (select merch.my_tenants()) or merch.is_platform_admin()));
create policy own_update on merch.nav_seen for update using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update on merch.nav_seen to authenticated;

create or replace function merch.nav_flags(p_tenant uuid) returns jsonb
language plpgsql security invoker set search_path = merch, public as $$
declare
  me uuid := auth.uid();
  t timestamptz;
  res jsonb := '{}'::jsonb;
  k text;
  n bigint;
begin
  if me is null then return res; end if;
  insert into merch.nav_seen (tenant_id, user_id, section)
    select p_tenant, me, x from unnest(array['day','queue','threads','orders','styles','samples','materials','parties','ledger','esg','agents','connections','settings']) x
    on conflict do nothing;
  for k, t in select section, seen_at from merch.nav_seen where tenant_id = p_tenant and user_id = me loop
    n := case k
      when 'day' then (select count(*) from merch.alerts where tenant_id = p_tenant and status = 'open' and created_at > t)
      when 'queue' then (select count(*) from merch.drafts where tenant_id = p_tenant and status::text in ('queued', 'escalated') and created_at > t)
      when 'threads' then (select count(distinct thread_id) from merch.messages where tenant_id = p_tenant and direction::text = 'in' and created_at > t)
      when 'orders' then (select count(*) from merch.orders where tenant_id = p_tenant and created_at > t)
      when 'styles' then (select count(*) from merch.styles where tenant_id = p_tenant and status::text <> 'dropped' and created_at > t)
      when 'samples' then (select count(*) from merch.samples where tenant_id = p_tenant and created_at > t)
      when 'materials' then (select count(*) from merch.materials where tenant_id = p_tenant and created_at > t)
      when 'parties' then (select count(*) from merch.parties where tenant_id = p_tenant and archived_at is null and created_at > t)
      when 'ledger' then (select count(*) from merch.ledger where tenant_id = p_tenant and at > t and actor_user_id is distinct from me)
      when 'esg' then (select count(*) from merch.esg_tasks where tenant_id = p_tenant and status = 'open' and created_at > t)
      when 'agents' then (select count(*) from merch.agent_lessons where tenant_id = p_tenant and status = 'proposed' and created_at > t)
      when 'connections' then (select count(*) from merch.channels where tenant_id = p_tenant and created_at > t)
      when 'settings' then (select count(*) from merch.memberships where tenant_id = p_tenant and user_id is distinct from me and created_at > t)
      else 0 end;
    if n > 0 then res := res || jsonb_build_object(k, n); end if;
  end loop;
  return res;
end $$;
grant execute on function merch.nav_flags(uuid) to authenticated;
