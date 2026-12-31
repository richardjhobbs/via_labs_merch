// One record: what the model read, against the previous confirmed version, and the person's confirmation.
// Confirmed records are read-only here (a change is a new version).
import { SubmitButton } from '@/components/submit-button';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { requireTenant } from '@/lib/tenant';
import { supabaseServer } from '@/lib/supabase/server';
import { LANG_NAMES } from '@/lib/llm';
import { getStyle } from '@/lib/styles';
import { styleRecords, techPackVersions, costingVersions, diffTechPack, techPackOf, costingOf, RECORD_KINDS, type RecordRow } from '@/lib/records';
import { TechPackView } from '@/components/tech-pack-view';
import { CostingView } from '@/components/costing-view';
import { ModelViewer } from '@/components/model-viewer';
import { FindingsCard } from '@/components/findings-card';
import { recordFindings } from '@/lib/assess-job';
import { assessable, findingCounts } from '@/lib/assess';
import { ConfirmForm } from './confirm-form';
import { developBrief } from '../../assess-actions';
import { LibraryCheck } from '@/components/library-check';
import { COSTING_ROLES } from '@/lib/costing/load';
import { crossRef } from '@/lib/costing/library';
import { libraryRows } from '@/lib/costing/library-db';
import { PrintButton } from '@/app/app/[tenant]/esg/report/[id]/print-button';

export const maxDuration = 60;

