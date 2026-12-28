// The company's set-up as it stands, for an owner or manager asking the company's agent how something is
// configured or how to change it (tool get_setup, chat only). Read under the service role, one company.
// Never here: bank accounts (not even a count: agents read nothing from that table), sealed channel tokens, MCP token hashes, message or order content.
import type { SupabaseClient } from '@supabase/supabase-js';
import { hoursOf } from '@/lib/work-hours';
import { GUIDE } from '@/lib/setup-guide';

type Client = SupabaseClient<any, 'merch', any>; // eslint-disable-line @typescript-eslint/no-explicit-any
type S = { tracks?: { development?: boolean }; addons?: Record<string, boolean>; features?: Record<string, boolean>; private_members?: boolean; agents?: { daily_cap_usd?: number } };

export async function setupState(sb: Client, T: string, opts: { team: boolean }) {
  const now = new Date().toISOString();
  const [{ data: tn }, { data: agents }, { data: gates }, { data: members }, { data: invites }, { data: channels }, { data: parties }, { data: contacts }, { data: lessons }, { count: docs }, { data: grants }, { data: tokens }, { data: programmes }] = await Promise.all([
    sb.from('tenants').select('name, slug, tz, currency, settings').eq('id', T).single(),
    sb.from('agents').select('id, name, layer, scope_kind, status, soul, desk_rule, ceilings, person_id').eq('tenant_id', T).neq('layer', 'order').neq('status', 'closed'),
    sb.from('gates').select('track, stream, level, locked').eq('tenant_id', T).order('track').order('stream'),
    sb.from('memberships').select('id, user_id, role, display_name, title, scopes, tracks, tz').eq('tenant_id', T),
    sb.from('invites').select('email, role, display_name, expires_at').eq('tenant_id', T).is('accepted_at', null).gt('expires_at', now),
    sb.from('channels').select('kind, name, account, status, error, owner_user_id, last_sync_at, config').eq('tenant_id', T),
    sb.from('parties').select('id, name, kind, country, archived_at').eq('tenant_id', T).is('archived_at', null),
    sb.from('contacts').select('party_id, email').eq('tenant_id', T),
    sb.from('agent_lessons').select('status, scope').eq('tenant_id', T).in('status', ['proposed', 'confirmed']),
    sb.from('knowledge_docs').select('id', { count: 'exact', head: true }).eq('tenant_id', T),
    sb.from('support_access').select('status, expires_at').eq('tenant_id', T).order('requested_at', { ascending: false }).limit(5),
    sb.from('mcp_tokens').select('membership_id, writes, expires_at, revoked_at').eq('tenant_id', T).is('revoked_at', null).gt('expires_at', now),
    sb.from('esg_programmes').select('name, status').eq('tenant_id', T),
  ]);
  const s = ((tn?.settings || {}) as S);
  const dev = !!s.tracks?.development, esg = !!s.addons?.esg;
  const people = (members || []).filter((m) => m.role !== 'partner');
  const person = (id: string | null) => people.find((m) => m.id === id)?.display_name || null;
  const byUser = (uid: string | null) => people.find((m) => m.user_id === uid)?.display_name || null;
  const partyName = (id: string) => (parties || []).find((p) => p.id === id)?.name || id;
  const main = (agents || []).find((a) => a.layer === 'manager' && a.scope_kind === 'tenant');
  const withContact = new Set((contacts || []).filter((c) => c.email).map((c) => c.party_id as string));
  const h = hoursOf(tn?.tz as string, tn?.settings);
  const base = `/app/${tn?.slug}`;
  return {
    company: { name: tn?.name, time_zone: tn?.tz, currency: tn?.currency },
    switched_on_by_via_labs: { development_track: dev, addons: Object.entries(s.addons || {}).filter(([, v]) => v).map(([k]) => k), features: Object.entries(s.features || {}).filter(([, v]) => v).map(([k]) => k), private_member_list: !!s.private_members },
    agent: { name: main?.name, working_instructions: (main?.soul as string) || null, daily_spending_limit_usd: Number(s.agents?.daily_cap_usd) || null },
    desks: (agents || []).filter((a) => a.layer === 'desk').map((d) => {
      const r = (d.desk_rule || {}) as { by?: string; ids?: string[]; categories?: string[]; order_ids?: string[] };
      return { name: d.name, status: d.status, senior_merchandiser: opts.team ? person(d.person_id as string | null) : undefined, groups_orders_by: r.by, covers: r.by === 'category' ? r.categories : r.by === 'list' ? `${(r.order_ids || []).length} chosen orders` : (r.ids || []).map(partyName), ceilings: d.ceilings || {} };
    }),
    autonomy: (gates || []).filter((g) => dev || g.track === 'production').map((g) => ({ track: g.track, stream: g.stream, level: `L${g.level}`, capped: g.locked ? true : undefined })),
    working_hours: { time_zone: h.tz, days_mon1_sun7: h.days, start: h.start, end: h.end },
    team: opts.team ? {
      members: people.map((m) => ({ name: m.display_name, role: m.role, title: m.title, tracks: m.tracks, customers: ((m.scopes as { parties?: string[] } | null)?.parties || []).map(partyName), own_time_zone: m.tz || null })),
      partners: (members || []).filter((m) => m.role === 'partner').length,
      invitations_waiting: (invites || []).map((i) => ({ name: i.display_name, email: i.email, role: i.role, expires: i.expires_at })),
    } : 'This company keeps its member list private: only the owner sees the team.',
    connections: (channels || []).map((c) => ({ kind: c.kind, connector: (c.config as { connector?: string } | null)?.connector, name: c.name, account: c.account, status: c.status, problem: c.error || undefined, connected_by: opts.team ? byUser(c.owner_user_id as string | null) : undefined, last_read: c.last_sync_at })),
    customers_and_suppliers: {
      total: (parties || []).length,
      with_no_contact_email: (parties || []).filter((p) => !withContact.has(p.id as string)).map((p) => p.name).slice(0, 40),
      with_no_country: (parties || []).filter((p) => !p.country).map((p) => p.name).slice(0, 40),
    },
    learning: { lessons_waiting_for_confirmation: (lessons || []).filter((l) => l.status === 'proposed').length, lessons_confirmed: (lessons || []).filter((l) => l.status === 'confirmed').length, library_documents: docs || 0 },
    compliance: esg ? { programmes: (programmes || []).map((p) => ({ name: p.name, status: p.status })) } : 'Add-on not switched on.',
    own_agents: { live_tokens: (tokens || []).length, tokens_that_may_queue_drafts: (tokens || []).filter((t) => t.writes).length },
    via_labs_access: (grants || []).some((g) => g.status === 'granted' && g.expires_at && (g.expires_at as string) > now) ? 'granted, running' : (grants || []).some((g) => g.status === 'requested') ? 'a request is waiting for your answer' : 'none: VIA Labs cannot open your records',
    // the guide, in English: what each area is for, who may change it, the steps and the page
    guide: GUIDE.map((g) => ({ area: g.title, available: !g.needs || (g.needs === 'development' ? dev : g.needs === 'network' ? !!s.features?.network_profile : esg), what_it_is_for: g.what, who: g.who, steps: g.steps, outcome: g.outcome, page: `${base}${g.path}` })),
    full_guide_for_people: `/support/${tn?.slug}/setup`,
  };
}
