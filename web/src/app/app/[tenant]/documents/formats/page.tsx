// Formats and details for export documents: how each customer wants its invoice and packing list set out, the
// company's own details as they print, and who besides owners and managers approves.
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { requireTenant } from '@/lib/tenant';
import { supabaseServer } from '@/lib/supabase/server';
import { SubmitButton } from '@/components/submit-button';
import { ACCOUNTING, HEADINGS, INVOICE_FIELDS, OUTPUTS, PACKING_FIELDS, defaultFormat, type Col } from '@/lib/tradedocs/format';
import { ACCOUNTING_NAME } from '@/lib/tradedocs/accounting';
import { DOC_WRITERS, docsOn, listFormats, sellerOf } from '@/lib/tradedocs/load';
import { deleteFormat, readFormat, saveFormat, saveSeller, setApprovers } from '../format-actions';

const CUSTOMER = ['brand', 'retailer', 'store', 'buying_office', 'trading'];

export default async function Formats({ params, searchParams }: { params: Promise<{ tenant: string }>; searchParams: Promise<{ edit?: string; error?: string; saved?: string }> }) {
  const { tenant: slug } = await params; const q = await searchParams;
  const { tenant, membership } = await requireTenant(slug);
  const [t, sb] = await Promise.all([getTranslations('documents'), supabaseServer()]);
  const base = `/app/${slug}/documents`;
  const real = membership.id !== 'admin', boss = real && ['owner', 'manager'].includes(membership.role), writer = real && DOC_WRITERS.includes(membership.role);
  const [on, formats, seller, { data: parties }, { data: team }] = await Promise.all([
    docsOn(sb, tenant.id), listFormats(sb, tenant.id), sellerOf(sb, tenant),
    sb.from('parties').select('id, name, kind').eq('tenant_id', tenant.id).is('archived_at', null).order('name'),
    boss ? sb.from('memberships').select('id, display_name, role, title, approves_documents').eq('tenant_id', tenant.id).not('role', 'in', '(owner,manager,partner)').order('display_name') : Promise.resolve({ data: null }),
  ]);
  if (!on) redirect(`/app/${slug}`);
  const editing = q.edit === 'new' ? null : formats.find((f) => f.id === q.edit) || null, show = writer && (q.edit === 'new' || !!editing);
  const spec = editing?.spec || defaultFormat(), pname = new Map((parties || []).map((p) => [p.id, p.name]));
  const hidden = <input type="hidden" name="tenant" value={slug} />;
  const cols = (prefix: string, fields: readonly string[], chosen: Col[]) => (
    <table className="t mt-2"><thead><tr><th>{t('fmt.show')}</th><th>{t('fmt.order')}</th><th>{t('fmt.field')}</th><th>{t('fmt.heading')}</th></tr></thead><tbody>
      {[...chosen.map((c) => c.field), ...fields.filter((f) => !chosen.some((c) => c.field === f))].map((f, i) => { const c = chosen.find((x) => x.field === f); return (
        <tr key={f}><td><input type="checkbox" name={`${prefix}_on_${f}`} defaultChecked={!!c} aria-label={HEADINGS[f]} /></td><td><input className="input" type="number" min={1} max={30} name={`${prefix}_at_${f}`} defaultValue={i + 1} style={{ width: 62, padding: '3px 6px' }} /></td><td className="small muted">{HEADINGS[f]}</td><td><input className="input" name={`${prefix}_h_${f}`} defaultValue={c?.heading || HEADINGS[f]} maxLength={60} style={{ padding: '3px 6px' }} /></td></tr>); })}
    </tbody></table>);
  return (
    <div>
      <Link href={base} className="btn sm">← {t('title')}</Link>
      <h1 className="mt-2">{t('fmt.title')}</h1><p className="muted small mt-1" style={{ maxWidth: '72ch' }}>{t('fmt.sub')}</p>
      {q.error && <div className="notice crit mt-3">{q.error}</div>}
      {q.saved && <div className="notice mt-3">{t('saved')}</div>}
      <div className="deck mt-4">
        <div className="card">
          <div className="flex justify-between items-center gap-2"><h2 style={{ fontSize: 15 }}>{t('fmt.list')}</h2>{writer && <Link href={`${base}/formats?edit=new#edit`} className="btn sm">{t('fmt.add')}</Link>}</div>
          <table className="t mt-2"><tbody>
            {formats.map((f) => <tr key={f.id}><td><b>{f.name}</b>{!f.checked && <span className="pill warn ml-2">{t('fmt.unchecked')}</span>}<div className="muted small">{f.party_id ? pname.get(f.party_id) || '—' : t('fmt.everyone')} · {f.spec.outputs.join(', ').toUpperCase()}{f.spec.accounting !== 'none' ? ` · ${ACCOUNTING_NAME[f.spec.accounting]}` : ''}</div></td>
              <td style={{ textAlign: 'right' }}>{writer && <Link href={`${base}/formats?edit=${f.id}#edit`} className="btn sm">{t('fmt.edit')}</Link>}</td></tr>)}
            {!formats.length && <tr><td className="muted small">{t('fmt.none')}</td></tr>}
          </tbody></table>
        </div>
        {writer && <form action={readFormat} className="card">{hidden}
          <h2 style={{ fontSize: 15 }}>{t('fmt.readTitle')}</h2><p className="small muted mt-1">{t('fmt.readSub')}</p>
          <label className="f mt-3"><span>{t('fmt.customer')}</span><select className="input" name="party" defaultValue=""><option value="">{t('fmt.everyone')}</option>{(parties || []).filter((p) => CUSTOMER.includes(p.kind)).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
          <input className="input" type="file" name="file" required accept=".xlsx,.xls,.csv,.pdf,.png,.jpg,.jpeg,.webp" />
          <div className="mt-3"><SubmitButton className="btn sm">{t('fmt.read')}</SubmitButton></div>
        </form>}
        {boss && <form action={saveSeller} className="card">{hidden}
          <h2 style={{ fontSize: 15 }}>{t('co.title')}</h2><p className="small muted mt-1">{t('co.sub')}</p>
          <label className="f mt-3"><span>{t('co.name')}</span><input className="input" name="name" defaultValue={seller.name} maxLength={200} /></label>
          <label className="f"><span>{t('co.address')}</span><textarea className="input" name="address" rows={3} defaultValue={seller.address} maxLength={600} /></label>
          <label className="f"><span>{t('co.tax')}</span><input className="input" name="tax_id" defaultValue={seller.tax_id} maxLength={80} /></label>
          <label className="f"><span>{t('co.bank')}</span><textarea className="input" name="bank" rows={5} defaultValue={seller.bank} maxLength={1200} /></label>
          <p className="small muted" style={{ marginTop: -4, marginBottom: 10 }}>{t('co.bankHelp')}</p>
          <label className="f"><span>{t('co.signatory')}</span><input className="input" name="signatory" defaultValue={seller.signatory} maxLength={120} /></label>
          <div className="flex gap-3"><label className="f" style={{ flex: 1 }}><span>{t('co.prefix')}</span><input className="input" name="number_prefix" defaultValue={seller.prefix} maxLength={20} /></label><label className="f" style={{ flex: 1 }}><span>{t('co.next')}</span><input className="input" type="number" min={1} name="next_number" defaultValue={seller.next} /></label></div>
          <SubmitButton className="btn primary sm">{t('save')}</SubmitButton>
        </form>}
        {boss && <form action={setApprovers} className="card">{hidden}
          <h2 style={{ fontSize: 15 }}>{t('ap.title')}</h2><p className="small muted mt-1">{t('ap.sub')}</p>
          <div className="grid gap-2 mt-3">{(team || []).map((m) => <label key={m.id} className="flex gap-2 items-center small"><input type="checkbox" name="approver" value={m.id} defaultChecked={!!m.approves_documents} /><span><b>{m.display_name || '—'}</b> <span className="muted">· {m.title || m.role}</span></span></label>)}{!(team || []).length && <p className="small muted">{t('ap.none')}</p>}</div>
          <div className="mt-3"><SubmitButton className="btn primary sm" disabled={!(team || []).length}>{t('save')}</SubmitButton></div>
        </form>}
      </div>
      {show && <form id="edit" action={saveFormat} className="card mt-4">{hidden}<input type="hidden" name="id" value={editing?.id || ''} />
        <h2 style={{ fontSize: 15 }}>{editing ? t('fmt.editTitle', { name: editing.name }) : t('fmt.add')}</h2>
        {editing && !editing.checked && <div className="notice warn mt-2">{t('fmt.uncheckedHelp')}</div>}
        <div className="grid gap-3 mt-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }}>
          <label className="f" style={{ margin: 0 }}><span>{t('fmt.name')}</span><input className="input" name="name" required defaultValue={editing?.name || ''} maxLength={80} /></label>
          <label className="f" style={{ margin: 0 }}><span>{t('fmt.customer')}</span><select className="input" name="party" defaultValue={editing?.party_id || ''}><option value="">{t('fmt.everyone')}</option>{(parties || []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
          <label className="f" style={{ margin: 0 }}><span>{t('fmt.invoiceTitle')}</span><input className="input" name="invoice_title" defaultValue={spec.invoice_title} maxLength={80} /></label>
          <label className="f" style={{ margin: 0 }}><span>{t('fmt.packingTitle')}</span><input className="input" name="packing_title" defaultValue={spec.packing_title} maxLength={80} /></label>
        </div>
        <div className="grid gap-4 mt-4" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))' }}>
          <div><h3 className="small" style={{ fontWeight: 600 }}>{t('fmt.invoiceCols')}</h3>{cols('inv', INVOICE_FIELDS, spec.invoice_cols)}</div>
          <div><h3 className="small" style={{ fontWeight: 600 }}>{t('fmt.packingCols')}</h3>{cols('pk', PACKING_FIELDS, spec.packing_cols)}</div>
        </div>
        <div className="grid gap-3 mt-4" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))' }}>
          <label className="f" style={{ margin: 0 }}><span>{t('fmt.header')}</span><textarea className="input" name="header" rows={3} placeholder={t('fmt.headerHint')} defaultValue={spec.header.map((h) => `${h.label}: ${h.value}`).join('\n')} /></label>
          <label className="f" style={{ margin: 0 }}><span>{t('fmt.declaration')}</span><textarea className="input" name="declaration" rows={3} defaultValue={spec.declaration} maxLength={1200} /></label>
        </div>
        <div className="flex gap-5 flex-wrap items-end mt-4">
          <div className="small"><div style={{ fontWeight: 500, marginBottom: 4 }}>{t('fmt.outputs')}</div><div className="flex gap-3">{OUTPUTS.map((o) => <label key={o} className="flex gap-2 items-center"><input type="checkbox" name="outputs" value={o} defaultChecked={spec.outputs.includes(o)} />{t(`fmt.out.${o}`)}</label>)}</div></div>
          <label className="f" style={{ margin: 0 }}><span>{t('fmt.accounting')}</span><select className="input" name="accounting" defaultValue={spec.accounting}>{ACCOUNTING.map((a) => <option key={a} value={a}>{a === 'none' ? t('fmt.accountingNone') : ACCOUNTING_NAME[a]}</option>)}</select></label>
          <label className="f" style={{ margin: 0 }}><span>{t('fmt.accountCode')}</span><input className="input" name="account_code" defaultValue={spec.account_code} maxLength={40} /></label>
          <label className="f" style={{ margin: 0 }}><span>{t('fmt.taxCode')}</span><input className="input" name="tax_code" defaultValue={spec.tax_code} maxLength={40} /></label>
        </div>
        <p className="small muted mt-2">{t('fmt.accountingHelp')}</p>
        <div className="flex gap-2 mt-3"><SubmitButton className="btn primary sm">{t('save')}</SubmitButton><Link href={`${base}/formats`} className="btn sm">{t('cancel')}</Link>{editing && <SubmitButton className="btn sm red" formAction={deleteFormat}>{t('fmt.delete')}</SubmitButton>}</div>
      </form>}
    </div>
  );
}
