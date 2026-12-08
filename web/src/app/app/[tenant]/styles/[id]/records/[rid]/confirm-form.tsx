'use client';
// The record's Confirm and Discard: calls the action, shows that it is working, then moves to the style page
// itself. A redirect thrown inside the action left the page unchanged for Tony (8 Dec 2026), so the button
// looked dead and he pressed it seven times; now the button locks while saving and the page always moves on.
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { confirmRecord, discardRecord, type RecordActionResult } from '../../../actions';

export function ConfirmForm({ labels, children }: { labels: { confirm: string; confirming: string; discard: string }; children: React.ReactNode }) {
  const router = useRouter();
  const [busy, setBusy] = useState<'' | 'confirm' | 'discard'>('');
  const [error, setError] = useState('');
  async function run(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const which = submitter?.value === 'discard' ? 'discard' : 'confirm';
    const fd = new FormData(e.currentTarget);
    setBusy(which); setError('');
    let res: RecordActionResult;
    try { res = await (which === 'discard' ? discardRecord(fd) : confirmRecord(fd)); }
    catch (err) { res = { ok: false, error: err instanceof Error ? err.message : String(err) }; }
    if (!res.ok) { setError(res.error); setBusy(''); return; }
    router.push(res.url);
    router.refresh();
    // fall back to a full load if the client router has not moved within a few seconds
    const url = res.url;
    setTimeout(() => { if (/\/records\//.test(window.location.pathname)) window.location.assign(url); }, 4000);
  }
  return (
    <form onSubmit={run} className="card grid gap-3" aria-busy={!!busy}>
      {children}
      <div className="flex gap-2 flex-wrap">
        <button className="btn primary" value="confirm" disabled={!!busy}>{busy === 'confirm' ? labels.confirming : labels.confirm}</button>
        <button className="btn red" value="discard" disabled={!!busy}>{labels.discard}</button>
      </div>
      {error && <div className="notice crit small">{error}</div>}
    </form>
  );
}
