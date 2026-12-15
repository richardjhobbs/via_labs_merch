'use server';
// The company's own cost sheet on a style (docs/costing.md, migration 0051). Every write is a person's action:
// owners, managers and merchandisers. The figures come from lib/costing/calc.ts; nothing here asks a model.
// Ledger rows say what happened and never carry a cost, a margin or a price, because the ledger is read by
// roles that do not see a cost sheet.
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { getTranslations } from 'next-intl/server';
import { requireTenant } from '@/lib/tenant';
import { supabaseServer, supabaseAdmin } from '@/lib/supabase/server';
import { num } from '@/lib/records';
import { GROUPS, LINE_SOURCES, buildUp, cleanRules, cmLine, fromMaterials, type Group, type Line, type LineSource } from '@/lib/costing/calc';
import { COSTING_ROLES, lineRow, loadRules, sheetLines } from '@/lib/costing/load';
import { libGroup, libKey } from '@/lib/costing/library';
import { feedLibrary, pricesFor, type Point } from '@/lib/costing/library-db';

type Me = Awaited<ReturnType<typeof requireTenant>>;
type Sb = Awaited<ReturnType<typeof supabaseServer>>;
function back(path: string, q: Record<string, string>): never { redirect(`${path}?${new URLSearchParams(q)}`); }
const who = (me: Me) => me.membership.display_name || me.user.email || 'member';
const clean = (v: FormDataEntryValue | null, max = 200) => String(v || '').trim().slice(0, max) || null;
const n = (v: FormDataEntryValue | null) => num(String(v ?? ''));
const whole = (v: FormDataEntryValue | null) => { const x = n(v); return x != null && x > 0 ? Math.round(x) : null; };
const uuid = (v: FormDataEntryValue | null) => (/^[0-9a-f-]{36}$/i.test(String(v || '')) ? String(v) : null);

async function guard(slug: string, styleId: string) {
  const me = await requireTenant(slug), t = await getTranslations('costing');
  const style = `/app/${slug}/styles/${styleId}`, path = `${style}/costing`;
  if (!COSTING_ROLES.includes(me.membership.role) || me.membership.id === 'admin') back(style, { error: t('noAccess') });
  const sb = await supabaseServer();
  const { data: s } = await sb.from('styles').select('id, code, currency, target_price, customer_id').eq('tenant_id', me.tenant.id).eq('id', styleId).maybeSingle();
  if (!s) back(`/app/${slug}/styles`, { error: 'not found' });
  return { me, t, sb, s, path };
}
async function ledger(me: Me, sb: Sb, styleId: string, what: string, ref: Record<string, unknown>) {
  await sb.rpc('ledger_append', { p_tenant: me.tenant.id, p_channel: 'Console', p_actor: who(me), p_actor_user: me.user.id, p_counterparty: null, p_stream: 'Costing and quotes', p_order: null, p_what: what, p_gate: 'PERSON', p_gated: true, p_ref: ref, p_track: 'development', p_style: styleId });
}

