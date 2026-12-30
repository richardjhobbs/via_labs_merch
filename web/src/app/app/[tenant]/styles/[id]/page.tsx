// The style file: the record, the confirmed tech pack and its versions, records awaiting a check, every
// conversation on the style, the drafts waiting, and the ledger of what happened to it.
import { SubmitButton } from '@/components/submit-button';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { requireTenant, viewerOf } from '@/lib/tenant';
import { seesDraft } from '@/lib/draft-scope';
import { supabaseServer } from '@/lib/supabase/server';
import { hasLlm, LANG_NAMES } from '@/lib/llm';
import { getStyle, STYLE_STATUSES, STATUS_PILL } from '@/lib/styles';
import { styleRecords, techPackVersions, costingVersions, diffTechPack } from '@/lib/records';
import { TechPackView } from '@/components/tech-pack-view';
import { PendingDraftCard } from '@/components/pending-draft';
import { UploadForm } from './upload-form';
import { StyleFields } from '../style-fields';
import { updateStyle, translateRecord } from '../actions';
import { listSamples, listMaterials, listDevMilestones, sampleName } from '@/lib/samples';
import { SamplesCard, MaterialsCard, ScheduleCard } from '@/components/dev-cards';
import { crossRef } from '@/lib/costing/library';
import { libraryRows } from '@/lib/costing/library-db';
import { COSTING_ROLES } from '@/lib/costing/load';
import { HandoverCard } from '@/components/handover-card';
import { FoldGroup } from '@/components/fold-group';

export const maxDuration = 60;
const CUSTOMER = ['brand', 'retailer', 'store', 'buying_office', 'trading'];

