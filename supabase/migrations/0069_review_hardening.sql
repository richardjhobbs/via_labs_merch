-- Review of 28 Dec 2026, before the first onboarding. No table or policy changes.
--
-- 1. merch.ledger_append: a signed-in caller could leave p_actor_user empty and write any actor text, so a
--    ledger row made straight through the API carried no trace of who wrote it. The signed-in person is now
--    always stamped as actor_user_id. Server jobs (service role, no session) are unchanged.
-- 2. Four functions had no fixed search_path (Supabase security advisor).
-- 3. merch.sees_draft was executable without signing in. It answered false, but nothing public calls it.

create or replace function merch.ledger_append(
  p_tenant uuid, p_channel text, p_actor text, p_actor_user uuid, p_counterparty text, p_stream text, p_order uuid,
  p_what text, p_gate text, p_gated boolean, p_ref jsonb default '{}'::jsonb, p_track text default 'production'::text,
  p_style uuid default null::uuid
) returns merch.ledger language plpgsql security definer set search_path to 'merch', 'extensions' as $function$
declare prev text; row merch.ledger; payload text;
begin
  if auth.uid() is not null then
    if not (p_tenant in (select merch.my_tenants()) or merch.has_support_access(p_tenant)) then
      raise exception 'not a member of this company';
    end if;
    if p_actor_user is not null and p_actor_user <> auth.uid() then
      raise exception 'the ledger actor must be the signed-in person';
    end if;
    p_actor_user := auth.uid();
  end if;
  if p_track not in ('production', 'development') then raise exception 'unknown track %', p_track; end if;
  perform pg_advisory_xact_lock(hashtext(p_tenant::text));
  select hash into prev from merch.ledger where tenant_id = p_tenant order by id desc limit 1;
  payload := coalesce(prev, 'VIA-MERCH-GENESIS-v1') || '|' || p_tenant || '|' || now()::text || '|' || p_actor || '|' || coalesce(p_stream, '') || '|' || coalesce(p_order::text, '') || '|' || p_what || '|' || coalesce(p_gate, '') || '|' || coalesce(p_ref::text, '{}');
  insert into merch.ledger (tenant_id, channel, actor, actor_user_id, counterparty, stream, order_id, what, gate, gated, ref, prev_hash, hash, track, style_id)
  values (p_tenant, p_channel, p_actor, p_actor_user, p_counterparty, p_stream, p_order, p_what, p_gate, p_gated, coalesce(p_ref, '{}'::jsonb), prev, encode(digest(payload, 'sha256'), 'hex'), p_track, p_style)
  returning * into row;
  return row;
end $function$;

alter function merch.agent_memory_guard() set search_path = merch, public;
alter function merch.agents_soul_guard() set search_path = merch, public;
alter function merch.market_ref_guard() set search_path = merch, public;
alter function merch.shift_text_dates(text, integer) set search_path = merch, public;

revoke execute on function merch.sees_draft(uuid, uuid, text, uuid, uuid, uuid) from public, anon;
grant execute on function merch.sees_draft(uuid, uuid, text, uuid, uuid, uuid) to authenticated, service_role;

-- 4. Team roles. The policies let an owner or manager write memberships, and the role rules (a manager never
--    makes or touches an owner, nobody but an owner raises their own role, a company keeps one owner) lived only
--    in the app's server actions. A manager calling the API directly could make themselves owner. The same rules
--    now hold in the database for a signed-in person. Server code (service role) and VIA Labs are unchanged.
create or replace function merch.membership_guard() returns trigger
language plpgsql security definer set search_path = merch, public as $$
declare mine text; t uuid;
begin
  if auth.uid() is null or merch.is_platform_admin() then return coalesce(new, old); end if;
  t := coalesce(new.tenant_id, old.tenant_id);
  mine := coalesce(merch.my_role(t)::text, '');
  if tg_op in ('INSERT', 'UPDATE') and new.role = 'owner' and mine <> 'owner'
     and (tg_op = 'INSERT' or old.role <> 'owner') then
    raise exception 'only an owner makes an owner';
  end if;
  if tg_op in ('UPDATE', 'DELETE') and old.role = 'owner' and mine <> 'owner' then
    raise exception 'only an owner changes or removes an owner';
  end if;
  if tg_op = 'UPDATE' then
    if new.tenant_id <> old.tenant_id or new.user_id <> old.user_id then
      raise exception 'a membership stays with its person and company';
    end if;
    if old.user_id = auth.uid() and new.role <> old.role and mine <> 'owner' then
      raise exception 'nobody changes their own role';
    end if;
  end if;
  if tg_op in ('UPDATE', 'DELETE') and old.role = 'owner' and (tg_op = 'DELETE' or new.role <> 'owner')
     and not exists (select 1 from merch.memberships m where m.tenant_id = t and m.role = 'owner' and m.id <> old.id) then
    raise exception 'a company keeps at least one owner';
  end if;
  return coalesce(new, old);
end $$;
drop trigger if exists membership_guard on merch.memberships;
create trigger membership_guard before insert or update or delete on merch.memberships
  for each row execute function merch.membership_guard();

-- 5. Costing. Approval was checked only on update (cost_sheet_guard), so a merchandiser could insert a sheet that
--    was already approved. A signed-in person never inserts an approved sheet: approval is the owner's or
--    manager's update of a confirmed one.
create or replace function merch.cost_sheet_insert_guard() returns trigger
language plpgsql security definer set search_path = merch, public as $$
begin
  if auth.uid() is not null and (new.status in ('approved', 'superseded') or new.approved_at is not null or new.approved_by is not null) then
    raise exception 'a costing is approved by an owner or manager after it is confirmed';
  end if;
  return new;
end $$;
drop trigger if exists cost_sheet_insert_guard on merch.cost_sheets;
create trigger cost_sheet_insert_guard before insert on merch.cost_sheets
  for each row execute function merch.cost_sheet_insert_guard();
