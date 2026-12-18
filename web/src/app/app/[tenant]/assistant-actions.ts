'use server';
// The assistant panel's server actions: ask the company's agent, decide a draft it queued.
import { revalidatePath } from 'next/cache';
import { requireTenant, scopeOf } from '@/lib/tenant';
import { runAgent } from '@/lib/agents/run';
import { hasLlm, extract, recordUsage, type ModelErrorKind } from '@/lib/llm';
import { documentContent, sortByName, SortSchema, SORT_SYSTEM, type Sorted } from '@/lib/documents';
import { decideDraft } from '@/lib/drafts';
import type { DraftRef } from '@/lib/agents/tools';
import type { PartyFill } from '@/lib/party-fill';
import { supabaseServer, supabaseAdmin } from '@/lib/supabase/server';
import { hasFeature, type TenantSettings } from '@/lib/features';
import { kindCanPublish } from '@/lib/network/profile-db';
import { memberTracks, currentTrack } from '@/lib/tracks';
import { getOrder } from '@/lib/orders';

export type ChatTurn = { role: 'user' | 'assistant'; text: string };
export type ChatDraft = DraftRef & { cc?: string[]; body?: string; body_en?: string | null; to?: string | null; lang?: string | null; files?: string[] };
export type AskResult = { text: string; calls: { name: string; ok: boolean; ms: number }[]; drafts: ChatDraft[]; nav: { screen: string; id?: string; fill?: PartyFill } | null; error?: string; errorKind?: ModelErrorKind };

export async function askAgent(slug: string, history: ChatTurn[], question: string, lang: string, page: string): Promise<AskResult> {
  const { tenant, membership, user } = await requireTenant(slug);
  if (!hasLlm()) return { text: '', calls: [], drafts: [], nav: null, error: 'ANTHROPIC_API_KEY is not set in the Vercel project.' };
  const messages = [...history.slice(-12).map((h) => ({ role: h.role, content: h.text })), { role: 'user' as const, content: question }];
  const sb = await supabaseServer();
  const { data: tn } = await sb.from('tenants').select('settings').eq('id', tenant.id).single();
  const track = await currentTrack(slug, memberTracks(membership, tn?.settings as { tracks?: { development?: boolean } }));
  // on an order page the URL holds the order id: name the real PO. It settles only "this order";
  // any other reference goes through the order resolver, which knows every order of the company.
  let where = `The person is looking at: ${page}.`;
  let customerId: string | null = null;
  const ref = /^PO (.+)$/.exec(page)?.[1];
  if (ref) {
    const o = await getOrder(tenant.id, ref, sb).catch(() => null);
    if (o) customerId = o.customer?.id || null;
    if (o) where = `The person has order ${o.po}${o.customer ? ` (${o.customer.name})` : ''} open on screen. "This order" or "the current order" means ${o.po}; any other order reference, pass to the tools as said.`;
  }
  where += ' To identify an order, pass what the person said (PO in any form, customer, style, product, quantity) to the order tools. When a tool returns "closest", offer those orders by PO, customer and product and ask which one; never reply that you cannot find an order.';
  const r = await runAgent({ tenantId: tenant.id, trigger: 'chat', track, userId: user.id, userName: membership.display_name || user.email, userEmail: user.email, userLang: lang, role: membership.role, scope: scopeOf(membership), messages, extraSystem: where, customerId });
  if (r.drafts.length) { revalidatePath(`/app/${slug}/queue`); revalidatePath(`/app/${slug}`); }
  return { text: r.text, calls: r.calls.map((c) => ({ name: c.name, ok: c.ok, ms: c.ms })), drafts: await withText(sb, tenant.id, r.drafts), nav: r.nav, error: r.error, errorKind: r.errorKind };
}

// The approver sees what a draft says and who it goes to before approving it in the chat.
async function withText(sb: Awaited<ReturnType<typeof supabaseServer>>, tenantId: string, drafts: DraftRef[]): Promise<ChatDraft[]> {
  if (!drafts.length) return drafts;
  const { data } = await sb.from('drafts').select('id, body, body_en, lang, to_addr, cc_addrs, cc_why, contacts(name), files:draft_attachments(filename), source:messages!drafts_source_message_id_fkey(from_addr)').eq('tenant_id', tenantId).in('id', drafts.map((d) => d.id));
  const by = new Map((data || []).map((r) => [r.id as string, r]));
  return drafts.map((d) => {
    const r = by.get(d.id); if (!r) return d;
    const contact = (r.contacts as unknown as { name: string } | null)?.name || null, addr = (r.to_addr as string | null) || (r.source as unknown as { from_addr: string | null } | null)?.from_addr || null;
    return { ...d, body: r.body as string, body_en: r.body_en as string | null, lang: r.lang as string | null, to: [contact, addr && addr !== contact ? (contact ? `<${addr}>` : addr) : null].filter(Boolean).join(' ') || null, files: ((r.files as unknown as { filename: string }[] | null) || []).map((f) => f.filename), cc: ((r.cc_addrs as string[] | null) || []).map((e) => { const n = ((r.cc_why || {}) as Record<string, { name?: string | null }>)[e]?.name; return n ? `${n} <${e}>` : e; }) };
  });
}

