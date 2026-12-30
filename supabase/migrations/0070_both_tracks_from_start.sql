-- Every company has both tracks from the start (founder, 30 Dec 2026): development and production are created
-- together, and the owner or a manager decides whether a merchandiser works in both or only one.
-- New members start with both; an invite that names tracks still wins (app/invite/[token]/page.tsx).
alter table merch.memberships alter column tracks set default '{production,development}';

-- Companies whose development was never decided get it. A company switched off on purpose (false) is left alone,
-- and a network-only company has no workspace, so it carries neither.
do $$
declare r record;
begin
  for r in select id, name from merch.tenants
           where settings #> '{tracks,development}' is null and not coalesce((settings->>'network_only')::boolean, false) loop
    update merch.tenants
       set settings = jsonb_set(coalesce(settings, '{}'::jsonb), '{tracks}', coalesce(settings->'tracks', '{}'::jsonb) || '{"development": true}'::jsonb)
     where id = r.id;
    perform merch.ledger_append(p_tenant => r.id, p_channel => 'Console', p_actor => 'VIA Labs', p_actor_user => null, p_counterparty => null,
      p_stream => 'Setup', p_order => null, p_what => 'Switched on the development track: every company has both tracks', p_gate => 'ADMIN', p_gated => true,
      p_ref => '{"track":"development","migration":"0070"}'::jsonb, p_track => 'development');
  end loop;

  -- Owners and managers who joined after the switch, or before it existed, never received the track.
  for r in select m.id, m.tenant_id, m.display_name from merch.memberships m join merch.tenants t on t.id = m.tenant_id
           where m.role in ('owner', 'manager') and not ('development' = any(m.tracks))
             and coalesce((t.settings #>> '{tracks,development}')::boolean, false) loop
    update merch.memberships set tracks = '{production,development}' where id = r.id;
    perform merch.ledger_append(p_tenant => r.tenant_id, p_channel => 'Console', p_actor => 'VIA Labs', p_actor_user => null, p_counterparty => r.display_name,
      p_stream => 'Setup', p_order => null, p_what => coalesce(r.display_name, 'Member') || ': tracks production and development', p_gate => 'ADMIN', p_gated => true,
      p_ref => jsonb_build_object('membership_id', r.id, 'migration', '0070'), p_track => 'development');
  end loop;
end $$;
