'use server';
// How the company costs (merch.cost_rules, docs/costing.md): set by an owner or manager, each change a ledger row
// that names what changed and never the figures, because the ledger is read by roles that do not see margins.
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { getTranslations } from 'next-intl/server';
import { requireTenant } from '@/lib/tenant';
import { supabaseServer } from '@/lib/supabase/server';
import { cleanRules, type Rules } from '@/lib/costing/calc';
import { RULES_ROLES, loadRules } from '@/lib/costing/load';

export async function saveCostRules(form: FormData) {
  const slug = String(form.get('tenant')), path = `/app/${slug}/styles/costing-rules`;
  const me = await requireTenant(slug), t = await getTranslations('costing');
  if (!RULES_ROLES.includes(me.membership.role) || me.membership.id === 'admin') redirect(`/app/${slug}/styles?${new URLSearchParams({ error: t('rules.ownersOnly') })}`);
  const sb = await supabaseServer();
  const before = (await loadRules(sb, me.tenant.id)).rules;
  const from = form.getAll('break_from'), up = form.getAll('break_uplift'), cur = form.getAll('fx_cur'), rate = form.getAll('fx_rate');
  const breaks = from.map((f, i) => ({ from: String(f).trim(), uplift_pct: String(up[i] ?? '').trim() })).filter((b) => b.from !== '' && b.uplift_pct !== '');
  const fx: Record<string, string> = {};
  cur.forEach((c, i) => { if (String(c).trim()) fx[String(c).trim()] = String(rate[i] ?? ''); });
  const keys = ['minute_cost', 'efficiency_pct', 'wastage_fabric_pct', 'wastage_trim_pct', 'overhead_pct', 'finance_pct', 'commission_pct', 'margin_pct', 'allowance_pct'] as const;
  const typed: Record<string, unknown> = { breaks, fx };
  // an emptied box means "not set", not "keep the old value"
  for (const k of keys) typed[k] = String(form.get(k) ?? '').trim().replace(',', '.') || 0;
  const rules: Rules = cleanRules(typed);
  const who = me.membership.display_name || me.user.email || 'member';
  const { data: row } = await sb.from('cost_rules').select('id').eq('tenant_id', me.tenant.id).is('customer_id', null).maybeSingle();
  const { error } = row
    ? await sb.from('cost_rules').update({ rules, updated_by: me.user.id, updated_by_name: who }).eq('id', row.id)
    : await sb.from('cost_rules').insert({ tenant_id: me.tenant.id, rules, updated_by: me.user.id, updated_by_name: who });
  if (error) redirect(`${path}?${new URLSearchParams({ error: error.message })}`);
  const changed = (Object.keys(rules) as (keyof Rules)[]).filter((k) => JSON.stringify(rules[k]) !== JSON.stringify(before[k]));
  if (changed.length || !row) await sb.rpc('ledger_append', { p_tenant: me.tenant.id, p_channel: 'Console', p_actor: who, p_actor_user: me.user.id, p_counterparty: null, p_stream: 'Costing and quotes', p_order: null, p_what: `costing rules ${row ? 'changed' : 'set'}: ${changed.map((k) => k.replace(/_pct$/, '').replace(/_/g, ' ')).join(', ') || 'defaults'}`, p_gate: 'PERSON', p_gated: true, p_ref: { cost_rules: true }, p_track: 'development', p_style: null });
  revalidatePath(path);
  redirect(`${path}?saved=1`);
}
