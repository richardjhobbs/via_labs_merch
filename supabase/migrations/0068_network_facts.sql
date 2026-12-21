-- The network profile suggested from the company's own work (founder, 21 Dec 2026).
-- merch.network_facts() is the only code that reads workspace tables for the network profile: it returns counts,
-- medians and percentiles over the last 24 months and the free text of categories and compositions with how many
-- POs and customers carry each. It returns no customer, party, style code, PO number, price or single order.
-- lib/network/facts.ts maps it to the profile's own codes and bands and drops anything under the thresholds;
-- only those codes and bands can reach the profile, and only through the person's draft or their standing
-- choice to keep the profile fresh (network_profiles.auto_refresh).

alter table merch.network_profiles
  add column if not exists facts jsonb,                 -- the latest suggestions with their basis (codes and bands only)
  add column if not exists facts_at timestamptz,
  add column if not exists auto_refresh boolean not null default false,
  add column if not exists auto_refresh_by_name text,
  add column if not exists auto_refresh_at timestamptz,
  add column if not exists auto_values jsonb,           -- what the last refresh put in the draft, so a person's edits are kept
  add column if not exists refreshed_at timestamptz,    -- last automatic republish
  add column if not exists refresh_error text;

create or replace function merch.network_facts(p_tenant uuid)
returns jsonb language sql stable security definer set search_path = merch, public as $$
  with o as (
    select * from merch.orders where tenant_id = p_tenant and created_at > now() - interval '24 months' and coalesce(status, '') <> 'cancelled'
  ), s as (
    select * from merch.styles where tenant_id = p_tenant and created_at > now() - interval '24 months' and coalesce(status, '') <> 'dropped'
  ), lines as (
    select lower(trim(coalesce(category, '') || ' ' || coalesce(description, ''))) t, customer_id c, 'po' k from o
    union all
    select lower(trim(coalesce(category, '') || ' ' || coalesce(name, ''))) t, customer_id c, 'style' k from s
  ), comps as (
    select lower(composition) t, customer_id c from o where coalesce(composition, '') <> ''
    union all
    select lower(m.composition), st.customer_id
    from merch.materials m join s st on st.id = m.style_id
    where m.tenant_id = p_tenant and m.kind = 'fabric' and coalesce(m.composition, '') <> ''
  ), months as (
    select date_trunc('month', coalesce(x.actual_date, o.created_at::date)) mo, sum(o.qty) q
    from o left join merch.milestones x on x.order_id = o.id and x.key = 'exf'
    where o.qty > 0 group by 1
  ), lead as (
    select (x.actual_date - o.created_at::date) d from o join merch.milestones x on x.order_id = o.id and x.key = 'exf' and x.actual_date is not null
  ), dev as (
    select (coalesce(sm.received_at::date, sm.reviewed_at::date) - st.created_at::date) d
    from merch.samples sm join s st on st.id = sm.style_id
    where sm.tenant_id = p_tenant and sm.type = 'pp' and coalesce(sm.received_at, sm.reviewed_at) is not null
  )
  select jsonb_build_object(
    'pos', (select count(*) from o),
    'styles', (select count(*) from s),
    'customers', (select count(distinct c) from lines where c is not null),
    'lines', coalesce((select jsonb_agg(jsonb_build_object('t', t, 'n', n, 'c', cs)) from (select t, count(*) n, count(distinct c) cs from lines where t <> '' group by t) z), '[]'),
    'compositions', coalesce((select jsonb_agg(jsonb_build_object('t', t, 'n', n, 'c', cs)) from (select t, count(*) n, count(distinct c) cs from comps where trim(t) <> '' group by t) z), '[]'),
    'markets', coalesce((select jsonb_agg(jsonb_build_object('v', destination, 'n', n, 'c', cs)) from (select destination, count(*) n, count(distinct customer_id) cs from o where destination ~ '^[A-Z]{2}$' group by 1) z), '[]'),
    'incoterms', coalesce((select jsonb_agg(jsonb_build_object('v', v, 'n', n, 'c', cs)) from (select upper(incoterm) v, count(*) n, count(distinct customer_id) cs from o where coalesce(incoterm, '') <> '' group by 1) z), '[]'),
    'ports', coalesce((select jsonb_agg(jsonb_build_object('v', v, 'n', n, 'c', cs)) from (select initcap(trim(pol)) v, count(*) n, count(distinct customer_id) cs from o where coalesce(trim(pol), '') <> '' group by 1) z), '[]'),
    'qty_p10', (select percentile_cont(0.1) within group (order by qty) from o where qty > 0),
    'qty_n', (select count(*) from o where qty > 0),
    'month_p75', (select percentile_cont(0.75) within group (order by q) from months),
    'months_n', (select count(*) from months),
    'lead_median', (select percentile_cont(0.5) within group (order by d) from lead where d between 1 and 365),
    'lead_n', (select count(*) from lead where d between 1 and 365),
    'dev_median', (select percentile_cont(0.5) within group (order by d) from dev where d between 1 and 365),
    'dev_n', (select count(*) from dev where d between 1 and 365),
    'last_activity', greatest(
      (select max(updated_at) from merch.orders where tenant_id = p_tenant),
      (select max(updated_at) from merch.styles where tenant_id = p_tenant),
      (select max(updated_at) from merch.samples where tenant_id = p_tenant),
      (select max(updated_at) from merch.milestones where tenant_id = p_tenant))
  )
$$;

revoke all on function merch.network_facts(uuid) from public, anon, authenticated;
grant execute on function merch.network_facts(uuid) to service_role;