/** Open a draft: from the style's materials and the company's rules, or as the next version of a confirmed sheet. */
export async function startCosting(form: FormData) {
  const slug = String(form.get('tenant')), styleId = String(form.get('style'));
  const { me, t, sb, s, path } = await guard(slug, styleId);
  const { data: sheets } = await sb.from('cost_sheets').select('id, version, status, currency, incoterm, quantity, sam, rules, label').eq('tenant_id', me.tenant.id).eq('style_id', styleId).eq('kind', 'internal').order('version', { ascending: false });
  const draft = (sheets || []).find((x) => x.status === 'draft');
  if (draft) back(path, { v: String(draft.version) });
  const from = uuid(form.get('from')), prev = from ? (sheets || []).find((x) => x.id === from) : null;
  const version = ((sheets || [])[0]?.version || 0) + 1;
  let lines: Line[], head: { currency: string; incoterm: string | null; quantity: number | null; sam: number | null; rules: unknown; source: string };
  if (prev) {
    lines = await sheetLines(sb, me.tenant.id, prev.id);
    head = { currency: prev.currency, incoterm: prev.incoterm, quantity: prev.quantity, sam: prev.sam, rules: prev.rules, source: 'manual' };
  } else {
    const [{ rules }, { data: mats }] = await Promise.all([
      loadRules(sb, me.tenant.id, s.customer_id),
      sb.from('materials').select('id, kind, item, placement, qty, price, currency, status').eq('tenant_id', me.tenant.id).eq('style_id', styleId).order('kind').order('item'),
    ]);
    const currency = (s.currency || me.tenant.currency || 'USD').toUpperCase(), sam = n(form.get('sam'));
    lines = fromMaterials(mats || [], rules, currency);
    // a material nobody has priced on this style starts from the library: the brand's row first, then the company's
    const lib = await pricesFor(sb, me.tenant.id, s.customer_id), itemOf = new Map((mats || []).map((m) => [m.id, m.item as string]));
    lines = lines.map((l) => {
      const g = libGroup(l.group), p = l.unit_price == null && g && l.material_id ? lib.get(`${g}:${libKey(itemOf.get(l.material_id) || l.item)}`) : null;
      if (!p) return l;
      const rate = p.currency === currency ? 1 : rules.fx[p.currency] || null;
      const from = `library${p.brand ? ' (brand)' : ''}${p.party ? `: ${p.party}` : ''}${p.at ? `, ${p.at.slice(0, 10)}` : ''}`;
      return rate ? { ...l, unit_price: Math.round(p.price * rate * 10000) / 10000, source: 'library' as const, note: p.currency === currency ? from : `${from}, ${p.currency} ${p.price} at ${rate}` } : { ...l, note: `${from}: ${p.currency} ${p.price}, no rate for ${p.currency}` };
    });
    const cm = cmLine(sam, rules); if (cm) lines.push(cm);
    const garment = n(form.get('garment'));
    if (garment != null && garment > 0) lines.unshift({ group: 'garment', item: t('garmentLine'), consumption: null, unit: null, wastage_pct: null, unit_price: null, amount: garment, source: 'manual' });
    head = { currency, incoterm: clean(form.get('incoterm'), 12), quantity: whole(form.get('quantity')), sam: sam != null && sam > 0 ? sam : null, rules, source: (mats || []).length ? 'bom' : 'manual' };
  }
  const { data: sheet, error } = await sb.from('cost_sheets').insert({ tenant_id: me.tenant.id, style_id: styleId, kind: 'internal', version, ...head, created_by: me.user.id, created_by_name: who(me) }).select('id').single();
  if (error || !sheet) back(path, { error: error?.message || 'failed' });
  if (lines.length) { const { error: e2 } = await sb.from('cost_lines').insert(lines.map((l, i) => lineRow(me.tenant.id, sheet.id, l, i))); if (e2) back(path, { error: e2.message }); }
  await ledger(me, sb, styleId, prev ? `costing v${version} opened from v${prev.version}` : `costing v${version} opened (${lines.length} lines${head.source === 'bom' ? ' from the materials' : ''})`, { cost_sheet_id: sheet.id });
  revalidatePath(path);
  redirect(`${path}?v=${version}`);
}

