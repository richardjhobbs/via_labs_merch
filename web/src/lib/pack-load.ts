import { pickContact, validEmail, type RouteContact } from '@/lib/contact-route';
// What the pack page and its draft action read (lib/pack.ts): the newest confirmed tech pack of the style, the
// answers a person has confirmed on it, and, for one supplier, the materials that supplier provides. Read with the
// caller's client, so a person's own access decides what they can build a pack from.
import type { SupabaseClient } from '@supabase/supabase-js';
import { getStyle } from './styles';
import { styleRecords, techPackVersions } from './records';
import { listMaterials } from './samples';
import { buildPack, extractFor, packFiles, type Clarification, type Pack, type PackFile } from './pack';

type Client = SupabaseClient<any, 'merch', any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const CUSTOMER = ['brand', 'retailer', 'store', 'buying_office', 'trading'];

export async function loadPack(sb: Client, tenantId: string, styleId: string, partyId: string | null, own: boolean) {
  const s = await getStyle(tenantId, styleId, sb);
  if (!s) return { style: null, pack: null as Pack | null, party: null, isCustomer: false, version: null, recordId: null, open: 0, unchecked: 0, supplies: [] as { kind: string; item: string }[], canExtract: false, files: [] as PackFile[] };
  const [records, materials, { data: party }] = await Promise.all([
    styleRecords(sb, tenantId, styleId),
    listMaterials(tenantId, styleId, sb),
    partyId && /^[0-9a-f-]{36}$/i.test(partyId) ? sb.from('parties').select('id, name, kind, lang').eq('tenant_id', tenantId).eq('id', partyId).is('archived_at', null).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const latest = techPackVersions(records)[0] || null;
  const { data: fs } = latest ? await sb.from('record_findings').select('area, ref, detail, answer, status, decided_at, proposed_answer').eq('tenant_id', tenantId).eq('record_id', latest.id).order('created_at') : { data: [] };
  const rows = (fs || []) as (Clarification & { status: string; proposed_answer: string | null })[];
  const clar = rows.filter((f) => f.status === 'answered' && f.answer).map(({ area, ref, detail, answer, decided_at }) => ({ area, ref, detail, answer, decided_at }));
  const live = rows.filter((f) => f.status === 'open' || f.status === 'asked');
  const supplies = party ? materials.filter((m) => m.supplier_id === party.id && m.status !== 'rejected' && m.status !== 'not_needed').map((m) => ({ kind: m.kind, item: m.item })) : [];
  const full = latest?.parsed ? buildPack({ code: s.code, name: s.name }, latest.version, latest.parsed, clar) : null;
  // an extract with nothing in it is no pack: never fall back to the whole tech pack for a supplier
  const pack = !full ? null : own ? (supplies.length ? extractFor(full, supplies) : null) : full;
  return { style: s, pack, party: party as { id: string; name: string; kind: string; lang: string | null } | null, isCustomer: !!party && CUSTOMER.includes(party.kind), version: latest?.version ?? null, recordId: latest?.id ?? null, open: live.length, unchecked: live.filter((f) => f.proposed_answer).length, supplies, canExtract: supplies.length > 0, files: pack ? packFiles(records, own, latest?.id ?? null) : [] };
}

// How the pack's draft would travel: as new mail from the person's own connected mailbox to the party's contact
// (the primary one first). Either may be missing; the draft is then approved and waits, as any draft with no route.
export async function packRoute(sb: Client, tenantId: string, userId: string, partyId: string, stream?: string | null) {
  const [{ data: chs }, { data: cs }] = await Promise.all([
    sb.from('channels').select('id, kind, account, status').eq('tenant_id', tenantId).eq('owner_user_id', userId).in('kind', ['email_gmail', 'email_m365']).eq('status', 'connected').order('created_at').limit(1),
    sb.from('contacts').select('id, name, email, is_primary, streams').eq('tenant_id', tenantId).eq('party_id', partyId),
  ]);
  const box = (chs || [])[0] as { id: string; kind: string; account: string | null } | undefined;
  // the person who handles this subject at that company, else the main contact (lib/contact-route.ts)
  const c = pickContact((cs || []) as RouteContact[], stream);
  const to = c && validEmail(c.email) ? String(c.email).trim().toLowerCase() : null;
  return { box: box || null, to, contactId: (c?.id || null) as string | null, contactName: (c?.name || null) as string | null };
}
