'use server';
// PP, TOP and shipment samples on a PO, including a PO that never came through development. Every write is a
// person's action with a ledger row on the production track; the decision is always recorded by a person, and an
// approved PP or TOP sets that milestone's actual date when it has none.
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { getTranslations } from 'next-intl/server';
import { requireTenant } from '@/lib/tenant';
import { supabaseServer } from '@/lib/supabase/server';
import { DECISIONS, DECISION_SOURCES, ORDER_SAMPLE_TYPES } from '@/lib/samples';
import { dayOf, isoOf, OWNERS } from '@/lib/core/path';

const CAN_WRITE = ['owner', 'manager', 'merchandiser', 'qc', 'compliance', 'logistics'];
const TYPE_LABEL: Record<string, string> = { pp: 'PP sample', top: 'TOP sample', shipment: 'Shipment sample', other: 'Sample' };
const clean = (v: FormDataEntryValue | null, max = 200) => String(v || '').trim().slice(0, max) || null;
const date = (v: FormDataEntryValue | null) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : null);
const uuid = (v: FormDataEntryValue | null) => (/^[0-9a-f-]{36}$/i.test(String(v || '')) ? String(v) : null);

async function guard(form: FormData) {
  const slug = String(form.get('tenant')), orderId = String(form.get('order_id'));
  const me = await requireTenant(slug), t = await getTranslations('orders.samples');
  const sb = await supabaseServer();
  const { data: o } = await sb.from('orders').select('id, po, factory_id, customer_id, parties!orders_customer_id_fkey(name)').eq('tenant_id', me.tenant.id).eq('id', orderId).maybeSingle();
  if (!o) redirect(`/app/${slug}/orders`);
  const path = `/app/${slug}/orders/${o.id}`;
  const fail = (msg: string): never => redirect(`${path}?error=${encodeURIComponent(msg)}#samples`);
  if (!CAN_WRITE.includes(me.membership.role) || me.membership.id === 'admin') fail(t('errRole'));
  const who = me.membership.display_name || me.user.email || 'member';
  const log = (what: string, gate: string, ref: Record<string, unknown>) => sb.rpc('ledger_append', { p_tenant: me.tenant.id, p_channel: 'Console', p_actor: who, p_actor_user: me.user.id, p_counterparty: (o.parties as unknown as { name: string } | null)?.name || null, p_stream: 'Approvals', p_order: o.id, p_what: `PO ${o.po}: ${what}`, p_gate: gate, p_gated: true, p_ref: ref, p_track: 'production' });
  const done = (): never => { revalidatePath(path); redirect(`${path}?saved=1#samples`); };
  return { me, t, sb, o, path, fail, log, done, who };
}

// A TOP milestone for an order made before TOP was on the critical path: planned on the round's due date, else a
// week after cutting.
async function ensureTop(sb: Awaited<ReturnType<typeof supabaseServer>>, tenantId: string, orderId: string, due: string | null) {
  const { data: rows } = await sb.from('milestones').select('key, plan_date').eq('order_id', orderId);
  if (!rows || rows.some((r) => r.key === 'top')) return;
  const cut = rows.find((r) => r.key === 'cut')?.plan_date as string | undefined;
  const plan = due || (cut ? isoOf(dayOf(cut) + 7) : null);
  if (plan) await sb.from('milestones').insert({ tenant_id: tenantId, order_id: orderId, key: 'top', owner_kind: OWNERS.top, plan_date: plan });
}

