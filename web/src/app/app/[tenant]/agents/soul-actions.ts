'use server';
// The company part of an agent's soul (migration 0042): how this company wants its agent to work. One field,
// agents.soul, added after the platform rules in run.ts and never able to override them. Owners only, each
// change a ledger row. The same form holds the agent's name (soul.ts, naming.ts). VIA Labs sets the same field from the console (admin/actions.ts setSoul).
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { requireTenant } from '@/lib/tenant';
import { supabaseAdmin } from '@/lib/supabase/server';
import { cleanSoul, cleanAgentName, sameName } from '@/lib/agents/soul';
import { agentNameFree } from '@/lib/agents/naming';

export async function saveSoul(form: FormData) {
  const slug = String(form.get('slug')), id = String(form.get('id'));
  const ctx = await requireTenant(slug);
  const back = (q: string) => redirect(`/app/${slug}/agents/${id}?soul=${q}`);
  if (ctx.membership.role !== 'owner' || ctx.viewingAs) back('owner');
  const sb = supabaseAdmin();
  const { data: a } = await sb.from('agents').select('id, name, layer, scope_kind, soul').eq('tenant_id', ctx.tenant.id).eq('id', id).maybeSingle();
  if (!a || a.layer !== 'manager' || a.scope_kind !== 'tenant') back('err');
  const soul = cleanSoul(form.get('soul'));
  // the name people see and talk to: the owner's choice, different from every other company's agent
  const name = form.has('name') ? cleanAgentName(form.get('name')) : (a!.name as string);
  if (!name) back('name');
  const renamed = name !== a!.name;
  if (renamed && !sameName(name, a!.name as string) && !(await agentNameFree(sb, ctx.tenant.id, a!.id, name!))) back('taken');
  if (soul === (a!.soul || '') && !renamed) back('saved');
  const { error } = await sb.from('agents').update({ soul: soul || null, name }).eq('tenant_id', ctx.tenant.id).eq('id', a!.id);
  if (error) back('err');
  const who = ctx.membership.display_name || ctx.user.email || 'owner';
  if (renamed) await sb.rpc('ledger_append', { p_tenant: ctx.tenant.id, p_channel: 'Workspace', p_actor: who, p_actor_user: ctx.user.id, p_counterparty: null, p_stream: 'Setup', p_order: null, p_what: `Renamed the company's agent from ${a!.name} to ${name}`, p_gate: 'ADMIN', p_gated: true, p_ref: { agent: a!.id, renamed: true } });
  if (renamed) revalidatePath(`/app/${slug}`, 'layout');
  if (soul === (a!.soul || '')) back('saved');
  await sb.rpc('ledger_append', { p_tenant: ctx.tenant.id, p_channel: 'Workspace', p_actor: who, p_actor_user: ctx.user.id, p_counterparty: null, p_stream: 'Setup', p_order: null, p_what: (soul ? `Set how ${name} works for the company: ${soul}` : `Cleared how ${name} works for the company`).slice(0, 900), p_gate: 'ADMIN', p_gated: true, p_ref: { agent: a!.id, soul: true } });
  revalidatePath(`/app/${slug}/agents/${id}`);
  back('saved');
}

// Settings, "Agent names": the owner names the company's agent and its desks in one place. Same rules as above
// and as saveDesk: the agent's name is unlike every other company's, a desk never takes the agent's name.
export async function saveNames(form: FormData) {
  const slug = String(form.get('slug'));
  const ctx = await requireTenant(slug);
  const back = (q: string) => redirect(`/app/${slug}/settings?names=${q}#names`);
  if (ctx.membership.role !== 'owner' || ctx.viewingAs) back('owner');
  const sb = supabaseAdmin();
  const { data } = await sb.from('agents').select('id, name, layer, scope_kind').eq('tenant_id', ctx.tenant.id).neq('layer', 'order').neq('status', 'closed');
  const rows = (data || []) as { id: string; name: string; layer: string; scope_kind: string }[];
  const main = rows.find((a) => a.layer === 'manager' && a.scope_kind === 'tenant');
  const next = new Map<string, string>();
  for (const a of rows) {
    if (!form.has(`name:${a.id}`)) continue;
    const isMain = a.id === main?.id;
    if (!isMain && a.layer !== 'desk') continue;
    const n = isMain ? cleanAgentName(form.get(`name:${a.id}`)) : String(form.get(`name:${a.id}`) || '').replace(/\s+/g, ' ').trim().slice(0, 60);
    if (!n) back(isMain ? 'name' : 'desk');
    if (n !== a.name) next.set(a.id, n!);
  }
  if (!next.size) back('saved');
  // the names as they will stand: no two alike inside the company, the agent's unlike any other company's
  const after = rows.map((a) => next.get(a.id) || a.name);
  if (after.some((n, i) => after.some((m, j) => j !== i && sameName(n, m)))) back('same');
  if (main && next.has(main.id) && !sameName(next.get(main.id), main.name) && !(await agentNameFree(sb, ctx.tenant.id, main.id, next.get(main.id)!))) back('taken');
  const who = ctx.membership.display_name || ctx.user.email || 'owner';
  for (const a of rows) {
    const n = next.get(a.id);
    if (!n) continue;
    const { error } = await sb.from('agents').update({ name: n }).eq('tenant_id', ctx.tenant.id).eq('id', a.id);
    if (error) back('err');
    await sb.rpc('ledger_append', { p_tenant: ctx.tenant.id, p_channel: 'Workspace', p_actor: who, p_actor_user: ctx.user.id, p_counterparty: null, p_stream: 'Setup', p_order: null, p_what: a.id === main?.id ? `Renamed the company's agent from ${a.name} to ${n}` : `Renamed desk "${a.name}" to "${n}"`, p_gate: 'ADMIN', p_gated: true, p_ref: { agent: a.id, renamed: true } });
  }
  revalidatePath(`/app/${slug}`, 'layout');
  back('saved');
}
