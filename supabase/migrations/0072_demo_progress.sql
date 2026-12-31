-- A demo company's orders complete their steps as dates pass, so its pages and emails keep moving between refreshes.
-- Only for companies with tenants.settings.demo = true and settings.demo_progress = true (Meridian Sourcing).
-- Each open milestone is completed on its reported or planned date, after the steps it depends on. About one in eight
-- (fixed per milestone) comes in four days late, so the demo always has a few exceptions to show. An order whose ship
-- date is a week behind it is closed as shipped. Runs daily at 20:30 UTC (04:30 in Hong Kong), before the morning brief
-- is written. Dates only: no message, draft or sample is written, and no other company is ever touched.
create or replace function merch.demo_progress(p_tenant uuid) returns jsonb
language plpgsql security definer set search_path = merch, public as $$
declare
  s jsonb; t date; o record; m record; d date; up date; waiting int; n int := 0; closed int := 0; touched uuid[] := '{}';
begin
  select settings, (now() at time zone coalesce(tz, 'UTC'))::date into s, t from merch.tenants where id = p_tenant;
  if coalesce((s->>'demo')::boolean, false) is not true or coalesce((s->>'demo_progress')::boolean, false) is not true then
    raise exception 'not a demo company with demo_progress on';
  end if;
  for o in select id from merch.orders where tenant_id = p_tenant and status = 'open' loop
    -- in the order of the critical path; dependencies as DEPS in web/src/lib/core/path.ts
    for m in
      select x.id, x.key::text as key, coalesce(x.expected_date, x.plan_date) as due, dep.keys
      from (values ('fabric', 1, '{}'::text[]), ('labdip', 2, '{}'), ('fit', 3, '{}'), ('pp', 4, '{fabric,labdip,fit}'), ('cut', 5, '{pp,fabric}'),
                   ('top', 6, '{cut}'), ('inline', 7, '{cut}'), ('final', 8, '{inline}'), ('exf', 9, '{final}'), ('etd', 10, '{exf}'), ('eta', 11, '{etd}')) as dep(key, pos, keys)
      join merch.milestones x on x.key::text = dep.key and x.order_id = o.id and x.tenant_id = p_tenant
      where x.actual_date is null order by dep.pos
    loop
      select max(actual_date), count(*) filter (where actual_date is null) into up, waiting
        from merch.milestones where order_id = o.id and key::text = any(m.keys);
      if waiting > 0 then continue; end if;
      d := greatest(m.due + case when mod(abs(hashtext(m.id::text)::bigint), 8) = 0 then 4 else 0 end, up);
      if d >= t then continue; end if;
      update merch.milestones set actual_date = d, updated_at = now() where id = m.id;
      n := n + 1;
      if not o.id = any(touched) then touched := touched || o.id; end if;
    end loop;
    update merch.orders set status = 'shipped' where id = o.id
      and exists (select 1 from merch.milestones where order_id = o.id and key::text = 'etd' and actual_date < t - 7);
    if found then closed := closed + 1; touched := array_remove(touched, o.id); end if;
  end loop;
  if n > 0 or closed > 0 then
    perform merch.ledger_append(p_tenant, 'Workspace', 'Demo progress', null, null, null, null,
      n || ' order steps completed on their dates, ' || closed || ' orders shipped (demo company)', 'AUTO', false, '{}'::jsonb);
  end if;
  -- the order agents read the new dates, so My day agrees with the email
  perform merch.q_send('merch_agent_runs', jsonb_build_object('type', 'brief', 'tenant_id', p_tenant, 'order_id', x, 'reason', 'demo progress')) from unnest(touched) x;
  return jsonb_build_object('completed', n, 'orders', coalesce(array_length(touched, 1), 0), 'shipped', closed);
end $$;

create or replace function merch.demo_progress_all() returns void
language plpgsql security definer set search_path = merch, public as $$
declare r record;
begin
  for r in select id from merch.tenants where settings->>'demo' = 'true' and settings->>'demo_progress' = 'true' loop
    perform merch.demo_progress(r.id);
  end loop;
end $$;

revoke all on function merch.demo_progress(uuid) from public, anon, authenticated;
revoke all on function merch.demo_progress_all() from public, anon, authenticated;
select cron.schedule('merch_demo_progress', '30 20 * * *', $$select merch.demo_progress_all()$$);
