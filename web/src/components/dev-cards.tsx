// Stage B cards on the style file: sample rounds, materials with sourcing status, and the development schedule.
import { SubmitButton } from '@/components/submit-button';
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { sampleState, STATE_PILL, MATERIAL_PILL, SAMPLE_TYPES, MATERIAL_STATUSES, type SampleRow, type MaterialRow, type DevMilestoneRow, sampleName } from '@/lib/samples';
import { computeDevPath, devHealth } from '@/lib/dev-path';
import { isoOf } from '@/lib/core/path';
import { REF_PILL } from '@/components/library-check';
import type { Ref } from '@/lib/costing/library';
import { addSample, importMaterials, updateMaterial, buildSchedule, setDevMilestone } from '@/app/app/[tenant]/styles/[id]/sample-actions';

type Party = { id: string; name: string; kind: string };
const MAKERS = ['factory', 'sample_room', 'mill', 'trim_supplier', 'other'];

export async function SamplesCard({ slug, styleId, samples, parties, canEdit, tz, techPackVersion, openAdd = false }: { slug: string; styleId: string; samples: SampleRow[]; parties: Party[]; canEdit: boolean; tz: string; techPackVersion: number | null; openAdd?: boolean }) {
  const t = await getTranslations('samples');
  const base = `/app/${slug}/styles/${styleId}`;
  const d = (x: string | null) => (x ? new Date(x + 'T00:00:00Z').toLocaleDateString('en-GB', { timeZone: tz, day: '2-digit', month: 'short' }) : '—');
  return (
    <div className="card" id="samples">
      <div className="flex items-center gap-2 flex-wrap"><h2>{t('title')}</h2><span className="muted small">{t('count', { n: samples.length })}</span></div>
      {!samples.length && <p className="muted small mt-2">{t('none')}</p>}
      {!!samples.length && <div className="tw mt-2"><table className="t stack"><thead><tr><th>{t('colRound')}</th><th>{t('colMaker')}</th><th>{t('colDue')}</th><th>{t('colSent')}</th><th>{t('colReceived')}</th><th>{t('colState')}</th></tr></thead><tbody>
        {samples.map((s) => { const st = sampleState(s); return (
          <tr key={s.id}><td><Link href={`${base}/samples/${s.id}`} className="font-medium">{sampleName(t(`type.${s.type}`), s.round)}</Link>{s.size && <span className="muted small"> · {s.size}</span>}{s.colourway && <span className="muted small"> · {s.colourway}</span>}</td>
            <td data-l={t('colMaker')}>{s.maker?.short || s.maker?.name || '—'}</td><td data-l={t('colDue')} className="small">{d(s.due_at)}</td><td data-l={t('colSent')} className="small">{d(s.sent_at)}{s.awb && <div className="muted">{s.courier} {s.awb}</div>}</td><td data-l={t('colReceived')} className="small">{d(s.received_at)}</td>
            <td data-l={t('colState')}><span className={`pill ${STATE_PILL[st]}`}>{t(`state.${st}`)}</span></td></tr>); })}
      </tbody></table></div>}
      {canEdit && <details className="mt-3" open={openAdd || !samples.length}><summary className="small font-medium" style={{ cursor: 'pointer' }}>{t('add')}</summary>
        <form action={addSample} className="grid gap-3 mt-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))' }}><input type="hidden" name="tenant" value={slug} /><input type="hidden" name="style" value={styleId} />
          <label className="f"><span>{t('fType')}</span><select className="input" name="type" defaultValue={samples.length ? 'fit' : 'proto'}>{SAMPLE_TYPES.map((x) => <option key={x} value={x}>{t(`type.${x}`)}</option>)}</select></label>
          <label className="f"><span>{t('fMaker')}</span><select className="input" name="maker_party_id" defaultValue=""><option value="">—</option>{parties.filter((p) => MAKERS.includes(p.kind)).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
          <label className="f"><span>{t('fSize')}</span><input className="input" name="size" maxLength={20} placeholder="M" /></label>
          <label className="f"><span>{t('fColourway')}</span><input className="input" name="colourway" maxLength={80} /></label>
          <label className="f"><span>{t('fDue')}</span><input className="input" type="date" name="due_at" /></label>
          <label className="f" style={{ gridColumn: '1 / -1' }}><span>{t('fNote')}</span><input className="input" name="note" maxLength={500} placeholder={techPackVersion ? t('againstNote', { v: techPackVersion }) : ''} /></label>
          <div><SubmitButton className="btn primary sm">{t('request')}</SubmitButton></div>
        </form></details>}
    </div>
  );
}

export async function MaterialsCard({ slug, styleId, materials, parties, canEdit, hasBom, currency, quality }: { slug: string; styleId: string; materials: MaterialRow[]; parties: Party[]; canEdit: boolean; hasBom: boolean; currency: string; quality?: Record<string, Ref> }) {
  const t = await getTranslations('materials'), tq = quality ? await getTranslations('costing') : null;
  const suppliers = parties.filter((p) => ['mill', 'fibre', 'trim_supplier', 'factory', 'other'].includes(p.kind));
  const open = materials.filter((m) => !['approved', 'not_needed'].includes(m.status)).length;
  return (
    <div className="card" id="materials">
      <div className="flex items-center gap-2 flex-wrap"><h2>{t('title')}</h2><span className="muted small">{materials.length ? t('count', { n: materials.length, open }) : ''}</span>
        {canEdit && hasBom && <form action={importMaterials} className="ml-auto"><input type="hidden" name="tenant" value={slug} /><input type="hidden" name="style" value={styleId} /><SubmitButton className="btn sm">{materials.length ? t('refreshFromBom') : t('fromBom')}</SubmitButton></form>}</div>
      {!materials.length && <p className="muted small mt-2">{hasBom ? t('noneBom') : t('none')}</p>}
      {materials.map((m) => (
        <details key={m.id} className="small mt-2" style={{ borderTop: '1px solid var(--line2)', paddingTop: 8 }}>
          <summary className="flex items-center gap-2 flex-wrap" style={{ cursor: 'pointer', listStyle: 'none' }}><span className="pill">{t(`kind.${m.kind}`)}</span><b>{m.item}</b>{m.placement && <span className="muted">{m.placement}</span>}<span className="muted" style={{ flexBasis: '100%' }}>{[m.description, m.composition, m.weight, m.colour].filter(Boolean).join(' · ')}</span><span className={`pill ${MATERIAL_PILL[m.status]}`}>{t(`status.${m.status}`)}</span>{tq && quality?.[m.id] ? <span className={`pill ${REF_PILL[quality[m.id].state]}`}>{tq(`q.state.${quality[m.id].state}`)}</span> : null}<span className="muted">{m.supplier?.name || m.supplier_name || ''}</span></summary>
          {tq && quality?.[m.id]?.row ? <div className="mt-2"><Link className="btn sm" href={`/app/${slug}/styles/library/${quality[m.id].row!.id}`}>{tq('q.openEntry')}</Link></div> : null}
          {canEdit && <form action={updateMaterial} className="grid gap-2 mt-2" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))' }}><input type="hidden" name="tenant" value={slug} /><input type="hidden" name="style" value={styleId} /><input type="hidden" name="id" value={m.id} />
            <label className="f"><span>{t('fStatus')}</span><select className="input sm" name="status" defaultValue={m.status}>{MATERIAL_STATUSES.map((x) => <option key={x} value={x}>{t(`status.${x}`)}</option>)}</select></label>
            <label className="f"><span>{t('fSupplier')}</span><select className="input sm" name="supplier_id" defaultValue={m.supplier_id || ''}><option value="">{m.supplier_name || '—'}</option>{suppliers.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
            <label className="f"><span>{t('fMoq')}</span><input className="input sm" name="moq" defaultValue={m.moq || ''} maxLength={60} /></label>
            <label className="f"><span>{t('fLead')}</span><input className="input sm" name="lead_days" inputMode="numeric" defaultValue={m.lead_days ?? ''} /></label>
            <label className="f"><span>{t('fPrice')}</span><div className="flex gap-1"><input className="input sm" name="currency" defaultValue={m.currency || currency} maxLength={3} style={{ width: 56 }} /><input className="input sm" name="price" inputMode="decimal" defaultValue={m.price ?? ''} /></div></label>
            <label className="f" style={{ gridColumn: '1 / -1' }}><span>{t('fNote')}</span><input className="input sm" name="note" defaultValue={m.note || ''} maxLength={500} /></label>
            <div><SubmitButton className="btn sm">{t('save')}</SubmitButton></div>
          </form>}
        </details>
      ))}
    </div>
  );
}

