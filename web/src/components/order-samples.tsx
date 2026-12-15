// PP, TOP and shipment samples on a PO: request a round, record when it went and arrived, and record the decision.
// Works on any PO, with or without development behind it. A round that came over from a style links to its page,
// where measurements are kept.
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { SubmitButton } from '@/components/submit-button';
import { supabaseServer } from '@/lib/supabase/server';
import { listSamples, sampleState, sampleName, STATE_PILL, DECISIONS, DECISION_SOURCES, ORDER_SAMPLE_TYPES } from '@/lib/samples';
import { requestOrderSample, updateOrderSample, decideOrderSample } from '@/app/app/[tenant]/orders/sample-actions';

export async function OrderSamples({ slug, tenantId, orderId, factoryId, canWrite }: { slug: string; tenantId: string; orderId: string; factoryId: string | null; canWrite: boolean }) {
  const sb = await supabaseServer();
  const [t, ts, samples, { data: makers }] = await Promise.all([
    getTranslations('orders.samples'), getTranslations('samples'),
    listSamples(tenantId, { orderId }, sb),
    sb.from('parties').select('id, name').eq('tenant_id', tenantId).in('kind', ['factory', 'trading', 'other']).is('archived_at', null).order('name'),
  ]);
  const day = (iso: string | null) => (iso ? new Date(`${iso.slice(0, 10)}T12:00:00Z`).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '');
  const hidden = <><input type="hidden" name="tenant" value={slug} /><input type="hidden" name="order_id" value={orderId} /></>;
  const sum = { listStyle: 'none', display: 'inline-flex' } as const;
  return (
    <div id="samples" className="card">
      <h2>{t('title')}</h2>
      <p className="muted small mt-1">{t('intro')}</p>
      {!samples.length && <p className="small mt-3">{t('none')}</p>}
      {samples.map((s) => {
        const state = sampleState(s), name = sampleName(ts(`type.${s.type}`), s.round);
        return (
          <div key={s.id} className="mt-3 small" style={{ borderTop: '1px solid var(--card-line)', paddingTop: 10 }}>
            <div className="flex flex-wrap items-center gap-2">
              <b>{s.style_id ? <Link href={`/app/${slug}/styles/${s.style_id}/samples/${s.id}`}>{name}</Link> : name}</b>
              <span className={`pill ${STATE_PILL[state]}`}>{s.decision ? ts(`decision.${s.decision}`) : ts(`state.${state}`)}</span>
              {s.maker && <span className="muted">{s.maker.name}</span>}
              {(s.size || s.colourway) && <span className="muted">{[s.size, s.colourway].filter(Boolean).join(' · ')}</span>}
            </div>
            <div className="muted mt-1">{[s.due_at && `${ts('colDue')} ${day(s.due_at)}`, s.sent_at && `${ts('colSent')} ${day(s.sent_at)}`, s.received_at && `${ts('colReceived')} ${day(s.received_at)}`, s.awb && `${s.courier || ''} ${s.awb}`.trim()].filter(Boolean).join(' · ')}</div>
            {s.decision && <div className="mt-1">{ts('decidedBy')}: {s.decided_by_name}{s.comments && <div className="muted" style={{ whiteSpace: 'pre-wrap' }}>{s.comments}</div>}</div>}
            {canWrite && <div className="flex flex-wrap gap-2 mt-2">
              <details><summary className="btn sm" style={sum}>{t('dates')}</summary>
                <form action={updateOrderSample} className="mt-2">{hidden}<input type="hidden" name="id" value={s.id} />
                  <div className="grid gap-x-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))' }}>
                    <label className="f"><span>{ts('fDue')}</span><input className="input" type="date" name="due_at" defaultValue={s.due_at || ''} /></label>
                    <label className="f"><span>{ts('sent')}</span><input className="input" type="date" name="sent_at" defaultValue={s.sent_at || ''} /></label>
                    <label className="f"><span>{ts('courier')}</span><input className="input" name="courier" maxLength={60} defaultValue={s.courier || ''} /></label>
                    <label className="f"><span>{ts('awb')}</span><input className="input" name="awb" maxLength={60} defaultValue={s.awb || ''} /></label>
                    <label className="f"><span>{ts('received')}</span><input className="input" type="date" name="received_at" defaultValue={s.received_at || ''} /></label>
                  </div>
                  <SubmitButton className="btn primary sm">{ts('saveEvents')}</SubmitButton>
                </form>
              </details>
              {!s.decision && <details><summary className="btn sm" style={sum}>{t('decide')}</summary>
                <form action={decideOrderSample} className="mt-2">{hidden}<input type="hidden" name="id" value={s.id} />
                  <p className="muted mb-2">{t('decideNote')}</p>
                  <div className="grid gap-x-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))' }}>
                    <label className="f"><span>{t('decision')}</span><select className="input" name="decision" required defaultValue=""><option value="" disabled>{t('pick')}</option>{DECISIONS.map((d) => <option key={d} value={d}>{ts(`decision.${d}`)}</option>)}</select></label>
                    <label className="f"><span>{ts('decidedBy')}</span><select className="input" name="decision_source" defaultValue="customer_email">{DECISION_SOURCES.map((d) => <option key={d} value={d}>{ts(`source.${d}`)}</option>)}</select></label>
                    <label className="f"><span>{ts('customerName')}</span><input className="input" name="decided_by_name" maxLength={160} /></label>
                  </div>
                  <label className="f"><span>{ts('comments')}</span><textarea className="input" name="comments" rows={3} maxLength={4000} /></label>
                  <SubmitButton className="btn primary sm">{t('record')}</SubmitButton>
                </form>
              </details>}
            </div>}
          </div>
        );
      })}
      {canWrite && (
        <details className="mt-4" open={!samples.length}>
          <summary className="btn sm" style={sum}>{t('request')}</summary>
          <form action={requestOrderSample} className="mt-2">{hidden}
            <div className="grid gap-x-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))' }}>
              <label className="f"><span>{ts('fType')}</span><select className="input" name="type" defaultValue={samples.some((s) => s.type === 'pp') ? 'top' : 'pp'}>{ORDER_SAMPLE_TYPES.map((k) => <option key={k} value={k}>{ts(`type.${k}`)}</option>)}</select></label>
              <label className="f"><span>{ts('fMaker')}</span><select className="input" name="maker_party_id" defaultValue={factoryId || ''}><option value="">{t('noMaker')}</option>{(makers || []).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
              <label className="f"><span>{ts('fSize')}</span><input className="input" name="size" maxLength={20} /></label>
              <label className="f"><span>{ts('fColourway')}</span><input className="input" name="colourway" maxLength={80} /></label>
              <label className="f"><span>{ts('fDue')}</span><input className="input" type="date" name="due_at" /></label>
            </div>
            <label className="f"><span>{ts('fNote')}</span><input className="input" name="note" maxLength={500} /></label>
            <SubmitButton className="btn primary sm">{ts('request')}</SubmitButton>
          </form>
        </details>
      )}
    </div>
  );
}