export async function decideFromAssistant(slug: string, id: string, status: 'approved' | 'rejected') {
  const me = await requireTenant(slug);
  const r = await decideDraft(me, id, status);
  revalidatePath(`/app/${slug}/queue`); revalidatePath(`/app/${slug}`); revalidatePath(`/app/${slug}/ledger`);
  return r;
}

// A file handed to the assistant goes through the style upload (styles/actions.ts): stored, read after the
// response, then assessed in its own request. The panel asks here how far that is, then asks the agent about it.
export type AttachedStatus = { state: 'reading' | 'checking' | 'developing' | 'ready' | 'stored' | 'failed' | 'gone'; styleId: string | null; code: string | null; kind: string | null; possible?: string[]; proposalId?: string | null };
export async function attachedStatus(slug: string, recordId: string): Promise<AttachedStatus> {
  const { tenant } = await requireTenant(slug);
  const sb = await supabaseServer();
  const { data: tn } = await sb.from('tenants').select('settings').eq('id', tenant.id).maybeSingle();
  const { data: r } = await sb.from('records').select('kind, read_status, assessment, style_id, style:styles(code, meta)').eq('tenant_id', tenant.id).eq('id', recordId).maybeSingle();
  if (!r) return { state: 'gone', styleId: null, code: null, kind: null };
  const code = (r.style as unknown as { code: string } | null)?.code || null;
  // a brief is developed into a proposed tech pack when the company has that add-on (lib/develop-job.ts)
  const dev = (r.assessment as { developed?: string; error?: string } | null) || {};
  const developing = r.kind === 'brief' && r.read_status === 'done' && !!(tn?.settings as { addons?: Record<string, boolean> } | null)?.addons?.brief_tech_pack && !dev.developed && !dev.error;
  const state = r.read_status === 'pending' ? 'reading' : r.read_status === 'failed' ? 'failed' : r.read_status !== 'done' ? 'stored' : developing ? 'developing' : ['tech_pack', 'spec', 'bom'].includes(r.kind) && !r.assessment ? 'checking' : 'ready';
  // styles on file the document may belong to, where the match was not clear enough to file it there
  const pm = ((r.style as unknown as { meta: { possible_matches?: { code: string; name: string | null; why: string }[] } | null } | null)?.meta?.possible_matches || []).map((x) => `${x.code}${x.name ? ` ${x.name}` : ''} (${x.why})`);
  return { state, styleId: r.style_id, code, kind: r.kind, possible: pm, proposalId: dev.developed || null };
}

// Before a handed-over file opens a style: is it about a style at all? A company profile, proforma, invoice or PO
// goes to the customer and supplier review form instead (parties/document), where a person checks it and saves.
// What the person typed with the file comes first; with nothing typed a clear file name decides; otherwise one small look at the file. Unclear, unreadable or large files stay on the
// style path, which is what the paperclip did before.
export async function sortAttached(form: FormData): Promise<{ is: Sorted; what: string | null }> {
  const slug = String(form.get('tenant')), file = form.get('file') as File | null;
  const { tenant, membership } = await requireTenant(slug);
  if (!file || !file.size || membership.role === 'viewer') return { is: 'style', what: null };
  // what the person typed with the file is their direction for it, so it is read with the file and the name alone no longer decides
  const hint = String(form.get('hint') || '').trim().slice(0, 600);
  const byName = sortByName(file.name);
  // a file named as a company profile may be our own, which drafts the VIA network profile: look before filing it
  const { data: tn } = await supabaseAdmin().from('tenants').select('settings, kind').eq('id', tenant.id).single();
  const mayDraft = ['owner', 'manager'].includes(membership.role) && hasFeature(tn?.settings as TenantSettings, 'network_profile') && kindCanPublish(String(tn?.kind));
  if (byName && !hint && !(byName === 'company' && mayDraft)) return { is: byName, what: null };
  if (!hasLlm() || file.size > 4_000_000) return { is: byName || 'style', what: null };
  try {
    const content = await documentContent(file);
    if (!content) return { is: byName || 'style', what: null };
    const said = `The merchandiser works at ${tenant.name}.\nFile name: ${file.name}\n${hint ? `The merchandiser wrote with the file: "${hint}"` : 'The merchandiser wrote nothing with the file.'}`;
    const input = typeof content === 'string' ? `${said}\n\nThe document:\n${content}` : [{ type: 'text' as const, text: said }, ...content];
    const { data, usage } = await extract(SortSchema, SORT_SYSTEM, input, { maxTokens: 200 });
    await recordUsage(tenant.id, { tokensIn: usage.tokensIn, tokensOut: usage.tokensOut, cost: usage.cost }, 'read');
    if (data?.is === 'unclear' && byName) return { is: byName, what: data.what?.slice(0, 80) || null };
    // our own profile drafts the VIA network profile, for an owner or manager of a company that has it; else it is a company document
    if (data?.is === 'own') {
      return { is: mayDraft ? 'own' : 'company', what: data.what?.slice(0, 80) || null };
    }
    return { is: data?.is === 'company' ? 'company' : 'style', what: data?.what?.slice(0, 80) || null };
  } catch (e) { console.error('[assistant] sort failed', file.name, e instanceof Error ? e.message : e); return { is: 'style', what: null }; }
}
