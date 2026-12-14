-- Merch Watch people signals (founder, 13 Dec 2026, after the first live run): "seen" is per company and VIA Labs
-- staff are not counted; tabs_7d is dropped (nav_seen holds a row per tab from a person's first visit, so it counted
-- every tab for everyone). Replaces watch_rollup from 0049; everything else in 0049 stands.
-- When a person was last seen in THIS company: the newest tab they opened in it (nav_seen, per company, since
-- migration 0047); for someone with no tab record there yet, their last session anywhere. Sessions are not per
-- company, and VIA Labs staff keep persistent cookies that never update them, so staff are left out of every
-- people signal and nobody is counted active in one company for using another.
create or replace function merch.watch_seen(p_tenant uuid, p_user uuid) returns timestamptz
language sql stable security definer set search_path = merch as $$
  select coalesce(
    (select max(v.seen_at) from nav_seen v where v.tenant_id = p_tenant and v.user_id = p_user),
    (select max(x.last_seen_at) from sessions x where x.user_id = p_user));
$$;
revoke all on function merch.watch_seen(uuid, uuid) from public, anon, authenticated;

create or replace function merch.watch_rollup() returns integer
language plpgsql security definer set search_path = merch, public as $$
declare tn record; n integer := 0; s jsonb; d date := (now() at time zone 'utc')::date;
begin
  for tn in select id, kind, plan, settings, created_at from merch.tenants loop
    select jsonb_build_object(
      'age_days', floor(extract(epoch from now() - tn.created_at) / 86400)::int,
      'kind', tn.kind::text,
      'plan', tn.plan,
      'demo', coalesce((tn.settings->>'demo')::boolean, false),
      'dev_track', coalesce((tn.settings #>> '{tracks,development}')::boolean, false),
      'addon_esg', coalesce((tn.settings #>> '{addons,esg}')::boolean, false),
      'addon_brief', coalesce((tn.settings #>> '{addons,brief_tech_pack}')::boolean, false),
      -- people, by role only
      'people', (select count(*) from memberships m where m.tenant_id = tn.id and m.role <> 'partner' and m.user_id not in (select user_id from platform_admins)),
      'partners', (select count(*) from memberships m where m.tenant_id = tn.id and m.role = 'partner'),
      'owners', (select count(*) from memberships m where m.tenant_id = tn.id and m.role = 'owner'),
      -- no row (no owner outside VIA Labs staff) gives null, not the company's age
      'owner_last_seen_days', (select floor(extract(epoch from now() - greatest(tn.created_at, max(merch.watch_seen(tn.id, m.user_id)))) / 86400)::int from memberships m where m.tenant_id = tn.id and m.role = 'owner' and m.user_id not in (select user_id from platform_admins) having count(*) > 0),
      'active_people_1d', (select count(*) from memberships m where m.tenant_id = tn.id and m.role <> 'partner' and m.user_id not in (select user_id from platform_admins) and merch.watch_seen(tn.id, m.user_id) > now() - interval '1 day'),
      'active_people_7d', (select count(*) from memberships m where m.tenant_id = tn.id and m.role <> 'partner' and m.user_id not in (select user_id from platform_admins) and merch.watch_seen(tn.id, m.user_id) > now() - interval '7 days'),
      'invites_pending', (select count(*) from invites i where i.tenant_id = tn.id and i.accepted_at is null and i.expires_at > now()),
      'invites_stale', (select count(*) from invites i where i.tenant_id = tn.id and i.accepted_at is null and i.expires_at > now() and i.created_at < now() - interval '7 days'),
      -- agents
      'runs_24h', (select count(*) from agent_runs r where r.tenant_id = tn.id and r.created_at > now() - interval '1 day'),
      'run_errors_24h', (select count(*) from agent_runs r where r.tenant_id = tn.id and r.created_at > now() - interval '1 day' and r.error is not null),
      'key_errors_24h', (select count(*) from agent_runs r where r.tenant_id = tn.id and r.created_at > now() - interval '1 day' and r.error ~ '(authentication_error|invalid x-api-key|permission_error)'),
      'chat_runs_24h', (select count(*) from agent_runs r where r.tenant_id = tn.id and r.created_at > now() - interval '1 day' and r.trigger = 'chat'),
      'chat_p95_ms_24h', (select percentile_disc(0.95) within group (order by r.ms) from agent_runs r where r.tenant_id = tn.id and r.created_at > now() - interval '1 day' and r.trigger = 'chat' and r.ms is not null),
      'mcp_calls_24h', (select count(*) from agent_runs r where r.tenant_id = tn.id and r.created_at > now() - interval '1 day' and r.trigger = 'mcp'),
      'mcp_tokens_live', (select count(*) from mcp_tokens k where k.tenant_id = tn.id and k.revoked_at is null and k.expires_at > now())
    ) || jsonb_build_object(  -- split: a call takes at most 100 arguments
      'cost_24h', coalesce((select round(sum(r.cost_usd)::numeric, 4) from agent_runs r where r.tenant_id = tn.id and r.created_at > now() - interval '1 day'), 0),
      'cost_7d_avg', coalesce((select round((sum(u.cost_usd) / 7)::numeric, 4) from usage_daily u where u.tenant_id = tn.id and u.day >= d - 7 and u.day < d), 0),
      -- the approval queue
      'drafts_queued', (select count(*) from drafts x where x.tenant_id = tn.id and x.status = 'queued'),
      'drafts_queued_48h', (select count(*) from drafts x where x.tenant_id = tn.id and x.status = 'queued' and x.created_at < now() - interval '48 hours'),
      'oldest_queued_h', (select floor(extract(epoch from now() - min(x.created_at)) / 3600)::int from drafts x where x.tenant_id = tn.id and x.status = 'queued'),
      'drafts_escalated', (select count(*) from drafts x where x.tenant_id = tn.id and x.status = 'escalated'),
      'drafts_approved_7d', (select count(*) from drafts x where x.tenant_id = tn.id and x.decided_at > now() - interval '7 days' and x.status in ('approved', 'sent')),
      'drafts_rejected_7d', (select count(*) from drafts x where x.tenant_id = tn.id and x.decided_at > now() - interval '7 days' and x.status = 'rejected'),
      'drafts_edited_7d', (select count(*) from drafts x where x.tenant_id = tn.id and x.decided_at > now() - interval '7 days' and x.edited),
      'drafts_approved_unsent', (select count(*) from drafts x where x.tenant_id = tn.id and x.status = 'approved' and x.decided_at < now() - interval '1 hour'),
      -- channels
      'channels_connected', (select count(*) from channels c where c.tenant_id = tn.id and c.status = 'connected'),
      'channels_broken', (select count(*) from channels c where c.tenant_id = tn.id and c.status in ('reauth', 'error')),
      'mail_stale', (select count(*) from channels c where c.tenant_id = tn.id and c.status = 'connected' and c.kind in ('email_gmail', 'email_m365') and (c.last_sync_at is null or c.last_sync_at < now() - interval '6 hours')),
      'messages_in_24h', (select count(*) from messages x where x.tenant_id = tn.id and x.direction = 'in' and x.created_at > now() - interval '1 day'),
      'messages_out_24h', (select count(*) from messages x where x.tenant_id = tn.id and x.direction = 'out' and x.created_at > now() - interval '1 day'),
      'messages_in_7d', (select count(*) from messages x where x.tenant_id = tn.id and x.direction = 'in' and x.created_at > now() - interval '7 days'),
      'messages_unprocessed_1h', (select count(*) from messages x where x.tenant_id = tn.id and x.direction = 'in' and x.processed_at is null and x.created_at < now() - interval '1 hour' and x.created_at > now() - interval '7 days'),
      -- records and work
      'records_failed_7d', (select count(*) from records x where x.tenant_id = tn.id and x.read_status = 'failed' and x.created_at > now() - interval '7 days'),
      'records_pending_1h', (select count(*) from records x where x.tenant_id = tn.id and x.read_status = 'pending' and x.created_at < now() - interval '1 hour'),
      'records_30d', (select count(*) from records x where x.tenant_id = tn.id and x.created_at > now() - interval '30 days'),
      'styles_30d', (select count(*) from styles x where x.tenant_id = tn.id and x.created_at > now() - interval '30 days'),
      'orders_30d', (select count(*) from orders x where x.tenant_id = tn.id and x.created_at > now() - interval '30 days'),
      'parties_no_contact', (select count(*) from parties p where p.tenant_id = tn.id and p.archived_at is null and not exists (select 1 from contacts c where c.party_id = p.id)),
      -- the safety net and support
      'alerts_open', (select count(*) from alerts a where a.tenant_id = tn.id and a.status = 'open'),
      'alerts_escalated', (select count(*) from alerts a where a.tenant_id = tn.id and a.status = 'open' and a.escalated_at is not null),
      'alerts_dismissed_7d', (select count(*) from alerts a where a.tenant_id = tn.id and a.status = 'dismissed' and a.resolved_at > now() - interval '7 days'),
      'send_failed_open', (select count(*) from alerts a where a.tenant_id = tn.id and a.status = 'open' and a.kind = 'send_failed'),
      'tickets_open', (select count(*) from support_tickets k where k.tenant_id = tn.id and k.status not in ('shipped', 'declined', 'closed')),
      'tickets_7d', (select count(*) from support_tickets k where k.tenant_id = tn.id and k.created_at > now() - interval '7 days'),
      'tickets_waiting_on_via', (select count(*) from support_tickets k where k.tenant_id = tn.id and k.status in ('open', 'with_via') and coalesce(k.via_activity_at, k.created_at) < coalesce(k.person_activity_at, k.created_at) and coalesce(k.person_activity_at, k.created_at) < now() - interval '24 hours')
    ) into s;
    insert into merch.watch_signals (tenant_id, day, signals, computed_at) values (tn.id, d, s, now())
      on conflict (tenant_id, day) do update set signals = excluded.signals, computed_at = excluded.computed_at;
    n := n + 1;
  end loop;
  delete from merch.watch_signals where day < d - 90;
  return n;
end $$;
