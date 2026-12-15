-- Who sees a draft waiting for approval (founder, 15 Dec 2026): owners and managers all; everyone else a draft
-- routed to them, or one routed to nobody about one of their customers on a subject their role works on.
-- Mirrors seesDraft in web/src/lib/draft-scope.ts; keep the two in step. Used by nav_flags for the queue tab.
create or replace function merch.sees_draft(p_tenant uuid, p_assignee uuid, p_stream text, p_party uuid, p_order uuid, p_style uuid)
returns boolean language plpgsql stable security definer set search_path = merch, public as $$
declare
  r text;
  ps uuid[];
begin
  select m.role::text, coalesce(array(select jsonb_array_elements_text(m.scopes->'parties'))::uuid[], '{}'::uuid[])
    into r, ps from merch.memberships m where m.tenant_id = p_tenant and m.user_id = auth.uid() limit 1;
  if r is null then return false; end if;
  if r in ('owner', 'manager') then return true; end if;
  if p_assignee is not null then return p_assignee = auth.uid(); end if;
  if cardinality(ps) > 0 and not (
    coalesce(p_party = any(ps), false)
    or coalesce((select o.customer_id from merch.orders o where o.id = p_order) = any(ps), false)
    or coalesce((select s.customer_id from merch.styles s where s.id = p_style) = any(ps), false)
  ) then return false; end if;
  return case r
    when 'compliance' then p_stream in ('Compliance and CSR', 'Testing')
    when 'qc' then p_stream in ('QC', 'Approvals', 'Sample comments and approvals', 'Lab dips and strike-offs', 'Testing')
    when 'logistics' then p_stream in ('Logistics', 'Invoices and shipping documents')
    else true end;
end $$;
revoke all on function merch.sees_draft(uuid, uuid, text, uuid, uuid, uuid) from public;
grant execute on function merch.sees_draft(uuid, uuid, text, uuid, uuid, uuid) to authenticated;

-- the Approval queue tab counts only the drafts the person sees
create or replace function merch.nav_flags(p_tenant uuid)
returns jsonb language plpgsql set search_path to 'merch', 'public' as $function$
declare
  me uuid := auth.uid();
  t timestamptz;
  res jsonb := '{}'::jsonb;
  k text;
  n bigint;
begin
  if me is null then return res; end if;
  insert into merch.nav_seen (tenant_id, user_id, section)
    select p_tenant, me, x from unnest(array['day','queue','threads','orders','styles','samples','materials','parties','ledger','esg','agents','connections','settings','documents']) x
    on conflict do nothing;
  for k, t in select section, seen_at from merch.nav_seen where tenant_id = p_tenant and user_id = me loop
    n := case k
      when 'day' then (select count(*) from merch.alerts where tenant_id = p_tenant and status = 'open' and created_at > t)
      when 'queue' then (select count(*) from merch.drafts d where d.tenant_id = p_tenant and d.status::text in ('queued', 'escalated') and d.created_at > t and merch.sees_draft(p_tenant, d.assignee_user_id, d.stream, d.party_id, d.order_id, d.style_id))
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
      when 'documents' then (select count(*) from merch.trade_docs where tenant_id = p_tenant and status = 'submitted' and submitted_at > t and submitted_by is distinct from me)
      else 0 end;
    if n > 0 then res := res || jsonb_build_object(k, n); end if;
  end loop;
  return res;
end $function$;
