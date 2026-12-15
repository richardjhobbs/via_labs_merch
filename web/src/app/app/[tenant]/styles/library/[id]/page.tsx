// One material of the library with its price history (docs/costing.md, Stage C). A brand's material linked to a
// company material shows that history beside its own. Owners, managers and merchandisers; a brand's row only for
// people whose customers include that brand (row level security).
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { requireTenant } from '@/lib/tenant';
import { supabaseServer } from '@/lib/supabase/server';
import { COSTING_ROLES } from '@/lib/costing/load';
import { trend } from '@/lib/costing/library';
import { SubmitButton } from '@/components/submit-button';
import { addPrice, archiveEntry, decideQuality, linkEntry, saveEntry } from '../actions';

const fmt = (v: number | null | undefined) => (v == null ? '' : Number(v).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 4 }));
type P = { id: string; library_id: string; price: number; currency: string; unit: string | null; party_name: string | null; source: string; note: string | null; created_by_name: string | null; created_at: string; style: { id: string; code: string } | null };

export default async function LibraryEntry({ params, searchParams }: { params: Promise<{ tenant: string; id: string }>; searchParams: Promise<{ added?: string; saved?: string; priced?: string; error?: string }> }) {
  const { tenant: slug, id } = await params; const q = await searchParams;
  const { tenant, membership } = await requireTenant(slug);
  const [t, sb] = await Promise.all([getTranslations('costing'), supabaseServer()]);
  const base = `/app/${slug}/styles/library`;
  const back = <Link href={base} className="btn sm">← {t('lib.title')}</Link>;
  if (!COSTING_ROLES.includes(membership.role)) return <div className="max-w-5xl">{back}<div className="notice mt-3">{t('noAccess')}</div></div>;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { data: r } = await sb.from('cost_library').select('id, customer_id, linked_id, grp, item, description, unit, currency, price, price_at, price_party, points, note, archived_at, quality, quality_source, quality_by_name, quality_at, quality_note, aliases, customer:parties!cost_library_customer_id_fkey(name)').eq('tenant_id', tenant.id).eq('id', id).maybeSingle();
  if (!r) notFound();
  const canEdit = membership.id !== 'admin', customer = (r.customer as unknown as { name: string } | null)?.name || null;
  const [{ data: hist }, { data: company }, { data: ps }] = await Promise.all([
    sb.from('cost_library_prices').select('id, library_id, price, currency, unit, party_name, source, note, created_by_name, created_at, style:styles!cost_library_prices_style_id_fkey(id, code)').eq('tenant_id', tenant.id).in('library_id', [r.id, ...(r.linked_id ? [r.linked_id] : [])]).order('created_at', { ascending: false }).limit(200),
    r.customer_id ? sb.from('cost_library').select('id, item').eq('tenant_id', tenant.id).is('customer_id', null).eq('grp', r.grp).is('archived_at', null).order('item').limit(800) : Promise.resolve({ data: [] }),
    sb.from('parties').select('id, name').eq('tenant_id', tenant.id).is('archived_at', null).order('name'),
  ]);
  const prices = (hist || []) as unknown as P[], own = prices.filter((p) => p.library_id === r.id);
  const tr = trend(own.map((p) => ({ price: Number(p.price), currency: p.currency })));
  const day = (v: string | null) => (v ? new Date(v).toLocaleDateString('en-GB', { timeZone: tenant.tz, day: '2-digit', month: 'short', year: 'numeric' }) : '');
  const hidden = <><input type="hidden" name="tenant" value={slug} /><input type="hidden" name="id" value={r.id} /></>;

  return (
    <div className="max-w-6xl">
      {back}
      <div className="flex items-baseline gap-3 mt-2 flex-wrap"><h1>{r.item}</h1><span className="pill">{t(`group.${r.grp}`)}</span>
        {customer ? <span className="pill agent">{t('lib.brand', { name: customer })}</span> : <span className="muted">{t('lib.company')}</span>}
        <span className={`pill ${r.quality === 'approved' ? 'ok' : r.quality === 'rejected' ? 'crit' : 'warn'}`}>{t(`q.quality.${r.quality}`)}</span>
        {r.archived_at && <span className="pill warn">{t('lib.archived')}</span>}</div>
      {q.added && <div className="notice ok mt-3">{t('lib.added')}</div>}
      {q.saved && <div className="notice ok mt-3">{t('saved')}</div>}
      {q.priced && <div className="notice ok mt-3">{t('lib.priced')}</div>}
      {q.error && <div className="notice crit mt-3">{q.error}</div>}

      <div className="card mt-3 small">
        <div className="flex gap-3 flex-wrap items-stretch">
          <div className="p-3" style={{ background: 'var(--accent-soft)', borderRadius: 10, minWidth: 180 }}><div className="muted">{t('lib.colPrice')}</div><div style={{ fontSize: 22, fontWeight: 600 }}>{r.price != null ? `${r.currency} ${fmt(r.price)}` : t('lib.noPrice')}</div><div className="muted">{[r.unit, r.price_party, day(r.price_at)].filter(Boolean).join(' · ')}</div></div>
          {tr && tr.prev != null && <div className="p-3" style={{ background: 'var(--paper)', borderRadius: 10 }}><div className="muted">{t('lib.colChange')}</div><div style={{ fontSize: 18, fontWeight: 600, color: tr.change_pct! > 0 ? 'var(--crit)' : tr.change_pct! < 0 ? 'var(--ok)' : undefined }}>{tr.change_pct! > 0 ? '+' : ''}{tr.change_pct}%</div><div className="muted">{t('lib.range', { low: fmt(tr.low), high: fmt(tr.high) })}</div></div>}
          <div className="p-3" style={{ background: 'var(--paper)', borderRadius: 10 }}><div className="muted">{t('lib.colPoints')}</div><div style={{ fontSize: 18, fontWeight: 600 }}>{own.length}</div></div>
        </div>
      </div>

      <div className="card mt-3 small">
        <h2>{t('lib.history')}</h2>
        <p className="muted mt-1">{t('lib.historyNote')}</p>
        {!prices.length ? <p className="muted mt-2">{t('lib.noPrice')}</p> : <div className="tw mt-2"><table className="t" style={{ minWidth: 760 }}><thead><tr><th>{t('lib.colDate')}</th><th className="text-right">{t('lib.fPrice')}</th><th>{t('lib.colFrom')}</th><th>{t('lib.colSource')}</th><th>{t('lib.colStyle')}</th><th>{t('lib.colBy')}</th></tr></thead><tbody>
          {prices.map((p) => <tr key={p.id}><td className="muted">{day(p.created_at)}</td><td className="text-right" style={{ whiteSpace: 'nowrap' }}><b>{p.currency} {fmt(p.price)}</b>{p.unit ? ` / ${p.unit}` : ''}</td><td>{p.party_name || ''}</td>
            <td>{t(`lib.src.${p.source}`)}{p.library_id !== r.id ? <span className="pill ml-1">{t('lib.linkedHistory')}</span> : null}{p.note ? <div className="muted">{p.note}</div> : null}</td>
            <td>{p.style ? <Link href={`/app/${slug}/styles/${p.style.id}`}>{p.style.code}</Link> : ''}</td><td className="muted">{p.created_by_name || ''}</td></tr>)}
        </tbody></table></div>}
      </div>

      {canEdit && <div className="deck mt-3">
        <form action={decideQuality} className="card small" id="quality">
          {hidden}
          <h2>{t('q.cardTitle')}</h2>
          <p className="muted mt-1">{t('q.cardNote')}</p>
          {r.quality !== 'unapproved' && <p className="mt-2"><b>{t(`q.quality.${r.quality}`)}</b> · {t(r.quality_source === 'customer' ? 'q.byCustomer' : 'q.byUs')} · {[r.quality_by_name, day(r.quality_at)].filter(Boolean).join(', ')}{r.quality_note ? <span className="muted"> · {r.quality_note}</span> : null}</p>}
          {((r.aliases as string[] | null) || []).length > 0 && <p className="muted mt-2">{t('q.aliases')}: {(r.aliases as string[]).join(', ')}</p>}
          <div className="grid gap-2 mt-3">
            <label className="f"><span>{t('q.who')}</span><select className="input sm" name="source" defaultValue={r.quality_source || 'us'}><option value="us">{t('q.srcUs')}</option><option value="customer">{t('q.srcCustomer')}</option></select></label>
            <label className="f"><span>{t('f.note')}</span><input className="input sm" name="quality_note" maxLength={400} defaultValue={r.quality_note || ''} placeholder={t('q.notePh')} /></label>
          </div>
          <div className="flex gap-2 flex-wrap mt-2"><SubmitButton className="btn primary sm" name="decision" value="approved">{t('q.approve')}</SubmitButton><SubmitButton className="btn sm" name="decision" value="rejected">{t('q.reject')}</SubmitButton>{r.quality !== 'unapproved' && <SubmitButton className="btn sm" name="decision" value="unapproved">{t('q.clear')}</SubmitButton>}</div>
        </form>

        <form action={addPrice} className="card small">
          {hidden}
          <h2>{t('lib.addPrice')}</h2>
          <div className="grid gap-2 mt-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))' }}>
            <label className="f"><span>{t('lib.fPrice')}</span><input className="input sm" name="price" inputMode="decimal" required /></label>
            <label className="f"><span>{t('lib.fCurrency')}</span><input className="input sm" name="currency" maxLength={3} required defaultValue={r.currency || tenant.currency || 'USD'} /></label>
            <label className="f"><span>{t('col.unit')}</span><input className="input sm" name="unit" maxLength={12} defaultValue={r.unit || ''} /></label>
            <label className="f"><span>{t('lib.fFrom')}</span><select className="input sm" name="from" defaultValue=""><option value="">…</option>{((ps || []) as { id: string; name: string }[]).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
            <label className="f"><span>{t('lib.fFromName')}</span><input className="input sm" name="from_name" maxLength={120} /></label>
            <label className="f" style={{ gridColumn: '1 / -1' }}><span>{t('f.note')}</span><input className="input sm" name="price_note" maxLength={300} /></label>
          </div>
          <div className="mt-2"><SubmitButton className="btn primary sm">{t('lib.addPriceGo')}</SubmitButton></div>
        </form>

        <form action={saveEntry} className="card small">
          {hidden}
          <h2>{t('lib.details')}</h2>
          <div className="grid gap-2 mt-3">
            <label className="f"><span>{t('lib.fDesc')}</span><input className="input sm" name="description" maxLength={400} defaultValue={r.description || ''} /></label>
            <label className="f"><span>{t('col.unit')}</span><input className="input sm" name="unit" maxLength={12} defaultValue={r.unit || ''} /></label>
            <label className="f"><span>{t('f.note')}</span><input className="input sm" name="note" maxLength={400} defaultValue={r.note || ''} /></label>
          </div>
          <div className="mt-2"><SubmitButton className="btn sm">{t('save')}</SubmitButton></div>
        </form>

        {r.customer_id && <form action={linkEntry} className="card small">
          {hidden}
          <h2>{t('lib.linkTitle')}</h2>
          <p className="muted mt-1">{t('lib.linkNote')}</p>
          <label className="f mt-3"><span>{t('lib.company')}</span><select className="input sm" name="linked" defaultValue={r.linked_id || ''}><option value="">{t('lib.linkNone')}</option>{((company || []) as { id: string; item: string }[]).map((c) => <option key={c.id} value={c.id}>{c.item}</option>)}</select></label>
          <div className="mt-2"><SubmitButton className="btn sm">{t('lib.linkGo')}</SubmitButton></div>
        </form>}

        <form action={archiveEntry} className="card small">
          {hidden}{r.archived_at && <input type="hidden" name="restore" value="1" />}
          <h2>{r.archived_at ? t('lib.restore') : t('lib.archive')}</h2>
          <p className="muted mt-1">{t('lib.archiveNote')}</p>
          <div className="mt-2"><SubmitButton className="btn sm">{r.archived_at ? t('lib.restore') : t('lib.archive')}</SubmitButton></div>
        </form>
      </div>}
    </div>
  );
}
