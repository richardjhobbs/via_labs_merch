// One export document: the cross-check, the editor while it is a draft, the document as it prints once it is
// sent for approval, the files, and the decision (an owner, a manager or a named approver).
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { requireTenant } from '@/lib/tenant';
import { supabaseServer, supabaseAdmin } from '@/lib/supabase/server';
import { SubmitButton } from '@/components/submit-button';
import { cash } from '@/lib/tradedocs/types';
import { accountingReady } from '@/lib/tradedocs/files';
import { blocked } from '@/lib/tradedocs/check';
import { invoiceView, packingView } from '@/lib/tradedocs/format';
import { SECOND_LANGS, localView } from '@/lib/tradedocs/second';
import { languageName } from '@/lib/tradedocs/second-job';
import { asRead } from '@/lib/tradedocs/read';
import { ACCOUNTING_NAME } from '@/lib/tradedocs/accounting';
import { DOC_WRITERS, checksFor, docInScope, docsOn, getDoc, listFormats, mayApprove, nextNumber, pickFormat, sellerOf } from '@/lib/tradedocs/load';
import { DocEditor } from '../doc-editor';
import { DocPreview } from '../doc-preview';
import { PAPER_ACCEPT, PAPER_KINDS, PAPER_MAX, listPapers, paperFixed } from '@/lib/tradedocs/papers';
import { mb } from '@/lib/connectors/mime';
import { addPaper, decideDocAction, deleteDoc, readFactory, removePaper, sendPapers, voidDoc } from '../actions';

const PILL: Record<string, string> = { draft: '', submitted: 'warn', approved: 'ok', void: 'crit' };