export default async function StylePage({ params, searchParams }: { params: Promise<{ tenant: string; id: string }>; searchParams: Promise<{ saved?: string; error?: string; edit?: string; request?: string }> }) {
  const { tenant: slug, id } = await params; const q = await searchParams;
  const ctx = await requireTenant(slug), { tenant, membership } = ctx, viewer = viewerOf(ctx);
  const [t, tt, tsm, tco] = await Promise.all([getTranslations('styles'), getTranslations('threads'), getTranslations('samples'), getTranslations('costing')]);
  const sb = await supabaseServer();
  const s = await getStyle(tenant.id, id, sb);
  if (!s) notFound();
  const [records, { data: threads }, { data: drafts }, { data: ledger }, { data: parties }, samples, materials, milestones, { data: allParties }, { data: freeOrders }, { data: linkedOrders }, { data: replied }, libRows] = await Promise.all([
    styleRecords(sb, tenant.id, id),
    sb.from('threads').select('id, subject, kind, last_message_at, summary, party_id, parties(name, kind)').eq('tenant_id', tenant.id).eq('style_id', id).order('last_message_at', { ascending: false }),
    sb.from('drafts').select('id, seq, title, body, body_en, lang, stream, gate_level, impact, priority, source_message_id, party_id, status, waiting_layer, assignee_user_id, orders(customer_id), styles(customer_id)').eq('tenant_id', tenant.id).eq('style_id', id).in('status', ['queued', 'escalated']).order('seq'),
    sb.from('ledger').select('id, at, actor, counterparty, stream, what, gate, gated').eq('tenant_id', tenant.id).eq('style_id', id).order('id', { ascending: false }).limit(30),
    sb.from('parties').select('id, name').eq('tenant_id', tenant.id).is('archived_at', null).in('kind', CUSTOMER).order('name'),
    listSamples(tenant.id, { styleId: id }, sb),
    listMaterials(tenant.id, id, sb),
    listDevMilestones(tenant.id, id, sb),
    sb.from('parties').select('id, name, kind').eq('tenant_id', tenant.id).is('archived_at', null).order('name'),
    sb.from('orders').select('id, po, style, customer_id, status').eq('tenant_id', tenant.id).is('style_id', null).eq('status', 'open').order('po'),
    sb.from('orders').select('id, po, status').eq('tenant_id', tenant.id).eq('style_id', id).order('po'),
    // points the customer's reply was matched to and nobody has checked yet (lib/answers-job.ts)
    sb.from('record_findings').select('record_id').eq('tenant_id', tenant.id).eq('style_id', id).in('status', ['open', 'asked']).not('proposed_answer', 'is', null),
    COSTING_ROLES.includes(membership.role) ? libraryRows(sb, tenant.id) : Promise.resolve(null),
  ]);
  // each material against the library (owners, managers and merchandisers): approved quality, on file, or new
  const live = materials.filter((m) => !['rejected', 'not_needed'].includes(m.status));
  const quality = libRows ? Object.fromEntries(crossRef(live, libRows, s.customer?.id || null).map((r, k) => [live[k].id, r])) : undefined;
  const qualityOpen = quality ? Object.values(quality).filter((r) => r.state !== 'approved').length : 0;
  const tps = techPackVersions(records), latest = tps[0] || null, prev = tps[1] || null;
  const costs = costingVersions(records), cost = costs[0] || null;
  const changes = diffTechPack(prev?.parsed || null, latest?.parsed || null);
  const pending = records.filter((r) => !r.confirmed_at), others = records.filter((r) => r.confirmed_at && r.kind !== 'tech_pack' && r.kind !== 'costing');
  const canEdit = membership.role !== 'viewer' && membership.id !== 'admin';
  // a tech pack, spec, BOM or brief that is uploaded and read but not yet checked: the next step is to check it, not to upload one
  const toRead = pending.find((r) => ['tech_pack', 'spec', 'bom', 'brief'].includes(r.kind) && r.read_status !== 'failed') || null;
  const base = `/app/${slug}/styles/${id}`;
  const when = (x: string) => new Date(x).toLocaleString('en-GB', { timeZone: tenant.tz, day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
  // The next step follows where the style stands (founder, 10 Dec 2026): pack to the factory, the round on its way,
  // checking it, sending it to the customer, their decision. Read from what happened, never set by hand.
  const round = samples[0] || null;
  const [{ data: packDr }, { count: measured }, { data: reviewDr }, { data: quoteDr }] = await Promise.all([
    sb.from('drafts').select('status, created_at, decided_at, parties(name)').eq('tenant_id', tenant.id).eq('style_id', id).eq('stream', 'Tech packs and specs').in('status', ['approved', 'sent']).order('created_at', { ascending: false }).limit(1),
    round ? sb.from('measurements').select('id', { count: 'exact', head: true }).eq('tenant_id', tenant.id).eq('sample_id', round.id).not('measured', 'is', null) : Promise.resolve({ count: 0 }),
    round?.received_at && s.customer?.id ? sb.from('drafts').select('status').eq('tenant_id', tenant.id).eq('style_id', id).eq('stream', 'Sample comments and approvals').eq('party_id', s.customer?.id).gte('created_at', round.received_at).in('status', ['queued', 'escalated', 'approved', 'sent']) : Promise.resolve({ data: [] as { status: string }[] }),
    sb.from('cost_sheets').select('currency, totals').eq('tenant_id', tenant.id).eq('style_id', id).eq('kind', 'customer_quote').eq('status', 'approved').order('version', { ascending: false }).limit(1),
  ]);
  const quotePrice = (quoteDr?.[0]?.totals as { price?: number } | null)?.price ?? null;
  const handoverReady = samples.some((x) => (x.type === 'pp' || x.type === 'size_set') && (x.decision === 'approved' || x.decision === 'approved_with_comments'));
  const roundName = round ? sampleName(tsm(`type.${round.type}`), round.round) : ''; // "Proto", "Proto 2", "PP sample"
  const roundHref = round ? `${base}/samples/${round.id}` : '';
  const report = round ? records.find((r) => r.kind === 'measurement_sheet' && (r.parsed as { doc?: string } | null)?.doc === 'measurement_report') : null;
  const custName = s.customer?.name || '';
  const day = (x: string) => new Date(x.length === 10 ? `${x}T12:00:00Z` : x).toLocaleDateString('en-GB', { timeZone: tenant.tz, day: '2-digit', month: 'short', year: 'numeric' });
  const money = (n: number) => Number(n).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const packParty = ((packDr?.[0]?.parties as { name?: string } | null)?.name) || '';
  const next: { title: string; note: string; href?: string; cta?: string } | null = !latest && toRead ? (canEdit ? { title: t('next.readTitle', { file: toRead.filename || toRead.title || '' }), note: t('next.readNote'), href: `${base}/records/${toRead.id}`, cta: t('next.readCta') } : null)
    : !latest ? (canEdit ? { title: t('next.addTitle'), note: t('next.addNote'), href: '#upload', cta: t('next.addCta') } : null)
    : !round && !packDr?.length ? { title: t('pack.nextTitle'), note: t('pack.nextNote'), href: `${base}/pack`, cta: `${t('pack.link')} →` }
    : !round && packDr![0].status !== 'sent' ? { title: t('next.packWaitTitle'), note: t('next.packWaitNote', { party: packParty }), href: `/app/${slug}/queue`, cta: t('next.queue') }
    : !round ? { title: t('next.waitTitle'), note: t('next.waitNote', { party: packParty, date: day((packDr![0].decided_at || packDr![0].created_at) as string) }), href: `${base}?request=1#samples`, cta: t('next.addRound') }
    : round.decision === 'approved' || round.decision === 'approved_with_comments' ? { title: t('next.approvedTitle', { round: roundName }), note: t('next.approvedNote'), href: '#handover', cta: t('next.handover') }
    : round.decision ? { title: t('next.againTitle'), note: t('next.againNote', { customer: custName, round: roundName }), href: `${base}?request=1#samples`, cta: t('next.addRound') }
    : !round.received_at && round.sent_at ? { title: t('next.receiveTitle', { round: roundName }), note: t('next.receiveNote', { date: day(round.sent_at), courier: [round.courier, round.awb].filter(Boolean).join(' ') || '-' }), href: roundHref, cta: t('next.logArrival') }
    : !round.received_at ? { title: t('next.dueTitle', { round: roundName }), note: t('next.dueNote'), href: roundHref, cta: t('next.open', { round: roundName }) }
    : !measured ? { title: t('next.checkTitle', { round: roundName }), note: t(report ? 'next.checkNoteReport' : 'next.checkNote'), href: report ? `${roundHref}?fill=${report.id}` : roundHref, cta: report ? t('next.fill') : t('next.open', { round: roundName }) }
    : !reviewDr?.length ? { title: t('next.sendTitle', { round: roundName, customer: custName }), note: t('next.sendNote', { customer: custName }), href: `${roundHref}#send`, cta: t('next.open', { round: roundName }) }
    : reviewDr.some((d) => d.status === 'queued' || d.status === 'escalated') ? { title: t('next.queueTitle', { customer: custName }), note: t('next.queueNote', { customer: custName, round: roundName }), href: `/app/${slug}/queue`, cta: t('next.queue') }
    : { title: t('next.decisionTitle', { customer: custName, round: roundName }), note: t('next.decisionNote'), href: roundHref, cta: t('next.open', { round: roundName }) };
  const labels = { waiting: tt('pendingReply'), approve: tt('approve'), hold: tt('hold'), reject: tt('reject'), impact: tt('impact'), english: tt('english') };
  return (
    <div className="max-w-5xl">
      <Link href={`/app/${slug}/styles`} className="btn sm">← {t('title')}</Link>
      <div className="flex items-baseline gap-3 mt-2 flex-wrap"><h1>{s.code}</h1>{s.name && <span style={{ fontSize: 18 }}>{s.name}</span>}<span className={`pill ${STATUS_PILL[s.status]}`}>{t(`status.${s.status}`)}</span><span className="muted small">{[s.customer?.name, s.season, s.category].filter(Boolean).join(' · ')}</span>
        {canEdit && !q.edit && <Link className="btn sm ml-auto" href={`${base}?edit=1`}>{t('edit')}</Link>}</div>
      {(() => { const m = (s.meta || {}) as { provisional?: boolean; from_file?: string; duplicate_of?: string; customer_name?: string }; return <>
        {m.provisional && <div className="notice warn mt-3 small">{t('provisionalStyle', { file: m.from_file || '' })}</div>}
        {m.duplicate_of && <div className="notice warn mt-3 small">{t('duplicateStyle')} <Link className="btn sm" href={`/app/${slug}/styles/${m.duplicate_of}`}>{t('openOther')}</Link></div>}
        {m.customer_name && !s.customer && <div className="notice mt-3 small">{t('customerNotOnFile', { name: m.customer_name })}</div>}
      </>; })()}
      {q.saved && <div className="notice mt-3">{t('saved')}</div>}{q.error && <div className="notice crit mt-3">{q.error}</div>}
      {!!replied?.length && <div className="notice mt-3 flex items-center gap-2 flex-wrap"><span>{t('assess.reply.waiting', { n: replied.length })}</span><Link className="btn sm" href={`${base}/records/${replied[0].record_id}`}>{t('assess.reply.check')}</Link></div>}
      {q.edit && canEdit && (
        <form action={updateStyle} className="card mt-4 grid gap-4"><input type="hidden" name="tenant" value={slug} /><input type="hidden" name="id" value={id} />
          <StyleFields s={s} customers={parties || []} currency={tenant.currency} />
          <label className="f"><span>{t('colStatus')}</span><select className="input" name="status" defaultValue={s.status} style={{ maxWidth: 260 }}>{STYLE_STATUSES.map((x) => <option key={x} value={x}>{t(`status.${x}`)}</option>)}</select></label>
          <div className="flex gap-2"><SubmitButton className="btn primary">{t('save')}</SubmitButton><Link className="btn" href={base}>{t('cancel')}</Link></div>
        </form>
      )}
      {next && <div className="mt-4 p-3 flex items-center gap-3 flex-wrap" style={{ background: 'var(--accent-soft)', borderRadius: 10 }}><div className="small" style={{ flex: '1 1 320px' }}><b>{next.title}</b><div className="muted mt-1">{next.note}</div></div>{next.href && <Link className="btn primary" href={next.href}>{next.cta}</Link>}</div>}
      <div className="grid gap-4 mt-4 lg:grid-cols-[1.5fr_1fr]" style={{ alignItems: 'start' }}>
        <FoldGroup id="style-main" initial={q.request === '1' ? 'samples' : !latest ? (canEdit ? 'upload' : 'techpack') : round ? 'samples' : 'techpack'} className="grid gap-3">
          {!!pending.length && <div className="card" data-nofold="" style={{ borderLeft: '3px solid #c9a24a' }}><h2>{t('awaitingCheck', { n: pending.length })}</h2><p className="muted small mt-1">{t('awaitingNote')}</p>
            {pending.map((r) => <div key={r.id} className="small flex items-center gap-2 flex-wrap mt-2" style={{ borderTop: '1px solid var(--line2)', paddingTop: 8 }}><span className="pill warn">{t(`kinds.${r.kind}`)}</span><b>{r.filename || r.title}</b><span className="muted">{r.created_by_name} · {when(r.created_at)}</span>{r.read_status === 'pending' && <span className="pill agent">{t('readingPill')}</span>}<Link className="btn primary sm ml-auto" href={`${base}/records/${r.id}`}>{t('check')}</Link></div>)}
          </div>}
          <div className="card" id="techpack">
            <div className="flex items-center gap-2 flex-wrap"><h2>{t('techPack')}</h2>{latest ? <span className="pill ok">v{latest.version}{latest.parsed?.version_label ? ` · ${latest.parsed.version_label}` : ''}</span> : <span className="muted small">{t('noTechPack')}</span>}
              {latest && <a className="btn sm ml-auto" href={`/api/records/file?id=${latest.id}`} target="_blank" rel="noopener">{t('openFile')}</a>}</div>
            {latest && !!changes.length && <div className="mt-3 p-3 small" style={{ background: 'var(--accent-soft)', borderRadius: 10 }}><b style={{ color: 'var(--accent)' }}>{t('changedSince', { v: prev!.version })}</b><ul className="mt-1 grid gap-1" style={{ paddingLeft: 18 }}>{changes.slice(0, 12).map((c, i) => <li key={i}><span className="muted">{t(`area.${c.area}`)}:</span> {c.what}</li>)}{changes.length > 12 && <li className="muted">{t('moreChanges', { n: changes.length - 12 })}</li>}</ul></div>}
            {latest?.parsed && <details className="mt-3" open={!changes.length}><summary className="small font-medium" style={{ cursor: 'pointer' }}>{t('showTechPack')}</summary><div className="mt-3"><TechPackView tp={latest.parsed} lang={Object.keys(latest.parsed.translations || {})[0]} /></div></details>}
            {latest && !latest.parsed && <p className="muted small mt-2">{t('notRead')}</p>}
            {latest?.parsed && canEdit && !!latest.parsed.construction.length && <form action={translateRecord} className="flex gap-2 items-center mt-3 small flex-wrap"><input type="hidden" name="tenant" value={slug} /><input type="hidden" name="style" value={id} /><input type="hidden" name="id" value={latest.id} />
              <span className="muted">{t('translateFor')}</span><select name="lang" className="input sm" style={{ width: 'auto' }} defaultValue={s.customer?.lang === 'zh' ? 'bn' : 'zh'}>{['zh', 'bn', 'vi', 'ja', 'tr', 'es', 'pt', 'ur', 'hi', 'de', 'en'].map((l) => <option key={l} value={l}>{LANG_NAMES[l] || l}</option>)}</select><SubmitButton className="btn sm">{t('translate')}</SubmitButton>
              {!!Object.keys(latest.parsed.translations || {}).length && <span className="muted">{t('translated', { langs: Object.keys(latest.parsed.translations!).map((l) => LANG_NAMES[l] || l).join(', ') })}</span>}</form>}
            {tps.length > 1 && <div className="mt-3 small"><span className="muted">{t('versions')}:</span> {tps.map((r) => <Link key={r.id} className="pill mr-1" href={`${base}/records/${r.id}`}>v{r.version}{r.parsed?.version_label ? ` ${r.parsed.version_label}` : ''} · {new Date(r.confirmed_at!).toLocaleDateString('en-GB', { timeZone: tenant.tz, day: '2-digit', month: 'short' })}</Link>)}</div>}
          </div>
          {canEdit && !latest && <div id="upload"><UploadForm tenant={slug} styleId={id} live={hasLlm()} /></div>}
          {['owner', 'manager', 'merchandiser'].includes(membership.role) && <div className="card"><div className="flex items-center gap-2 flex-wrap"><h2>{tco('ours')}</h2><Link className="btn sm ml-auto" href={`${base}/costing`}>{tco('openOurs')}</Link></div><p className="muted small mt-1">{tco('oursNote')}</p></div>}
          {cost && <div className="card"><div className="flex items-center gap-2 flex-wrap"><h2>{t('costing.title')}</h2><span className="pill ok">v{cost.version}{cost.parsed?.version_label ? ` · ${cost.parsed.version_label}` : ''}</span>{cost.parsed?.supplier && <span className="muted small">{cost.parsed.supplier}</span>}<Link className="btn sm ml-auto" href={`${base}/records/${cost.id}`}>{t('costing.open')}</Link></div>
            {cost.parsed && <div className="mt-3 flex gap-4 flex-wrap small">
              <div><div className="muted">{t('costing.price')}{cost.parsed.incoterm ? ` ${cost.parsed.incoterm}` : ''}</div><b style={{ fontSize: 18 }}>{cost.parsed.price != null ? `${cost.parsed.currency || ''} ${money(cost.parsed.price)}` : '—'}</b></div>
              <div><div className="muted">{t('fTargetPrice')}</div><b style={{ fontSize: 18 }}>{s.target_price != null ? `${s.currency} ${money(s.target_price)}` : '—'}</b></div>
              {cost.parsed.total_cost != null && <div><div className="muted">{t('costing.totalCost')}</div><b style={{ fontSize: 18 }}>{cost.parsed.currency || ''} {money(cost.parsed.total_cost)}</b></div>}
              {cost.parsed.price != null && s.target_price != null && (!cost.parsed.currency || cost.parsed.currency === s.currency) && <div className="self-end"><span className={`pill ${cost.parsed.price > s.target_price ? 'crit' : 'ok'}`}>{cost.parsed.price > s.target_price ? t('costing.above', { n: `${s.currency} ${money(cost.parsed.price - s.target_price)}` }) : t('costing.within', { n: `${s.currency} ${money(s.target_price - cost.parsed.price)}` })}</span></div>}
              {cost.parsed.valid_until && <div><div className="muted">{t('costing.validUntil')}</div><b>{/^\d{4}-\d{2}-\d{2}$/.test(cost.parsed.valid_until) ? day(cost.parsed.valid_until) : cost.parsed.valid_until}</b></div>}
            </div>}
            {costs.length > 1 && <div className="mt-3 small"><span className="muted">{t('versions')}:</span> {costs.map((r) => <Link key={r.id} className="pill mr-1" href={`${base}/records/${r.id}`}>v{r.version}{r.parsed?.price != null ? ` ${r.parsed.currency || ''} ${money(r.parsed.price)}` : ''}</Link>)}</div>}
          </div>}
          {!!others.length && <div className="card"><h2>{t('otherRecords')}</h2>{others.map((r) => <div key={r.id} className="small flex items-center gap-2 flex-wrap mt-2" style={{ borderTop: '1px solid var(--line2)', paddingTop: 8 }}><span className="pill">{t(`kinds.${r.kind}`)}</span><Link href={`${base}/records/${r.id}`}>{r.title || r.filename}</Link><span className="muted">v{r.version} · {r.created_by_name} · {when(r.created_at)}</span>{r.storage_path && <a className="btn sm ml-auto" href={`/api/records/file?id=${r.id}`} target="_blank" rel="noopener">{t('openFile')}</a>}</div>)}</div>}
          <ScheduleCard slug={slug} styleId={id} rows={milestones} targetDelivery={s.target_delivery} canEdit={canEdit} tz={tenant.tz} />
          <SamplesCard slug={slug} styleId={id} samples={samples} parties={allParties || []} canEdit={canEdit} tz={tenant.tz} techPackVersion={latest?.version ?? null} openAdd={q.request === '1'} />
          <MaterialsCard slug={slug} styleId={id} materials={materials} parties={allParties || []} canEdit={canEdit} hasBom={!!latest?.parsed?.bom.length} currency={s.currency} quality={quality} />
          <HandoverCard slug={slug} s={s} parties={allParties || []} orders={freeOrders || []} linked={linkedOrders || []} canEdit={canEdit && ['owner', 'manager', 'merchandiser'].includes(membership.role)} techPackVersion={latest?.version ?? null} colours={(latest?.parsed?.colourways || []).map((c) => c.name)} sizes={latest?.parsed?.sizes ?? null} qualityOpen={qualityOpen} ready={handoverReady} quote={quotePrice != null ? { currency: quoteDr![0].currency as string, price: quotePrice } : null} />
          {canEdit && latest && <div id="upload"><UploadForm tenant={slug} styleId={id} live={hasLlm()} /></div>}
          <div className="card"><div className="flex items-center gap-2"><h2>{t('styleFile')}</h2><span className="muted small">{t('fileCount', { n: threads?.length || 0 })}</span></div>
            {!threads?.length && <p className="muted small mt-2">{t('noConversations')}</p>}
            {(threads || []).map((th) => { const p = th.parties as unknown as { name: string; kind: string } | null; return <div key={th.id} className="small mt-2" style={{ borderTop: '1px solid var(--line2)', paddingTop: 8 }}><div className="flex items-center gap-2 flex-wrap"><span className={`pill ${CUSTOMER.includes(p?.kind || '') ? 'agent' : ''}`}>{p?.name || '—'}</span><Link href={`/app/${slug}/threads/${th.id}`}>{th.subject || tt('conversation')}</Link><span className="muted ml-auto">{th.last_message_at ? when(th.last_message_at) : ''}</span></div>{th.summary && <div className="muted mt-1">{th.summary.slice(0, 200)}</div>}</div>; })}
            {(drafts || []).filter((d) => seesDraft(d, viewer)).map((d) => <div key={d.id} className="grid mt-3"><PendingDraftCard slug={slug} back={base} d={d} labels={labels} tenantId={tenant.id} me={viewer.userId} /></div>)}
          </div>
        </FoldGroup>
        <FoldGroup id="style-side" initial="details" className="grid gap-3" >
          <div className="card small" id="details"><h3>{t('details')}</h3><dl className="mt-2 grid gap-1" style={{ gridTemplateColumns: 'auto 1fr', columnGap: 12 }}>
            <dt className="muted">{t('fCustomer')}</dt><dd>{s.customer?.name || '—'}</dd><dt className="muted">{t('fSeason')}</dt><dd>{s.season || '—'}</dd><dt className="muted">{t('fCategory')}</dt><dd>{s.category || '—'}</dd>
            <dt className="muted">{t('fTargetPrice')}</dt><dd>{s.target_price != null ? `${s.currency} ${money(s.target_price)}` : '—'}</dd><dt className="muted">{t('fTargetDelivery')}</dt><dd>{s.target_delivery ? day(s.target_delivery) : '—'}</dd><dt className="muted">{t('fPlmRef')}</dt><dd style={{ overflowWrap: 'anywhere' }}>{s.plm_ref ? (/^https?:/.test(s.plm_ref) ? <a className="btn sm" href={s.plm_ref} target="_blank" rel="noopener">{t('openPlm')}</a> : s.plm_ref) : '—'}</dd>
          </dl>{s.description && <p className="mt-2">{s.description}</p>}</div>
          <div className="card small"><h3>{t('ledger')}</h3>
            {(ledger || []).map((r) => <div key={r.id} className="mt-2" style={{ borderTop: '1px solid var(--line2)', paddingTop: 6 }}><div className="muted">{when(r.at)} · {r.actor}{r.stream ? ` · ${r.stream}` : ''}</div><div>{r.what}</div></div>)}
            {!ledger?.length && <p className="muted mt-2">{t('noLedger')}</p>}
          </div>
        </FoldGroup>
      </div>
    </div>
  );
}
