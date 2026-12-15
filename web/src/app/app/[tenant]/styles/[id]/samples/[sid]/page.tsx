// One sample round: what was requested, sent and received; the measurements against the spec of the tech pack
// version it was made to; comments and the decision. The decision is a person's action, here only.
import { SubmitButton } from '@/components/submit-button';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { requireTenant } from '@/lib/tenant';
import { supabaseServer } from '@/lib/supabase/server';
import { getStyle } from '@/lib/styles';
import { styleRecords, techPackVersions } from '@/lib/records';
import { getSample, sampleMeasurements, sampleState, specRows, STATE_PILL, DECISIONS, DECISION_SOURCES, DECISION_PILL, sampleName } from '@/lib/samples';
import { updateSampleEvents, reviewSample } from '../../sample-actions';
import { draftSampleReview } from '../../sample-send-actions';
import { SEND_KINDS } from '@/lib/sample-send';
import { fillFromReport } from '@/lib/measure-fill';
import type { MeasurementReport } from '@/lib/records';

const MAKERS = ['factory', 'sample_room', 'mill', 'trim_supplier', 'other'];

export default async function SamplePage({ params, searchParams }: { params: Promise<{ tenant: string; id: string; sid: string }>; searchParams: Promise<{ saved?: string; error?: string; drafted?: string; fill?: string }> }) {
  const { tenant: slug, id, sid } = await params; const q = await searchParams;
  const { tenant, membership } = await requireTenant(slug);
  const [t, ts] = await Promise.all([getTranslations('samples'), getTranslations('styles')]);
  const sb = await supabaseServer();
  const [s, smp] = await Promise.all([getStyle(tenant.id, id, sb), getSample(tenant.id, sid, sb)]);
  if (!s || !smp || smp.style_id !== id) notFound();
  const [records, measured, { data: parties }, { data: ledger }, { data: photos }] = await Promise.all([
    styleRecords(sb, tenant.id, id),
    sampleMeasurements(sb, sid),
    sb.from('parties').select('id, name, kind').eq('tenant_id', tenant.id).is('archived_at', null).in('kind', MAKERS).order('name'),
    sb.from('ledger').select('id, at, actor, what, gate').eq('tenant_id', tenant.id).eq('style_id', id).contains('ref', { sample_id: sid }).order('id', { ascending: false }).limit(20),
    sb.from('records').select('id, kind, filename, title, created_at, created_by_name').eq('tenant_id', tenant.id).eq('sample_id', sid).order('created_at', { ascending: false }),
  ]);
  const tps = techPackVersions(records);
  const against = tps.find((r) => r.id === smp.against_record_id) || tps[0] || null;
  const spec = specRows(against?.parsed || null, smp.size);
  // the grid: saved measurements when there are any, else the spec rows ready to be measured
  const grid = measured.length ? measured.map((m) => ({ code: m.pom_code, name: m.pom_name, spec: m.spec, tolm: m.tol_minus, tolp: m.tol_plus, measured: m.measured, unit: m.unit, pass: m.pass, comment: m.comment })) : spec.map((p) => ({ code: p.pom_code, name: p.pom_name, spec: p.spec, tolm: p.tol_minus, tolp: p.tol_plus, measured: null as number | null, unit: p.unit, pass: null as boolean | null, comment: null as string | null }));
  // a measurement report on the style fills the grid as a proposal: nothing is saved until a person presses Save
  const reports = records.filter((r) => r.kind === 'measurement_sheet');
  const fillRec = q.fill ? reports.find((r) => r.id === q.fill && (r.parsed as { doc?: string } | null)?.doc === 'measurement_report') || null : null;
  const rep = fillRec ? (fillRec.parsed as unknown as MeasurementReport) : null;
  const filled = rep ? fillFromReport(grid, rep.rows) : null;
  const rows = grid.map((r, i) => { const f = filled?.fills[i]; return f ? { ...r, measured: f.measured ?? r.measured, comment: f.comment ?? r.comment, from: f.from } : { ...r, from: null as string | null }; });
  const nFilled = filled ? filled.fills.filter(Boolean).length : 0;
  const sizeOff = !!(rep?.size && smp.size && rep.size.trim().toLowerCase() !== smp.size.trim().toLowerCase());
  const fails = measured.filter((m) => m.pass === false).length;
  const state = sampleState(smp);
  const canEdit = membership.role !== 'viewer' && membership.id !== 'admin';
  const canSend = ['owner', 'manager', 'merchandiser', 'qc'].includes(membership.role) && membership.id !== 'admin' && !smp.decision;
  const sendable = records.filter((r) => r.storage_path && SEND_KINDS.includes(r.kind) && r.source !== 'portal');
  const base = `/app/${slug}/styles/${id}`;
  const when = (x: string) => new Date(x).toLocaleString('en-GB', { timeZone: tenant.tz, day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
  return (
    <div className="max-w-5xl">
      <Link href={base} className="btn sm">← {s.code}{s.name ? ` ${s.name}` : ''}</Link>
      <div className="flex items-baseline gap-3 mt-2 flex-wrap"><h1>{sampleName(t(`type.${smp.type}`), smp.round)}</h1>{smp.size && <span className="pill">{smp.size}</span>}{smp.colourway && <span className="pill">{smp.colourway}</span>}<span className={`pill ${STATE_PILL[state]}`}>{t(`state.${state}`)}</span><span className="muted small">{smp.maker?.name || ''}{against ? ` · ${ts('techPack')} v${against.version}` : ''}</span></div>
      {q.saved && <div className="notice mt-3">{ts('saved')}</div>}{q.drafted && <div className="notice mt-3">{t('sendDrafted', { ref: `Q-${q.drafted}` })} <Link href={`/app/${slug}/queue`} className="btn sm">{t('sendOpenQueue')}</Link></div>}{q.error && <div className="notice crit mt-3">{q.error}</div>}
      {smp.decision && <div className={`notice mt-3 ${DECISION_PILL[smp.decision] === 'crit' ? 'crit' : DECISION_PILL[smp.decision] === 'warn' ? 'warn' : ''}`}><b>{t(`decision.${smp.decision}`)}</b> · {smp.decided_by_name}{smp.reviewed_at ? ` · ${when(smp.reviewed_at)}` : ''}</div>}
      <div className="grid gap-4 mt-4 lg:grid-cols-[1fr_340px]">
        <div className="grid gap-4">
          <div className="card">
            <div className="flex items-center gap-2 flex-wrap"><h2>{t('measurements')}</h2><span className="muted small">{against ? t('againstSpec', { v: against.version, size: smp.size || against.parsed?.poms[0]?.base_size || '' }) : t('noSpec')}</span>{measured.length ? <span className={`pill ${fails ? 'crit' : 'ok'}`}>{t('fails', { n: fails })}</span> : null}</div>
            {canEdit && !!reports.length && <div className="mt-3 p-3 grid gap-2 small" style={{ border: '1px solid var(--card-line)', borderRadius: 10 }}>
              <div className="font-medium">{t('fillTitle')}</div>
              <p className="muted" style={{ margin: 0 }}>{t('fillNote')}</p>
              {reports.map((r) => <div key={r.id} className="flex items-center gap-2 flex-wrap"><a href={`/api/records/file?id=${r.id}`} target="_blank" rel="noopener">{r.title || r.filename}</a>{r.read_status === 'done' && (r.parsed as { doc?: string } | null)?.doc === 'measurement_report' ? <Link className={`btn sm ${q.fill === r.id ? '' : 'primary'}`} href={`${base}/samples/${sid}?fill=${r.id}`}>{t('fillButton')}</Link> : r.read_status === 'pending' ? <span className="muted">{t('fillReading')}</span> : <span className="muted">{t('fillUnread')}</span>}</div>)}
            </div>}
            {rep && fillRec && <div className="notice ok mt-3"><b>{t('fillDone', { file: fillRec.title || fillRec.filename || '', n: nFilled, of: rows.length })}</b> {t('fillCheck')}{sizeOff && <div className="mt-1">{t('fillSize', { report: rep.size || '', sample: smp.size || '' })}</div>}{!!filled?.unmatched.length && <div className="mt-1">{t('fillUnmatched', { list: filled.unmatched.map((u) => `${u.code ? `${u.code} ` : ''}${u.name}${u.measured != null ? ` ${u.measured}` : ''}`).join('; ') })}</div>}{rep.remarks && <div className="mt-1 muted">{t('fillRemarks')}: {rep.remarks.slice(0, 600)}</div>} <Link className="btn sm" href={`${base}/samples/${sid}`}>{t('fillCancel')}</Link></div>}
            <form action={reviewSample} className="mt-3 grid gap-3"><input type="hidden" name="tenant" value={slug} /><input type="hidden" name="style" value={id} /><input type="hidden" name="id" value={sid} /><input type="hidden" name="m_count" value={grid.length} />
              {!!grid.length && <div className="tw"><table className="t" style={{ minWidth: 640 }}><thead><tr><th>{t('pomCode')}</th><th>{t('pomName')}</th><th className="text-right">{t('spec')}</th><th className="text-right">{t('tol')}</th><th>{t('measured')}</th><th>{t('result')}</th><th>{t('comment')}</th></tr></thead><tbody>
                {rows.map((r, i) => <tr key={`${q.fill || ''}-${i}`} style={r.from ? { background: 'var(--accent-soft)' } : undefined}><td className="mono muted small" style={{ whiteSpace: 'nowrap' }}>{r.code}<input type="hidden" name={`m_${i}_code`} value={r.code || ''} /><input type="hidden" name={`m_${i}_name`} value={r.name} /><input type="hidden" name={`m_${i}_spec`} value={r.spec ?? ''} /><input type="hidden" name={`m_${i}_tolm`} value={r.tolm ?? ''} /><input type="hidden" name={`m_${i}_tolp`} value={r.tolp ?? ''} /><input type="hidden" name={`m_${i}_unit`} value={r.unit || ''} /></td>
                  <td className="small" style={{ minWidth: 160 }}>{r.name}{r.from && <div className="muted" style={{ fontSize: 11 }}>{t('fillFrom', { row: r.from })}</div>}</td><td className="text-right small" style={{ whiteSpace: 'nowrap' }}>{r.spec ?? '—'}{r.unit ? ` ${r.unit}` : ''}</td><td className="text-right small muted" style={{ whiteSpace: 'nowrap' }}>{r.tolm != null || r.tolp != null ? `−${r.tolm ?? 0} / +${r.tolp ?? 0}` : '—'}</td>
                  <td>{canEdit ? <input className="input sm" name={`m_${i}_measured`} inputMode="decimal" defaultValue={r.measured ?? ''} style={{ width: 84 }} /> : <span className="small">{r.measured ?? '—'}</span>}</td>
                  <td>{r.pass == null ? <span className="muted small">—</span> : <span className={`pill ${r.pass ? 'ok' : 'crit'}`}>{r.pass ? t('pass') : t('fail')}</span>}</td>
                  <td>{canEdit ? <input className="input sm" name={`m_${i}_comment`} defaultValue={r.comment || ''} maxLength={300} /> : <span className="small">{r.comment}</span>}</td></tr>)}
              </tbody></table></div>}
              {!grid.length && <p className="muted small">{t('noPoms')}</p>}
              <label className="f"><span>{t('comments')}</span><textarea className="input" name="comments" rows={4} maxLength={4000} defaultValue={smp.comments || ''} placeholder={t('commentsHint')} readOnly={!canEdit} /></label>
              {canEdit && <div className="grid gap-3 p-3" style={{ background: 'var(--paper)', borderRadius: 10 }}>
                <div className="small font-medium">{t('decisionTitle')}</div>
                <p className="muted small" style={{ margin: 0 }}>{t('decisionNote')}</p>
                <div className="flex gap-3 flex-wrap small">{DECISIONS.map((d) => <label key={d} className="flex items-center gap-1"><input type="radio" name="decision" value={d} defaultChecked={smp.decision === d} />{t(`decision.${d}`)}</label>)}<label className="flex items-center gap-1"><input type="radio" name="decision" value="" defaultChecked={!smp.decision} />{t('decision.none')}</label></div>
                <div className="flex gap-2 flex-wrap items-end"><label className="f" style={{ margin: 0 }}><span>{t('decidedBy')}</span><select className="input sm" name="decision_source" defaultValue={smp.decision_source || 'workspace'}>{DECISION_SOURCES.map((x) => <option key={x} value={x}>{t(`source.${x}`)}</option>)}</select></label><label className="f" style={{ margin: 0, flex: '1 1 200px' }}><span>{t('customerName')}</span><input className="input sm" name="decided_by_name" maxLength={160} placeholder={t('customerNameHint')} /></label></div>
                <div><SubmitButton className="btn primary">{t('saveReview')}</SubmitButton></div>
              </div>}
            </form>
          </div>
          {canSend && <div className="card" id="send">
            <h2>{t('sendTitle', { customer: s.customer?.name || t('theCustomer') })}</h2>
            <p className="muted small mt-1">{s.customer ? t('sendNote', { customer: s.customer.name }) : t('sendNoCustomer')}</p>
            {s.customer && <form action={draftSampleReview} className="mt-3 grid gap-3"><input type="hidden" name="tenant" value={slug} /><input type="hidden" name="style" value={id} /><input type="hidden" name="id" value={sid} />
              <div className="small"><div className="font-medium">{t('sendFiles')}</div>
                <label className="flex items-center gap-2 mt-2"><input type="checkbox" checked readOnly disabled /> <span>{t('sendForm')}</span></label>
                <label className="flex items-center gap-2 mt-1"><input type="checkbox" name="json" value="1" /> <span>{t('sendJson')} <span className="muted">{t('sendJsonNote')}</span></span></label>
                {sendable.map((r) => <label key={r.id} className="flex items-center gap-2 mt-1"><input type="checkbox" name="file" value={r.id} defaultChecked={r.kind === 'measurement_sheet' || r.sample_id === sid} /> <span className="pill">{ts(`kinds.${r.kind}`)}</span> <a href={`/api/records/file?id=${r.id}`} target="_blank" rel="noopener">{r.title || r.filename}</a></label>)}
                {!sendable.length && <p className="muted mt-1">{t('sendNoFiles')}</p>}
              </div>
              <div className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))' }}>
                <label className="f"><span>{t('sendDispatch')}</span><input className="input sm" type="date" name="dispatch_at" /></label>
                <label className="f"><span>{t('courier')}</span><input className="input sm" name="courier" maxLength={60} placeholder="DHL" /></label>
                <label className="f"><span>{t('awb')}</span><input className="input sm mono" name="awb" maxLength={80} /></label>
              </div>
              <div><SubmitButton className="btn primary">{t('sendButton')}</SubmitButton></div>
            </form>}
          </div>}
          {!!photos?.length && <div className="card"><h2>{t('photos')}</h2>{photos.map((p) => <div key={p.id} className="small mt-2"><span className="pill">{ts(`kinds.${p.kind}`)}</span> <a href={`/api/records/file?id=${p.id}`} target="_blank" rel="noopener">{p.title || p.filename}</a> <span className="muted">· {p.created_by_name} · {when(p.created_at)}</span></div>)}</div>}
        </div>
        <div className="grid gap-4" style={{ alignContent: 'start' }}>
          <form action={updateSampleEvents} className="card small grid gap-2"><input type="hidden" name="tenant" value={slug} /><input type="hidden" name="style" value={id} /><input type="hidden" name="id" value={sid} />
            <h3>{t('events')}</h3>
            <label className="f"><span>{t('fMaker')}</span><select className="input sm" name="maker_party_id" defaultValue={smp.maker_party_id || ''} disabled={!canEdit}><option value="">—</option>{(parties || []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
            <div className="grid gap-2" style={{ gridTemplateColumns: '1fr 1fr' }}>
              <label className="f"><span>{t('requested')}</span><input className="input sm" value={smp.requested_at ? new Date(smp.requested_at.length === 10 ? `${smp.requested_at}T12:00:00Z` : smp.requested_at).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : ''} readOnly /></label>
              <label className="f"><span>{t('fDue')}</span><input className="input sm" type="date" name="due_at" defaultValue={smp.due_at || ''} readOnly={!canEdit} /></label>
              <label className="f"><span>{t('sent')}</span><input className="input sm" type="date" name="sent_at" defaultValue={smp.sent_at || ''} readOnly={!canEdit} /></label>
              <label className="f"><span>{t('received')}</span><input className="input sm" type="date" name="received_at" defaultValue={smp.received_at || ''} readOnly={!canEdit} /></label>
              <label className="f"><span>{t('courier')}</span><input className="input sm" name="courier" defaultValue={smp.courier || ''} maxLength={60} placeholder="DHL" readOnly={!canEdit} /></label>
              <label className="f"><span>{t('awb')}</span><input className="input sm mono" name="awb" defaultValue={smp.awb || ''} maxLength={80} readOnly={!canEdit} /></label>
            </div>
            <label className="f"><span>{t('fNote')}</span><input className="input sm" name="note" defaultValue={smp.note || ''} maxLength={500} readOnly={!canEdit} /></label>
            {canEdit && <div><SubmitButton className="btn sm">{t('saveEvents')}</SubmitButton></div>}
          </form>
          <div className="card small"><h3>{ts('ledger')}</h3>{(ledger || []).map((r) => <div key={r.id} className="mt-2" style={{ borderTop: '1px solid var(--line2)', paddingTop: 6 }}><div className="muted">{when(r.at)} · {r.actor}</div><div>{r.what}</div></div>)}{!ledger?.length && <p className="muted mt-2">{ts('noLedger')}</p>}</div>
        </div>
      </div>
    </div>
  );
}