/** Save the draft (head, the sheet's own percentages and the lines as a set), and confirm it when asked. */
export async function saveCosting(form: FormData) {
  const slug = String(form.get('tenant')), styleId = String(form.get('style')), id = String(form.get('sheet'));
  const { me, t, sb, s, path } = await guard(slug, styleId);
  const { data: sheet } = await sb.from('cost_sheets').select('id, version, status, rules, currency').eq('tenant_id', me.tenant.id).eq('style_id', styleId).eq('id', id).maybeSingle();
  if (!sheet) back(path, { error: 'not found' });
  const here = { v: String(sheet.version) };
  if (sheet.status !== 'draft') back(path, { ...here, error: t('fixed') });
  const confirm = form.get('intent') === 'confirm';
  const rules = cleanRules({ overhead_pct: form.get('overhead_pct'), finance_pct: form.get('finance_pct'), commission_pct: form.get('commission_pct'), margin_pct: form.get('margin_pct'), allowance_pct: form.get('allowance_pct') }, cleanRules(sheet.rules));
  const sam = n(form.get('sam')), quantity = whole(form.get('quantity'));
  const col = (k: string) => form.getAll(k), drop = new Set(col('del').map(String));
  const g = col('g'), item = col('item'), cons = col('cons'), unit = col('unit'), waste = col('waste'), price = col('price'), amount = col('amount'), src = col('src'), mat = col('mat'), note = col('note');
  const lines: Line[] = [];
  for (let i = 0; i < item.length && lines.length < 80; i++) {
    const name = clean(item[i], 200), group = String(g[i]);
    if (!name || drop.has(String(i)) || !(GROUPS as readonly string[]).includes(group)) continue;
    const source = (LINE_SOURCES as readonly string[]).includes(String(src[i])) ? (String(src[i]) as LineSource) : 'manual';
    const l: Line = { group: group as Group, item: name, consumption: n(cons[i]), unit: clean(unit[i], 12), wastage_pct: n(waste[i]), unit_price: n(price[i]), amount: n(amount[i]), source, material_id: uuid(mat[i]), note: clean(note[i], 300) };
    // the CM line follows the minutes on the sheet
    if (l.source === 'rule' && l.group === 'labour' && sam != null && sam > 0) l.consumption = sam;
    lines.push(l);
  }
  if (sam != null && sam > 0 && !lines.some((l) => l.group === 'labour')) { const cm = cmLine(sam, rules); if (cm) lines.push(cm); }
  const { error } = await sb.from('cost_sheets').update({ label: clean(form.get('label'), 60), incoterm: clean(form.get('incoterm'), 12), quantity, sam: sam != null && sam > 0 ? sam : null, rules, note: clean(form.get('note'), 1000) }).eq('id', sheet.id);
  if (error) back(path, { ...here, error: error.message });
  const { error: e1 } = await sb.from('cost_lines').delete().eq('tenant_id', me.tenant.id).eq('sheet_id', sheet.id);
  if (e1) back(path, { ...here, error: e1.message });
  if (lines.length) { const { error: e2 } = await sb.from('cost_lines').insert(lines.map((l, i) => lineRow(me.tenant.id, sheet.id, l, i))); if (e2) back(path, { ...here, error: e2.message }); }
  if (!confirm) { revalidatePath(path); back(path, { ...here, saved: '1' }); }

  const b = buildUp(lines, rules, { qty: quantity });
  if (!lines.length || b.direct <= 0) back(path, { ...here, error: t('nothingToConfirm') });
  if (b.unpriced) back(path, { ...here, error: t('unpricedConfirm', { n: b.unpriced }) });
  const now = new Date().toISOString();
  const totals = { ...b, target_price: s.target_price, margin_at_target: s.target_price ? buildUp(lines, rules, { qty: quantity, price: s.target_price }).at?.margin_pct ?? null : null, lines: lines.length };
  const { error: e3 } = await sb.from('cost_sheets').update({ status: 'confirmed', totals, confirmed_at: now, confirmed_by: me.user.id, confirmed_by_name: who(me) }).eq('id', sheet.id);
  if (e3) back(path, { ...here, error: e3.message });
  await sb.from('cost_sheets').update({ status: 'superseded' }).eq('tenant_id', me.tenant.id).eq('style_id', styleId).eq('kind', 'internal').eq('status', 'confirmed').neq('id', sheet.id);
  await ledger(me, sb, styleId, `costing v${sheet.version} confirmed (${lines.length} lines)`, { cost_sheet_id: sheet.id });
  // what was priced here goes on the materials library with where it came from (never a library price fed back)
  try {
    const priced = lines.filter((l) => libGroup(l.group) && l.group !== 'other' && l.unit_price != null && l.unit_price > 0 && l.source !== 'library');
    const ids = priced.map((l) => l.material_id).filter(Boolean) as string[];
    const { data: mats } = ids.length ? await sb.from('materials').select('id, item, supplier_id, supplier_name').eq('tenant_id', me.tenant.id).in('id', ids) : { data: [] };
    const sup = [...new Set((mats || []).map((m) => m.supplier_id).filter(Boolean))] as string[];
    const { data: ps } = sup.length ? await sb.from('parties').select('id, name').eq('tenant_id', me.tenant.id).in('id', sup) : { data: [] };
    const points: Point[] = priced.map((l) => { const m = (mats || []).find((x) => x.id === l.material_id); return { group: l.group, item: m?.item || l.item, price: l.unit_price!, currency: sheet.currency, unit: l.unit, party_id: m?.supplier_id || null, party_name: (ps || []).find((x) => x.id === m?.supplier_id)?.name || m?.supplier_name || null, source: m ? 'material' : 'manual', style_id: styleId, sheet_id: sheet.id }; });
    await feedLibrary(supabaseAdmin(), me.tenant.id, s.customer_id, points, who(me));
  } catch (e) { console.error('[library] feed failed', e instanceof Error ? e.message : e); }
  revalidatePath(path);
  back(path, { ...here, confirmed: '1' });
}
