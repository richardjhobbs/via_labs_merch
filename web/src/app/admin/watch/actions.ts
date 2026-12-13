'use server';
// Merch Watch console actions (VIA Labs only). Findings are VIA Labs' own records about how the service runs for a
// company: acknowledging or dismissing one changes nothing in the company's workspace, so no ledger row.
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireAdmin } from '@/lib/tenant';
import { supabaseAdmin } from '@/lib/supabase/server';
import { digest, summaryPass, syncFindings } from '@/lib/watch/run';
import { newFeedToken } from '@/lib/watch/feed';

const back = (msg: string, key = 'saved') => redirect(`/admin/watch?${key}=${encodeURIComponent(msg)}`);

export async function setFinding(form: FormData) {
  const m = await requireAdmin();
  const id = String(form.get('id') || ''), to = String(form.get('to') || ''), note = String(form.get('note') || '').trim().slice(0, 500) || null;
  if (!/^[0-9a-f-]{36}$/i.test(id) || !['acknowledged', 'dismissed', 'open'].includes(to)) back('Unknown finding.', 'error');
  const at = new Date().toISOString();
  const patch = to === 'acknowledged' ? { status: to, acknowledged_at: at, acknowledged_by: m.user.email, note }
    : to === 'dismissed' ? { status: to, resolved_at: at, acknowledged_by: m.user.email, note }
    : { status: 'open', acknowledged_at: null, acknowledged_by: null, resolved_at: null };
  const { error } = await supabaseAdmin().from('watch_findings').update(patch).eq('id', id);
  if (error) back(error.message, 'error');
  revalidatePath('/admin/watch');
  back(to === 'acknowledged' ? 'Acknowledged: it stays on the board until the rule clears.' : to === 'dismissed' ? 'Dismissed. If the rule still fires next hour it opens again.' : 'Reopened.');
}

export async function runWatchNow() {
  await requireAdmin();
  const t0 = Date.now();
  let msg: string;
  try {
    const r = await syncFindings();
    const s = await summaryPass(t0 + 40_000);
    msg = `Checked ${r.companies} companies: ${r.opened} new, ${r.resolved} cleared, ${s} readings written.`;
  } catch (e) { back(e instanceof Error ? e.message : String(e), 'error'); return; }
  revalidatePath('/admin/watch');
  back(msg);
}

export async function sendDigestNow() {
  await requireAdmin();
  const ok = await digest(true);
  back(ok ? 'Digest sent.' : 'Nothing open to send, or ADMIN_NOTIFY_EMAIL is not set.', ok ? 'saved' : 'error');
}

// Returned once to the card that asked for it; only the hash is stored.
export async function makeFeedToken(): Promise<{ token: string }> {
  await requireAdmin();
  const token = await newFeedToken();
  revalidatePath('/admin/watch');
  return { token };
}