export async function requestOrderSample(form: FormData) {
  const g = await guard(form);
  const type = String(form.get('type'));
  if (!(ORDER_SAMPLE_TYPES as readonly string[]).includes(type)) g.fail(g.t('errType'));
  const { data: last } = await g.sb.from('samples').select('round').eq('order_id', g.o.id).eq('type', type).order('round', { ascending: false }).limit(1).maybeSingle();
  const round = ((last?.round as number | undefined) || 0) + 1;
  const maker = uuid(form.get('maker_party_id')) || (g.o.factory_id as string | null);
  const row = { tenant_id: g.me.tenant.id, order_id: g.o.id, style_id: null, type, round, size: clean(form.get('size'), 20), colourway: clean(form.get('colourway'), 80), maker_party_id: maker, requested_at: new Date().toISOString().slice(0, 10), due_at: date(form.get('due_at')), note: clean(form.get('note'), 500), created_by: g.me.user.id };
  const { data: r, error } = await g.sb.from('samples').insert(row).select('id').single();
  if (error || !r) g.fail(g.t('errFailed'));
  if (type === 'top') await ensureTop(g.sb, g.me.tenant.id, g.o.id, row.due_at);
  await g.log(`${TYPE_LABEL[type]}${round > 1 ? ` ${round}` : ''} requested${row.due_at ? `, due ${row.due_at}` : ''}`, 'PERSON', { sample_id: r!.id });
  g.done();
}

export async function updateOrderSample(form: FormData) {
  const g = await guard(form), id = String(form.get('id'));
  const { data: before } = await g.sb.from('samples').select('id, type, round, sent_at, received_at, courier, awb, due_at').eq('tenant_id', g.me.tenant.id).eq('order_id', g.o.id).eq('id', id).maybeSingle();
  if (!before) g.fail(g.t('errGone'));
  const patch: Record<string, string | null> = { sent_at: date(form.get('sent_at')), received_at: date(form.get('received_at')), courier: clean(form.get('courier'), 60), awb: clean(form.get('awb'), 60), due_at: date(form.get('due_at')) };
  const changed = Object.keys(patch).filter((k) => ((before as Record<string, unknown>)[k] ?? null) !== patch[k]);
  if (changed.length) {
    const { error } = await g.sb.from('samples').update(patch).eq('id', id);
    if (error) g.fail(g.t('errFailed'));
    await g.log(`${TYPE_LABEL[before!.type]}${before!.round > 1 ? ` ${before!.round}` : ''}: ${changed.map((k) => `${k.replace('_at', '')} ${patch[k] ?? 'cleared'}`).join('; ')}`, 'PERSON', { sample_id: id });
  }
  g.done();
}

export async function decideOrderSample(form: FormData) {
  const g = await guard(form), id = String(form.get('id'));
  const { data: smp } = await g.sb.from('samples').select('id, type, round').eq('tenant_id', g.me.tenant.id).eq('order_id', g.o.id).eq('id', id).maybeSingle();
  if (!smp) g.fail(g.t('errGone'));
  const decision = String(form.get('decision') || ''), source = String(form.get('decision_source') || 'workspace');
  const comments = clean(form.get('comments'), 4000), byName = clean(form.get('decided_by_name'), 160);
  if (!(DECISIONS as readonly string[]).includes(decision) || !(DECISION_SOURCES as readonly string[]).includes(source)) g.fail(g.t('errDecision'));
  const now = new Date().toISOString();
  const { error } = await g.sb.from('samples').update({ decision, decision_source: source, decided_by: g.me.user.id, reviewed_at: now, comments, decided_by_name: source === 'workspace' ? g.who : `${byName || 'Customer'} (${source.replace('customer_', '').replace('_', ' ')}), recorded by ${g.who}` }).eq('id', id);
  if (error) g.fail(g.t('errFailed'));
  // an approved PP or TOP completes its milestone, unless a person already set the date
  if ((decision === 'approved' || decision === 'approved_with_comments') && (smp!.type === 'pp' || smp!.type === 'top')) {
    if (smp!.type === 'top') await ensureTop(g.sb, g.me.tenant.id, g.o.id, now.slice(0, 10));
    await g.sb.from('milestones').update({ actual_date: now.slice(0, 10) }).eq('order_id', g.o.id).eq('key', smp!.type).is('actual_date', null);
  }
  await g.log(`${TYPE_LABEL[smp!.type]}${smp!.round > 1 ? ` ${smp!.round}` : ''} ${decision.replace(/_/g, ' ')}${source !== 'workspace' ? ` by ${byName || 'the customer'}` : ''}${comments ? `. ${comments.slice(0, 160)}` : ''}`, 'DECIDED', { sample_id: id, decision });
  g.done();
}
