// The copy list a draft starts with (founder, 15 Dec 2026): people at the recipient company and colleagues in our
// own company, preloaded from the message being answered, our last email to that company on the same PO or style,
// and the people there who handle the subject (rankCc in lib/contact-route.ts). The agent may change it through
// queue_draft; a person sees each name with its reason and changes it before approval. Service role only.
import type { SupabaseClient } from '@supabase/supabase-js';
import { addressesIn, ccFor, rankCc, validEmail, type CcPick, type RouteContact } from './contact-route';

type Client = SupabaseClient<any, 'merch', any>; // eslint-disable-line @typescript-eslint/no-explicit-any
export type TeamMail = { userId: string; email: string; name: string | null };

// Our colleagues' addresses: each member's connected mailbox and their sign-in email. Partners are not colleagues.
export async function teamMail(admin: Client, tenantId: string): Promise<TeamMail[]> {
  const [{ data: ms }, { data: chs }] = await Promise.all([
    admin.from('memberships').select('user_id, display_name, role').eq('tenant_id', tenantId).neq('role', 'partner'),
    admin.from('channels').select('owner_user_id, account').eq('tenant_id', tenantId).in('kind', ['email_gmail', 'email_m365']).not('account', 'is', null),
  ]);
  const members = (ms || []).filter((m) => m.user_id);
  const logins = await Promise.all(members.map((m) => admin.auth.admin.getUserById(m.user_id as string).then((r) => r.data?.user?.email || null).catch(() => null)));
  const out: TeamMail[] = [], seen = new Set<string>();
  members.forEach((m, i) => {
    const mine = (chs || []).filter((c) => c.owner_user_id === m.user_id).map((c) => String(c.account));
    for (const e of [...mine, logins[i]]) {
      const x = (e || '').trim().toLowerCase();
      if (!validEmail(x) || seen.has(x)) continue;
      seen.add(x); out.push({ userId: m.user_id as string, email: x, name: (m.display_name as string | null) || null });
    }
  });
  return out;
}

export async function suggestCc(admin: Client, tenantId: string, d: { partyId: string | null; stream: string; orderId?: string | null; styleId?: string | null; sourceMessageId?: string | null; to: string | null; toContactId?: string | null; from?: string | null; team?: TeamMail[] }): Promise<CcPick[]> {
  if (!d.partyId) return [];
  const T = tenantId;
  const [{ data: cs }, team, { data: src }] = await Promise.all([
    admin.from('contacts').select('id, name, email, is_primary, streams').eq('tenant_id', T).eq('party_id', d.partyId),
    d.team ? Promise.resolve(d.team) : teamMail(admin, T),
    d.sourceMessageId ? admin.from('messages').select('raw, from_addr, channels(account)').eq('tenant_id', T).eq('id', d.sourceMessageId).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const contacts = (cs || []) as RouteContact[];
  const raw = ((src as { raw?: { gmail?: { to?: string; cc?: string }; m365?: { to?: string; cc?: string } } } | null)?.raw) || {};
  const g = raw.gmail || raw.m365 || {};
  const box = (src as { channels?: { account?: string | null } | null } | null)?.channels?.account || d.from || null;
  // our last sent email to that company on the same PO or style, else on the same subject: who we copied then
  let q = admin.from('messages').select('to_addr').eq('tenant_id', T).eq('party_id', d.partyId).eq('direction', 'out').not('sent_at', 'is', null);
  q = d.orderId ? q.eq('order_id', d.orderId) : d.styleId ? q.eq('style_id', d.styleId) : q.eq('stream', d.stream);
  const { data: last } = await q.order('sent_at', { ascending: false }).limit(1).maybeSingle();
  const before = (((last?.to_addr as string[] | null) || []).slice(1)).map((x) => String(x).toLowerCase());
  return rankCc({
    thread: [...addressesIn(g.to), ...addressesIn(g.cc)],
    before,
    subject: ccFor(contacts, d.stream, d.toContactId || null).map((c) => String(c.email)),
    party: contacts.filter((c) => validEmail(c.email)).map((c) => ({ email: String(c.email).trim(), name: c.name || null })),
    team: team.map((m) => ({ email: m.email, name: m.name })),
    to: d.to || (src as { from_addr?: string | null } | null)?.from_addr || null,
    from: box,
  });
}

export const ccFields = (picks: CcPick[]) => ({
  cc_addrs: picks.map((p) => p.email),
  cc_why: Object.fromEntries(picks.map((p) => [p.email, { why: p.why, name: p.name, team: p.team }])),
});

// Addresses a person or the agent may copy on a draft to this party: its contacts and our colleagues.
export async function ccAllowed(admin: Client, tenantId: string, partyId: string, team?: TeamMail[]) {
  const [{ data: cs }, tm] = await Promise.all([
    admin.from('contacts').select('name, email').eq('tenant_id', tenantId).eq('party_id', partyId).not('email', 'is', null),
    team ? Promise.resolve(team) : teamMail(admin, tenantId),
  ]);
  const m = new Map<string, { name: string | null; team: boolean }>();
  for (const t of tm) m.set(t.email, { name: t.name, team: true });
  for (const c of cs || []) if (validEmail(c.email)) m.set(String(c.email).trim().toLowerCase(), { name: (c.name as string | null) || null, team: false });
  return m;
}