export default async function RecordPage({ params, searchParams }: { params: Promise<{ tenant: string; id: string; rid: string }>; searchParams: Promise<{ saved?: string; error?: string; asked?: string; checking?: string; developing?: string }> }) {
  const { tenant: slug, id, rid } = await params; const q = await searchParams;
  const { tenant, membership } = await requireTenant(slug);
  const t = await getTranslations('styles');
  const sb = await supabaseServer();
  // the materials library is read by owners, managers and merchandisers only
  const seesLibrary = COSTING_ROLES.includes(membership.role);
  const [s, records, findings, { data: meta }, { data: tn }, libRows] = await Promise.all([getStyle(tenant.id, id, sb), styleRecords(sb, tenant.id, id), recordFindings(sb, tenant.id, rid), sb.from('records').select('assessment').eq('tenant_id', tenant.id).eq('id', rid).maybeSingle(), sb.from('tenants').select('settings').eq('id', tenant.id).maybeSingle(), seesLibrary ? libraryRows(sb, tenant.id) : Promise.resolve([])]);
  if (!s) notFound();
  const r = records.find((x) => x.id === rid) as RecordRow | undefined;
  if (!r) notFound();
  const tps = techPackVersions(records), costs = costingVersions(records);
  // compare with the latest confirmed tech pack (for a pending one) or with the version it superseded
  const against = r.confirmed_at ? tps.find((x) => x.id === r.supersedes_id) || null : r.kind === 'tech_pack' ? tps[0] || null : null;
  const tp = techPackOf(r), cost = costingOf(r), is3d = r.kind === 'model_3d';
  const changes = tp && against?.parsed ? diffTechPack(against.parsed, tp) : [];
  const prevCost = r.kind === 'costing' ? (r.confirmed_at ? costs.find((x) => x.id === r.supersedes_id) : costs[0]) || null : null;
  const versionsOfKind = r.kind === 'costing' ? costs : r.kind === 'tech_pack' ? tps : records.filter((x) => x.kind === r.kind && x.confirmed_at && x.id !== r.id).sort((a, b) => b.version - a.version);
  const canEdit = membership.role !== 'viewer' && membership.id !== 'admin';
  // points asked in a draft that still waits for approval have not reached the customer: the card says so
  const askedIn = [...new Set(findings.filter((f) => f.status === 'asked' && f.draft_id).map((f) => f.draft_id as string))];
  const { data: waitingDr } = askedIn.length ? await sb.from('drafts').select('id').eq('tenant_id', tenant.id).in('id', askedIn).in('status', ['queued', 'escalated']) : { data: [] };
  const unsent = !!waitingDr?.length;
  // the assessment follows the reading by a few seconds; the page waits for it only while it can still be on its way
  const assessedAt = (meta?.assessment as { at?: string } | null)?.at || null;
  const showFindings = assessable(tp) && r.read_status === 'done';
  const awaiting = showFindings && (!!q.checking || (!assessedAt && Date.now() - new Date(r.created_at).getTime() < 4 * 60 * 1000));
  // the conversation each matched reply sits in, for the link beside the customer's words
  const msgIds = [...new Set(findings.flatMap((f) => [f.proposed_message_id, f.answer_message_id]).filter((x): x is string => !!x))];
  const { data: msgs } = msgIds.length ? await sb.from('messages').select('id, thread_id').eq('tenant_id', tenant.id).in('id', msgIds) : { data: [] };
  const threadOf = Object.fromEntries((msgs || []).filter((x) => x.thread_id).map((x) => [x.id as string, x.thread_id as string]));
  const openFindings = findingCounts(findings);
  // brief to tech pack (add-on): a brief shows its proposal or the way to ask for one; a proposal names its brief
  const briefAddon = !!(tn?.settings as { addons?: Record<string, boolean> } | null)?.addons?.brief_tech_pack;
  const dev = (meta?.assessment as { developed?: string; developing?: string; error?: string } | null) || {};
  const proposal = r.kind === 'brief' && dev.developed ? records.find((x) => x.id === dev.developed) || null : null;
  const developing = r.kind === 'brief' && briefAddon && !proposal && !dev.error && r.read_status === 'done' && (!!q.developing || (!!dev.developing && Date.now() - new Date(dev.developing).getTime() < 5 * 60 * 1000) || (!dev.developing && Date.now() - new Date(r.created_at).getTime() < 2 * 60 * 1000));
  const fromBrief = tp?.proposed_from ? records.find((x) => x.id === tp.proposed_from) || null : null;
  const base = `/app/${slug}/styles/${id}`;
  // the reading's materials against the library: live, so it is there as soon as the tech pack has been read
  const bom = seesLibrary && r.read_status === 'done' ? tp?.bom || [] : [];
  const refs = bom.length ? crossRef(bom, libRows, s.customer?.id || null) : [];
  return (
    <div className="max-w-5xl">
      <Link href={base} className="btn sm">← {s.code}{s.name ? ` ${s.name}` : ''}</Link>
      <div className="flex items-baseline gap-3 mt-2 flex-wrap"><h1>{r.confirmed_at ? `${t(`kinds.${r.kind}`)} v${r.version}` : t('checkTitle')}</h1>{r.confirmed_at ? <span className="pill ok">{t('confirmedOn', { date: new Date(r.confirmed_at).toLocaleDateString('en-GB', { timeZone: tenant.tz, day: '2-digit', month: 'short' }) })}</span> : <span className="pill warn">{t('unconfirmed')}</span>}
        {tp && <span className="ml-auto no-print"><PrintButton label={t('develop.print')} /></span>}
        {r.storage_path && <a className="btn sm no-print" href={`/api/records/file?id=${r.id}`} target="_blank" rel="noopener">{t('openFile')}</a>}</div>
      <p className="muted small mt-1">{r.filename}{r.bytes ? ` · ${r.bytes < 104858 ? `${Math.max(1, Math.round(r.bytes / 1024))} KB` : `${(r.bytes / 1048576).toFixed(1)} MB`}` : ''} · {t(`sources.${r.source}`)} · {r.created_by_name} · {new Date(r.created_at).toLocaleString('en-GB', { timeZone: tenant.tz, day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}</p>
      {q.saved && <div className="notice mt-3">{t('saved')}</div>}{q.asked && <div className="notice mt-3">{t('assess.asked', { ref: `Q-${q.asked}` })} <Link className="btn sm" href={`/app/${slug}/queue`}>{t('assess.openQueue')}</Link></div>}
      {awaiting && r.read_status !== 'pending' && <><meta httpEquiv="refresh" content={`8;url=${base}/records/${r.id}`} /><div className="notice mt-3 small">{t('assess.checking')}</div></>}{q.error && <div className="notice crit mt-3">{q.error}</div>}
      {r.read_status === 'pending' && <><meta httpEquiv="refresh" content="6" /><div className="notice mt-3 small">{t('reading')}</div></>}
      {developing && <><meta httpEquiv="refresh" content={`10;url=${base}/records/${r.id}`} /><div className="notice mt-3 small">{t('develop.working')}</div></>}
      {proposal && <div className="notice mt-3">{t('develop.done')} <Link className="btn sm" href={`${base}/records/${proposal.id}`}>{t('develop.open')}</Link></div>}
      {tp?.proposed_from && <div className="notice warn mt-3 small">{t('develop.banner')}{fromBrief && <> <Link href={`${base}/records/${fromBrief.id}`}>{fromBrief.filename}</Link></>}</div>}
      {r.kind === 'brief' && briefAddon && canEdit && r.read_status === 'done' && !developing && <form action={developBrief} className="mt-3"><input type="hidden" name="tenant" value={slug} /><input type="hidden" name="style" value={id} /><input type="hidden" name="id" value={r.id} /><SubmitButton className={`btn sm ${proposal ? '' : 'primary'}`}>{proposal ? t('develop.again') : t('develop.button')}</SubmitButton> <span className="muted small">{t('develop.note')}</span></form>}
      {r.read_status === 'failed' && <div className="notice crit mt-3 small">{t('readFailed')}</div>}
      {!r.confirmed_at && r.read_status !== 'pending' && <div className="notice mt-3 small">{is3d ? t('checkIntro3d') : tp || cost ? t('checkIntro') : t('checkIntroNotRead')}</div>}
      <div className="grid gap-4 mt-4 lg:grid-cols-[1fr_360px]">
        <div className="grid gap-4">
          {!!changes.length && <div className="card" style={{ background: 'var(--accent-soft)' }}><b className="small" style={{ color: 'var(--accent)' }}>{r.confirmed_at ? t('changedSince', { v: against!.version }) : t('changesVsLatest', { v: against!.version })}</b><ul className="mt-1 grid gap-1 small" style={{ paddingLeft: 18 }}>{changes.map((c, i) => <li key={i}><span className="muted">{t(`area.${c.area}`)}:</span> {c.what}</li>)}</ul></div>}
          {against && !changes.length && tp && <div className="notice small">{t('noChanges', { v: against.version })}</div>}
          {cost && prevCost?.parsed && prevCost.parsed.price != null && cost.price != null && <div className="card small" style={{ background: 'var(--accent-soft)' }}><b style={{ color: 'var(--accent)' }}>{t('costing.vsPrevious', { v: prevCost.version })}</b> {prevCost.parsed.currency || ''} {prevCost.parsed.price} → {cost.currency || ''} {cost.price}</div>}
          {showFindings && <FindingsCard unsent={unsent} findings={findings} slug={slug} styleId={id} recordId={r.id} canEdit={canEdit} hasCustomer={!!s.customer} assessedAt={assessedAt} tz={tenant.tz} threadOf={threadOf} />}
          {is3d && r.storage_path && <div className="card"><ModelViewer recordId={r.id} filename={r.filename || ''} labels={{ loading: t('model.loading'), openIn: t('model.openIn', { tool: '{tool}' }), download: t('openFile') }} /></div>}
          {!tp && !cost && !is3d && <div className="card"><p className="muted small">{r.read_status === 'pending' ? t('reading') : t('notRead')}</p></div>}
        </div>
        <div className="grid gap-4" style={{ alignContent: 'start' }}>
          {!r.confirmed_at && canEdit && r.read_status !== 'pending' && (
            <ConfirmForm labels={{ confirm: t('confirm'), confirming: t('confirming'), discard: t('discard') }}><input type="hidden" name="tenant" value={slug} /><input type="hidden" name="style" value={id} /><input type="hidden" name="id" value={r.id} />
              <h2>{t('confirmTitle')}</h2>
              {openFindings.open > 0 && <p className="muted small">{t('assess.confirmNote', { n: openFindings.open })}</p>}
              <label className="f"><span>{t('recordKind')}</span><select className="input" name="kind" defaultValue={r.kind}>{RECORD_KINDS.map((k) => <option key={k} value={k}>{t(`kinds.${k}`)}</option>)}</select></label>
              <label className="f"><span>{t('fTitle')}</span><input className="input" name="title" maxLength={200} defaultValue={r.title || r.filename || ''} /></label>
              <label className="f"><span>{t('fVersionLabel')}</span><input className="input" name="version_label" maxLength={60} defaultValue={tp?.version_label || cost?.version_label || ''} placeholder="v3, Rev B, 2026-11-09" /></label>
              <label className="f"><span>{t('fLang')}</span><select className="input" name="lang" defaultValue={tp?.lang || cost?.lang || r.lang || 'en'}>{Object.entries(LANG_NAMES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
              <label className="f"><span>{t('fNote')}</span><input className="input" name="note" maxLength={500} placeholder={t('fNoteHint')} /></label>
              <p className="muted small">{versionsOfKind.length ? t('willBeVersion', { v: (versionsOfKind[0]?.version || 0) + 1, prev: versionsOfKind[0]?.version || 0 }) : t('willBeFirst')}</p>
            </ConfirmForm>
          )}
          {r.confirmed_at && <div className="card small"><h3>{t('details')}</h3><dl className="mt-2 grid gap-1" style={{ gridTemplateColumns: 'auto 1fr', columnGap: 12 }}><dt className="muted">{t('recordKind')}</dt><dd>{t(`kinds.${r.kind}`)}</dd><dt className="muted">{t('fTitle')}</dt><dd>{r.title}</dd><dt className="muted">{t('fLang')}</dt><dd>{r.lang ? LANG_NAMES[r.lang] || r.lang : '—'}</dd>{against && <><dt className="muted">{t('supersedes')}</dt><dd><Link href={`${base}/records/${against.id}`}>v{against.version}</Link></dd></>}</dl></div>}
        </div>
      </div>
      {bom.length > 0 && <div className="mt-4"><LibraryCheck slug={slug} styleId={id} recordId={r.id} lines={bom} refs={refs} customer={s.customer?.name || null} canEdit={canEdit} back={`${base}/records/${r.id}#library`} /></div>}
      {tp && <div className="card mt-4"><TechPackView tp={tp} lang={Object.keys(tp.translations || {})[0]} /></div>}
      {cost && <div className="card mt-4"><CostingView c={cost} target={{ price: s.target_price, currency: s.currency }} /></div>}
    </div>
  );
}
