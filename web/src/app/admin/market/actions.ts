'use server';
// VIA Labs console: the market references (docs/costing.md, Stage D; migration 0056). Only a platform admin writes
// merch.market_refs, by hand, from a public or licensed source named on the row. Nothing from any company's
// workspace is ever copied in. A row is a draft until published; a published row is fixed and can only be withdrawn.
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { requireAdmin } from '@/lib/tenant';
import { supabaseAdmin } from '@/lib/supabase/server';
import { cleanRef } from '@/lib/costing/market';

const back = (q: Record<string, string>): never => redirect(`/admin/market?${new URLSearchParams(q)}`);
const fields = (form: FormData) => Object.fromEntries([...form.entries()].filter(([, v]) => typeof v === 'string')) as Record<string, string>;

export async function addRef(form: FormData) {
  const m = await requireAdmin();
  const c = cleanRef(fields(form));
  if ('error' in c) return back({ error: c.error });
  const { error } = await supabaseAdmin().from('market_refs').insert({ ...c.row, created_by_email: m.user.email });
  if (error) back({ error: /market_refs_series_day/.test(error.message) ? 'That series already has a figure for that date. Withdraw it first, or use another date.' : error.message });
  revalidatePath('/admin/market');
  back({ saved: 'Draft added. Nobody sees it until you publish it.' });
}

export async function publishRef(form: FormData) {
  const m = await requireAdmin(), id = String(form.get('id') || '');
  const { error } = await supabaseAdmin().from('market_refs').update({ status: 'published', published_by_email: m.user.email, published_at: new Date().toISOString() }).eq('id', id).eq('status', 'draft');
  if (error) back({ error: error.message });
  revalidatePath('/admin/market');
  back({ saved: 'Published.' });
}

export async function withdrawRef(form: FormData) {
  await requireAdmin();
  const { error } = await supabaseAdmin().from('market_refs').update({ status: 'withdrawn' }).eq('id', String(form.get('id') || '')).eq('status', 'published');
  if (error) back({ error: error.message });
  revalidatePath('/admin/market');
  back({ saved: 'Withdrawn. Companies and agents no longer see it.' });
}

export async function deleteRef(form: FormData) {
  await requireAdmin();
  const { error } = await supabaseAdmin().from('market_refs').delete().eq('id', String(form.get('id') || '')).eq('status', 'draft');
  if (error) back({ error: error.message });
  revalidatePath('/admin/market');
  back({ saved: 'Draft deleted.' });
}