export async function ScheduleCard({ slug, styleId, rows, targetDelivery, canEdit, tz }: { slug: string; styleId: string; rows: DevMilestoneRow[]; targetDelivery: string | null; canEdit: boolean; tz: string }) {
  const t = await getTranslations('schedule');
  const points = computeDevPath(rows);
  const h = devHealth(points);
  const d = (n: number | undefined) => (n == null ? '—' : new Date(isoOf(n) + 'T00:00:00Z').toLocaleDateString('en-GB', { timeZone: tz, day: '2-digit', month: 'short' }));
  const PILL: Record<string, string> = { done: 'ok', late: 'crit', risk: 'warn', due: 'agent', pending: '' };
  return (
    <div className="card" id="schedule">
      <div className="flex items-center gap-2 flex-wrap"><h2>{t('title')}</h2>{!!rows.length && <span className={`pill ${h.state === 'red' ? 'crit' : h.state === 'amber' ? 'warn' : 'ok'}`}>{h.slip > 0 ? t('slip', { n: h.slip }) : t('onPlan')}</span>}
        {canEdit && <form action={buildSchedule} className="ml-auto flex gap-2 items-center flex-wrap"><input type="hidden" name="tenant" value={slug} /><input type="hidden" name="style" value={styleId} /><input className="input sm" type="date" name="target_delivery" defaultValue={targetDelivery || ''} style={{ width: 'auto' }} title={t('deliveryHint')} /><SubmitButton className="btn sm">{rows.length ? t('rebuild') : t('build')}</SubmitButton></form>}</div>
      <p className="muted small mt-1">{t('note')}</p>
      {!rows.length && <p className="muted small mt-2">{t('none')}</p>}
      {!!points.length && <div className="tw mt-2"><table className="t stack"><thead><tr><th>{t('colStep')}</th><th>{t('colOwner')}</th><th>{t('colPlan')}</th><th>{t('colForecast')}</th><th>{t('colStatus')}</th>{canEdit && <th>{t('colUpdate')}</th>}</tr></thead><tbody>
        {points.map((p) => (
          <tr key={p.key}><td className="font-medium">{p.label}</td><td data-l={t('colOwner')} className="muted small">{t(`owner.${p.owner}`, { default: p.owner })}</td><td data-l={t('colPlan')} className="small">{d(p.plan)}</td><td data-l={t('colForecast')} className="small">{p.status === 'done' ? d(p.actual) : d(p.f)}{p.slip > 0 && p.status !== 'done' ? <span className="muted"> (+{p.slip}d)</span> : null}</td><td data-l={t('colStatus')}><span className={`pill ${PILL[p.status]}`}>{t(`status.${p.status}`)}</span></td>
            {canEdit && <td><form action={setDevMilestone} className="flex gap-1 items-center flex-wrap"><input type="hidden" name="tenant" value={slug} /><input type="hidden" name="style" value={styleId} /><input type="hidden" name="key" value={p.key} /><select name="field" className="input sm" style={{ width: 'auto' }} defaultValue="expected"><option value="expected">{t('expected')}</option><option value="actual">{t('actual')}</option></select><input className="input sm" type="date" name="date" style={{ width: 'auto' }} required /><SubmitButton className="btn sm">{t('save')}</SubmitButton></form></td>}</tr>))}
      </tbody></table></div>}
    </div>
  );
}
