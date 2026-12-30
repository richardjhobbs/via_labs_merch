import { requireAdmin } from '@/lib/tenant';
// VIA Labs console: updates for the support desk. Write a draft, choose who it is for, publish. A published
// update is fixed; to change it, take it back to draft (people stop seeing it), edit, and publish again. A draft or
// withdrawn update that should never go out is deleted.
import { supabaseAdmin } from '@/lib/supabase/server';
import { FEATURES } from '@/lib/features';
import type { Audience } from '@/lib/helpdesk/updates-rules';
import { addUpdateImage, deleteUpdate, publishUpdate, saveUpdate, sendTestUpdate, withdrawUpdate } from './actions';
import { UpdateCard } from '@/app/support/update-card';
import { DeleteUpdateButton } from './delete-button';
import { SubmitButton } from '@/components/submit-button';

export const maxDuration = 60;

type Row = { id: string; number: number; title: string; body: string; audience: Audience; status: string; translations: Record<string, unknown>; published_at: string | null; published_by_email: string | null; emailed_count: number | null; created_by_email: string | null; proposal_id: string | null; change_proposals: { number: number } | null };

export default async function Updates({ searchParams }: { searchParams: Promise<{ saved?: string; error?: string }> }) {
  await requireAdmin();   // the layout checks too, but a page can be asked for without its layout
  const { saved, error } = await searchParams;
  const sb = supabaseAdmin();
  const [{ data: rows }, { data: tenants }] = await Promise.all([
    sb.from('announcements').select('id, number, title, body, audience, status, translations, published_at, published_by_email, emailed_count, created_by_email, proposal_id, change_proposals(number)').order('created_at', { ascending: false }).limit(100),
    sb.from('tenants').select('id, name').order('name'),
  ]);
  const list = (rows || []) as unknown as Row[];
  const names = new Map((tenants || []).map((t) => [t.id, t.name]));
  const audienceValue = (a: Audience) => (a.kind === 'all' || a.kind === 'tenants' ? a.kind : `${a.kind}:${a.key}`);
  const audienceLabel = (a: Audience) => a.kind === 'all' ? 'Everyone' : a.kind === 'tenants' ? a.ids.map((i) => names.get(i) || '?').join(', ') : a.kind === 'addon' ? `Add-on: ${a.key}` : a.kind === 'track' ? `Track: ${a.key}` : `Feature: ${a.key}`;
  const form = (r?: Row) => (
    <form action={saveUpdate} className="grid grid-cols-[minmax(0,1fr)] gap-2">
      {r && <input type="hidden" name="id" value={r.id} />}
      <input className="input" name="title" maxLength={160} required placeholder="Title, in English" defaultValue={r?.title} />
      <textarea className="input mono" name="body" rows={r ? 14 : 8} maxLength={6000} required placeholder={'One or two sentences: what changed and what it does for them.\n\nA section headline\n- A short headline. One sentence on what it does.\n- Another headline. One sentence.\n\nOne line on how to start.\n\n[A button](https://merch.getvia.xyz/app)'} defaultValue={r?.body} />
      <p className="muted small">{'The first paragraph is the summary. A line followed by "- " points is a section headline; each point\'s words up to the first full stop are its headline. The email shows the summary, the images and the headlines only, so keep to three or four sections with three or four points each, and add a screenshot.'}</p>
      <div className="flex flex-wrap items-start gap-2">
        <select className="input" name="audience" defaultValue={r ? audienceValue(r.audience) : 'all'} style={{ width: 'auto' }}>
          <option value="all">Everyone</option>
          <option value="addon:esg">Companies with ESG and compliance (others see it as available on request)</option>
          <option value="track:development">Companies with the development track (others: on request)</option>
          {FEATURES.map((f) => <option key={f.key} value={`feature:${f.key}`}>Feature: {f.name} (others: on request)</option>)}
          <option value="tenants">Only the companies ticked here</option>
        </select>
        <input className="input" name="proposal" placeholder="Proposal no. (optional)" defaultValue={r?.change_proposals?.number ? `P${r.change_proposals.number}` : ''} style={{ width: 190 }} />
      </div>
      <details open={r?.audience.kind === 'tenants'}><summary className="small" style={{ cursor: 'pointer' }}>Companies (used only with the last option above)</summary>
        <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2 small">{(tenants || []).map((t) => <label key={t.id} className="flex items-center gap-1"><input type="checkbox" name="tenant_ids" value={t.id} defaultChecked={r?.audience.kind === 'tenants' && r.audience.ids.includes(t.id)} />{t.name}</label>)}</div>
      </details>
      <div><SubmitButton className="btn sm">{r ? 'Save draft' : 'Create draft'}</SubmitButton></div>
    </form>
  );
  const drafts = list.filter((r) => r.status === 'draft'), live = list.filter((r) => r.status === 'published'), gone = list.filter((r) => r.status === 'withdrawn');
  const head = (s: string) => <div className="small font-medium muted mt-8" style={{ letterSpacing: '.08em', textTransform: 'uppercase', fontSize: 11 }}>{s}</div>;
  return (
    <div style={{ maxWidth: 820 }}>
      <h1>Updates</h1>
      <p className="muted small mt-2">What people see under Updates on the support desk. Drafts are written for you when a change ships; nothing is shown or emailed until you publish it.</p>
      {saved && <div className="notice mt-3">{saved === '1' ? 'Saved.' : saved}</div>}
      {error && <div className="notice crit mt-3">{error}</div>}
      <div className="card mt-4"><h2 style={{ fontSize: 15 }} className="mb-3">New update</h2>{form()}</div>

      {head(`Drafts (${drafts.length})`)}
      <div className="grid gap-3 mt-3">{drafts.map((r) => (
        <div key={r.id} className="card">
          <div className="muted small mb-2">U{r.number} · {audienceLabel(r.audience)}{r.created_by_email ? ` · drafted by ${r.created_by_email}` : ''}{r.change_proposals ? ` · P${r.change_proposals.number}` : ''}</div>
          {!/!\[[^\]]*\]\(\S+\)/.test(r.body) && <div className="notice mb-2 small">No image yet. Add a screenshot of the change before publishing: the email leads with it.</div>}
          {form(r)}
          <form action={addUpdateImage} className="mt-3 flex flex-wrap items-center gap-2"><input type="hidden" name="id" value={r.id} />
            <input type="file" name="file" accept="image/png,image/jpeg,image/webp" className="small" required />
            <input className="input" name="caption" placeholder="Caption (optional)" style={{ width: 220 }} />
            <select className="input" name="place" defaultValue={/!\[/.test(r.body) ? 'end' : 'lead'} style={{ width: 'auto' }}><option value="lead">Lead image</option><option value="end">At the end</option></select>
            <SubmitButton className="btn sm">Add image</SubmitButton>
          </form>
          <details className="mt-3"><summary className="small" style={{ cursor: 'pointer' }}>Preview as people will see it</summary>
            <div className="mt-2"><UpdateCard u={{ id: r.id, number: r.number, title: r.title, body: r.body, published_at: new Date().toISOString(), locked: false, unread: false, audience: r.audience.kind }} locale="en-GB" labels={{ isNew: 'New', onRequest: 'On request', onRequestNote: '' }} /></div>
          </details>
          <form action={sendTestUpdate} className="mt-2 flex items-center gap-2"><input type="hidden" name="id" value={r.id} /><SubmitButton className="btn sm">Email it to me</SubmitButton><span className="muted small">Only to you, to check the email before publishing.</span></form>
          <form action={publishUpdate} className="mt-3 flex items-center gap-2"><input type="hidden" name="id" value={r.id} /><SubmitButton className="btn primary sm">Publish</SubmitButton><span className="muted small">Save first if you edited. Publishing translates it and shows it to: {audienceLabel(r.audience)}.</span></form>
          <form action={deleteUpdate} className="mt-2"><input type="hidden" name="id" value={r.id} /><DeleteUpdateButton /></form>
        </div>
      ))}{!drafts.length && <div className="muted small">None.</div>}</div>

      {head(`Published (${live.length})`)}
      <div className="grid gap-3 mt-3">{live.map((r) => (
        <div key={r.id} className="card">
          <div className="flex flex-wrap items-baseline gap-x-3"><span className="mono muted">U{r.number}</span><b>{r.title}</b><span className="pill">{audienceLabel(r.audience)}</span>
            <span className="muted small ml-auto">{r.published_at ? new Date(r.published_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : ''} · {r.published_by_email} · {Object.keys(r.translations || {}).length + 1} languages · {r.emailed_count ?? 0} emailed</span></div>
          <details className="mt-2"><summary className="small" style={{ cursor: 'pointer' }}>Show</summary><div className="mt-2"><UpdateCard u={{ id: r.id, number: r.number, title: r.title, body: r.body, published_at: r.published_at || '', locked: false, unread: false, audience: r.audience.kind }} locale="en-GB" labels={{ isNew: 'New', onRequest: 'On request', onRequestNote: '' }} /></div></details>
          <div className="flex gap-2 mt-3">
            <form action={withdrawUpdate}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="to" value="draft" /><SubmitButton className="btn sm">Back to draft</SubmitButton></form>
            <form action={withdrawUpdate}><input type="hidden" name="id" value={r.id} /><SubmitButton className="btn sm red">Withdraw</SubmitButton></form>
          </div>
        </div>
      ))}{!live.length && <div className="muted small">None.</div>}</div>

      {!!gone.length && <>{head('Withdrawn')}<div className="grid gap-1 mt-3 small">{gone.map((r) => <div key={r.id} className="flex items-center gap-2"><span className="mono muted">U{r.number}</span> {r.title}<form action={withdrawUpdate} className="ml-auto"><input type="hidden" name="id" value={r.id} /><input type="hidden" name="to" value="draft" /><SubmitButton className="btn sm">Back to draft</SubmitButton></form><form action={deleteUpdate}><input type="hidden" name="id" value={r.id} /><DeleteUpdateButton /></form></div>)}</div></>}
    </div>
  );
}
