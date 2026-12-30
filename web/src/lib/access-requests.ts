// Companies asking for access to VIA Merch (merch.access_requests): the ones waiting for a decision, shown in the
// console (menu count, bell, banner), on the page after sign-in and in VIA's daily email, plus the first emails.
// These rows are addressed to VIA Labs; they are not any company's workspace content.
import { supabaseAdmin } from '@/lib/supabase/server';

export type WaitingRequest = { id: string; company: string; name: string; source: string | null; created_at: string };

// A network sign-up finishes itself once the person enters their code, so it never waits for a decision here.
export async function waitingRequests(): Promise<WaitingRequest[]> {
  const { data, error } = await supabaseAdmin().from('access_requests').select('id, company, name, source, created_at').eq('status', 'new').or('source.is.null,source.neq.network').order('created_at').limit(50);
  if (error) console.error('[access-request] could not list the waiting requests:', error.message);
  return (data || []) as WaitingRequest[];
}

/** Pure: how long a request has waited, in plain words. */
export function waitedFor(created: string, now = Date.now()): string {
  const h = Math.max(0, Math.floor((now - Date.parse(created)) / 3600_000));
  if (h < 1) return 'less than an hour';
  if (h < 48) return `${h} hour${h === 1 ? '' : 's'}`;
  return `${Math.floor(h / 24)} days`;
}

/** Pure: the daily email's subject and opening lines; the waiting companies come before anything else. */
export function waitingLines(rows: Pick<WaitingRequest, 'company' | 'name' | 'created_at'>[], now = Date.now()): { subject: string; lines: string[] } | null {
  if (!rows.length) return null;
  const rest = rows.length - 1;
  const first = rows[0].company.slice(0, 60);
  return {
    subject: rest ? `Action needed: ${rows.length} companies waiting for approval (${first} and ${rest} more)` : `Action needed: ${first} is waiting for approval`,
    lines: rows.map((r) => `WAITING FOR APPROVAL: ${r.company} (${r.name}), for ${waitedFor(r.created_at, now)}`),
  };
}