export default async function DocumentPage({ params, searchParams }: { params: Promise<{ tenant: string; id: string }>; searchParams: Promise<{ error?: string; saved?: string; submitted?: string; decided?: string; read?: string; paper?: string; tr?: string }> }) {
  const { tenant: slug, id } = await params; const q = await searchParams;
  const { tenant, membership, user } = await requireTenant(slug);
  const [t, sb, locale] = await Promise.all([getTranslations('documents'), supabaseServer(), getLocale()]);
  const base = `/app/${slug}/documents`;
  const [on, d] = await Promise.all([docsOn(sb, tenant.id), getDoc(sb, tenant.id, id)]);
  if (!on) redirect(`/app/${slug}`);
  if (!d || !(await docInScope(sb, membership, d, user.id))) notFound();
  const [papers, formats, seller, approver, checks, { data: draft }, { data: order }] = await Promise.all([
    listPapers(sb, tenant.id, d.id),
    listFormats(sb, tenant.id), sellerOf(sb, tenant), mayApprove(sb, membership),
    // while it can still be changed or decided the cross-check is run against what is on file now
    d.status === 'draft' || d.status === 'submitted' ? checksFor(sb, d, supabaseAdmin()) : Promise.resolve(d.checks),
    d.draft_id ? sb.from('drafts').select('seq, status').eq('id', d.draft_id).maybeSingle() : Promise.resolve({ data: null }),
    d.order_id ? sb.from('orders').select('po').eq('id', d.order_id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const fmt = pickFormat(formats, d.format_id, d.party_id), meta = { number: d.number, issue_date: d.issue_date, due_date: d.due_date, currency: d.currency, data: d.data };
  const canWrite = DOC_WRITERS.includes(membership.role) && membership.id !== 'admin';
  const stops = checks.filter((c) => c.level === 'stop'), looks = checks.filter((c) => c.level === 'check');
  const file = (as: string) => `/api/docs/file?id=${d.id}&as=${as}`;
  const hidden = <><input type="hidden" name="tenant" value={slug} /><input type="hidden" name="id" value={d.id} /></>;
  const L = t.raw('ed') as Record<string, string>;
  const second = d.data.second_lang && d.data.second?.lang === d.data.second_lang ? d.data.second : null;
  const names = new Intl.DisplayNames([locale], { type: 'language' }), langs = SECOND_LANGS.map((code) => ({ code, name: names.of(code) || code }));
  const read = asRead(d.source.read);
  const waiting = (x: (typeof papers)[number]) => !!x.draft && ['queued', 'escalated'].includes(x.draft.status);
  const canSendPapers = canWrite && d.status === 'approved' && papers.some((x) => !waiting(x));
  return (
    <div>
      <Link href={base} className="btn sm">← {t('title')}</Link>
      <div className="flex items-center gap-3 flex-wrap mt-2">
        <h1>{d.data.title} {d.number || `D-${d.seq}`}</h1><span className={`pill ${PILL[d.status]}`}>{t(`status.${d.status}`)}</span>
        {order?.po && <Link href={`/app/${slug}/orders/${encodeURIComponent(order.po)}`}>PO {order.po}</Link>}
      </div>
      <p className="muted small mt-1">{t(`kind.${d.kind}`)} · {d.data.buyer.name || '—'} · {d.currency} {cash(d.totals.total, d.currency)} · {d.totals.qty.toLocaleString('en-US')} {L.tPieces}</p>
      {q.error && <div className="notice crit mt-3">{q.error}</div>}
      {q.saved && <div className={`notice mt-3${q.tr === '0' ? ' warn' : ''}`}>{q.tr === '0' ? t('savedNoTranslation') : t('saved')}</div>}
      {q.read && <div className="notice mt-3">{t('readDone')}</div>}
      {q.paper && <div className="notice mt-3">{t(q.paper === 'removed' ? 'papers.removed' : 'papers.added')}</div>}
      {q.submitted && <div className="notice mt-3">{t('submittedDone')}</div>}
      {q.decided && <div className="notice mt-3">{t(`decided.${q.decided === 'approved' ? 'approved' : q.decided === 'void' ? 'void' : 'rejected'}`)}</div>}
      {d.status === 'draft' && d.decision_note && <div className="notice warn mt-3">{t('sentBack', { note: d.decision_note })}</div>}
      {d.status === 'void' && d.decision_note && <div className="notice crit mt-3">{t('voided', { note: d.decision_note })}</div>}

      <div className="grid gap-4 mt-4" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))' }}>
        <div className="card" style={{ borderColor: stops.length ? 'var(--crit-line)' : looks.length ? 'var(--warn-line)' : 'var(--ok-line)' }}>
          <h2 style={{ fontSize: 15 }}>{t('checkTitle')}</h2><p className="small muted mt-1">{t('checkSub')}</p>
          {!checks.length && <p className="small mt-2"><span className="pill ok">{t('checkClean')}</span></p>}
          {!!stops.length && <><p className="small mt-3" style={{ fontWeight: 600, color: 'var(--crit)' }}>{t('checkStops')}</p><ul className="small mt-1 grid gap-1" style={{ paddingLeft: 18, listStyle: 'disc' }}>{stops.map((c, i) => <li key={i}>{t(`check.${c.code}`, c.p)}</li>)}</ul></>}
          {!!looks.length && <><p className="small mt-3" style={{ fontWeight: 600 }}>{t('checkLooks')}</p><ul className="small mt-1 grid gap-1" style={{ paddingLeft: 18, listStyle: 'disc' }}>{looks.map((c, i) => <li key={i}>{t(`check.${c.code}`, c.p)}</li>)}</ul></>}
        </div>
        <div className="card">
          <h2 style={{ fontSize: 15 }}>{t('filesTitle')}</h2><p className="small muted mt-1">{d.status === 'draft' || d.status === 'submitted' ? t('filesDraft') : t('filesSub', { format: formats.find((f) => f.id === fmt.id)?.name || t('formatStandard') })}</p>
          <div className="flex gap-2 flex-wrap mt-3">
            <a className="btn sm" href={file('invoice')} target="_blank" rel="noopener">{t('fileInvoice')}</a>
            {!!d.data.cartons.length && <a className="btn sm" href={file('packing')} target="_blank" rel="noopener">{t('filePacking')}</a>}
            <a className="btn sm" href={file('xlsx')}>{t('fileXlsx')}</a>
            {d.status !== 'draft' && <a className="btn sm" href={file('json')}>{t('fileJson')}</a>}
            {accountingReady(d, fmt.spec) && fmt.spec.accounting !== 'none' && <a className="btn sm" href={file('accounting')}>{t('fileAccounting', { system: ACCOUNTING_NAME[fmt.spec.accounting] })}</a>}
          </div>
          {d.status === 'approved' && d.direction === 'customer' && fmt.spec.accounting === 'none' && <p className="small muted mt-2">{t('accountingNone')}</p>}
          {d.status === 'approved' && d.direction === 'customer' && fmt.spec.accounting === 'xero' && !accountingReady(d, fmt.spec) && <p className="small mt-2" style={{ color: 'var(--crit)' }}>{t('accountingCodes')}</p>}
          {draft && <p className="small mt-3">{t('message', { seq: draft.seq, status: t(`messageState.${['queued', 'escalated'].includes(draft.status) ? 'waiting' : draft.status === 'rejected' ? 'rejected' : draft.status === 'sent' ? 'sent' : 'approved'}`) })} <Link className="btn sm" href={`/app/${slug}/queue#q-${draft.seq}`}>{t('openQueue')}</Link></p>}
        </div>
        {(d.status !== 'void' || !!papers.length) && <div className="card" id="papers">
          <h2 style={{ fontSize: 15 }}>{t('papers.title')}</h2><p className="small muted mt-1">{t(d.status === 'approved' ? 'papers.subApproved' : 'papers.sub')}</p>
          {!papers.length && <p className="small muted mt-3">{t('papers.none')}</p>}
          {!!papers.length && <ul className="small mt-3 grid gap-2">{papers.map((x) => <li key={x.id} className="flex gap-2 items-center flex-wrap">
            {canSendPapers && <input type="checkbox" name="paper" value={x.id} form="send-papers" defaultChecked={!x.draft} disabled={waiting(x)} aria-label={x.filename} />}
            <span className="pill">{t(`papers.kind.${x.kind}`)}</span>
            <a href={`/api/docs/paper?id=${x.id}`} target="_blank" rel="noopener">{x.filename}</a><span className="muted">{mb(x.bytes)}</span>
            {x.draft && x.draft.status !== 'rejected' && <span className="muted">{t(waiting(x) ? 'papers.waiting' : 'papers.sent', { seq: x.draft.seq })}</span>}
            {canWrite && d.status !== 'submitted' && d.status !== 'void' && !paperFixed(x) && <form action={removePaper}>{hidden}<input type="hidden" name="paper" value={x.id} /><SubmitButton className="btn sm red">{t('papers.remove')}</SubmitButton></form>}
          </li>)}</ul>}
          {canSendPapers && <form id="send-papers" action={sendPapers} className="mt-3">{hidden}<SubmitButton className="btn sm primary">{t('papers.send')}</SubmitButton><p className="small muted mt-1">{t('papers.sendHelp')}</p></form>}
          {canWrite && d.status !== 'void' && papers.length < PAPER_MAX && <form action={addPaper} className="mt-3 flex gap-2 flex-wrap items-center" style={{ borderTop: '1px solid var(--line2)', paddingTop: 12 }}>{hidden}
            <select className="input" name="kind" defaultValue="auto" style={{ flex: '0 1 200px' }} aria-label={t('papers.what')}><option value="auto">{t('papers.auto')}</option>{PAPER_KINDS.map((k) => <option key={k} value={k}>{t(`papers.kind.${k}`)}</option>)}</select>
            <input className="input" type="file" name="file" required accept={PAPER_ACCEPT} style={{ flex: '1 1 220px' }} /><SubmitButton className="btn sm">{t('papers.add')}</SubmitButton>
          </form>}
        </div>}
        {d.status === 'submitted' && <div className="card" style={{ borderColor: 'var(--warn-line)' }}>
          <h2 style={{ fontSize: 15 }}>{t('decideTitle')}</h2><p className="small muted mt-1">{approver ? t('decideSub') : t('decideWait')}</p>
          {d.submit_note && <div className="notice mt-3 small" style={{ whiteSpace: 'pre-line' }}><b>{t('submitNote')}</b> {d.submit_note}</div>}
          {approver && <form action={decideDocAction} className="mt-3 grid gap-2">{hidden}
            <input className="input" name="note" placeholder={t('notePlaceholder')} maxLength={300} />
            <div className="flex gap-2 flex-wrap"><SubmitButton className="btn primary sm" name="decision" value="approved" disabled={blocked(checks)}>{draft ? t('approveSend') : t('approve')}</SubmitButton><SubmitButton className="btn sm red" name="decision" value="rejected">{t('sendBack')}</SubmitButton></div>
          </form>}
        </div>}
        {d.status === 'approved' && approver && <div className="card">
          <h2 style={{ fontSize: 15 }}>{t('voidTitle')}</h2><p className="small muted mt-1">{t('voidSub')}</p>
          <form action={voidDoc} className="mt-3 flex gap-2 flex-wrap">{hidden}<input className="input" name="note" placeholder={t('voidReason')} maxLength={300} required style={{ flex: '1 1 200px' }} /><SubmitButton className="btn sm red">{t('void')}</SubmitButton></form>
        </div>}
        {d.status === 'draft' && canWrite && <div className="card">
          <h2 style={{ fontSize: 15 }}>{t('factoryTitle')}</h2><p className="small muted mt-1">{t('factorySub')}</p>
          <form action={readFactory} className="mt-3 flex gap-2 flex-wrap items-center">{hidden}<input className="input" type="file" name="file" required accept=".xlsx,.xls,.csv,.pdf,.png,.jpg,.jpeg,.webp" style={{ flex: '1 1 220px' }} /><SubmitButton className="btn sm">{t('factoryRead')}</SubmitButton></form>
          {d.source.filename && <p className="small muted mt-2">{t('factoryLast', { file: d.source.filename })}</p>}
        </div>}
      </div>

      <div className="mt-4">
        {d.status === 'draft' && canWrite
          ? <DocEditor slug={slug} id={d.id} number={d.number || ''} issueDate={d.issue_date || ''} dueDate={d.due_date || ''} currency={d.currency} formatId={d.format_id || ''} data={d.data} formats={formats.filter((f) => f.checked).map((f) => ({ id: f.id, name: f.name }))} suggest={nextNumber(seller)} factory={read} factoryFile={d.source.filename || null} canSubmit={!blocked(checks)} hasParty={!!d.party_id} saved={q.saved || ''} langs={langs} lastNote={d.submit_note || ''} L={L} />
          : <div className="grid gap-4">{[invoiceView(meta, fmt.spec), ...(d.data.cartons.length ? [packingView(meta, fmt.spec)] : [])].flatMap((v) => second ? [v, localView(v, second.map, second.lang, languageName(second.lang))] : [v]).map((v, i) => <DocPreview key={i} v={v} />)}</div>}
      </div>
      {d.status === 'draft' && canWrite && <form action={deleteDoc} className="mt-4">{hidden}<SubmitButton className="btn sm red">{t('delete')}</SubmitButton></form>}
    </div>
  );
}
