// A tech pack's bill of materials set against the materials library (docs/costing.md, Stage C; migration 0055):
// which qualities are approved, which are on file without a decision, which a person must settle and which are
// new. Shown to owners, managers and merchandisers only (the library's readers). Every button is a person's
// action in styles/library/actions.ts; nothing is matched or approved by a model.
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { SubmitButton } from '@/components/submit-button';
import type { Ref } from '@/lib/costing/library';
import { addFromRecord, decideQuality, sameQuality } from '@/app/app/[tenant]/styles/library/actions';

export const REF_PILL: Record<Ref['state'], string> = { approved: 'ok', on_file: 'warn', rejected: 'crit', possible: 'agent', new: '' };
const fmt = (v: number | null | undefined) => (v == null ? '' : Number(v).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 4 }));

export async function LibraryCheck({ slug, styleId, recordId, lines, refs, customer, canEdit, back }: { slug: string; styleId: string; recordId: string; lines: { kind: string; item: string; placement?: string | null }[]; refs: Ref[]; customer: string | null; canEdit: boolean; back: string }) {
  const [t, tm] = await Promise.all([getTranslations('costing'), getTranslations('materials')]);
  const n = (s: Ref['state']) => refs.filter((r) => r.state === s).length, fresh = refs.some((r) => r.state === 'new' || r.state === 'possible');
  const lib = `/app/${slug}/styles/library`, form = 'lib-add';
  const hid = <><input type="hidden" name="tenant" value={slug} /><input type="hidden" name="back" value={back} /></>;
  return (
    <div className="card small no-print" id="library">
      <div className="flex items-center gap-2 flex-wrap"><h2>{t('q.title')}</h2><span className="muted">{t('q.summary', { approved: n('approved'), onFile: n('on_file') + n('rejected'), fresh: n('new') + n('possible') })}</span><Link className="btn sm ml-auto" href={lib}>{t('lib.link')}</Link></div>
      <p className="muted mt-1" style={{ maxWidth: '90ch' }}>{t('q.note')}</p>
      <div className="tw mt-2"><table className="t" style={{ minWidth: 720 }}><thead><tr>{canEdit && fresh && <th></th>}<th>{t('lib.colItem')}</th><th>{t('q.colState')}</th><th>{t('q.colEntry')}</th><th className="text-right">{t('lib.colPrice')}</th><th></th></tr></thead><tbody>
        {lines.map((l, i) => { const r = refs[i], row = r.row; return (
          <tr key={i}>
            {canEdit && fresh && <td>{r.state === 'new' || r.state === 'possible' ? <input type="checkbox" name="line" value={i} form={form} defaultChecked={r.state === 'new'} aria-label={l.item} /> : null}</td>}
            <td><span className="pill mr-1">{tm(`kind.${l.kind}`)}</span><b>{l.item}</b>{l.placement ? <span className="muted"> {l.placement}</span> : null}</td>
            <td><span className={`pill ${REF_PILL[r.state]}`}>{t(`q.state.${r.state}`)}</span>{r.source ? <div className="muted">{t(r.source === 'customer' ? 'q.byCustomer' : 'q.byUs')}{r.via_company ? `, ${t('q.viaCompany')}` : ''}</div> : null}</td>
            <td>{row ? <>{r.state === 'possible' ? t('q.looksLike', { item: row.item }) : row.item}<div className="muted">{row.customer_id ? t('lib.brand', { name: customer || '' }) : t('lib.company')}</div></> : ''}</td>
            <td className="text-right" style={{ whiteSpace: 'nowrap' }}>{row && r.state !== 'possible' && row.price != null ? `${row.currency} ${fmt(row.price)}${row.unit ? ` / ${row.unit}` : ''}` : ''}</td>
            <td className="text-right"><span className="flex gap-2 justify-end items-center flex-wrap">
              {canEdit && row && r.state === 'on_file' && <form action={decideQuality} className="flex gap-1 items-center">{hid}<input type="hidden" name="id" value={row.id} /><input type="hidden" name="decision" value="approved" />
                <select className="input sm" name="source" defaultValue="us" aria-label={t('q.who')} style={{ width: 'auto' }}><option value="us">{t('q.srcUs')}</option><option value="customer">{t('q.srcCustomer')}</option></select><SubmitButton className="btn primary sm">{t('q.approve')}</SubmitButton></form>}
              {canEdit && row && r.state === 'possible' && <form action={sameQuality}>{hid}<input type="hidden" name="id" value={row.id} /><input type="hidden" name="item" value={l.item} /><SubmitButton className="btn sm">{t('q.same')}</SubmitButton></form>}
              {row && <Link className="btn sm" href={`${lib}/${row.id}`}>{t('lib.open')}</Link>}
            </span></td>
          </tr>); })}
      </tbody></table></div>
      {canEdit && fresh && <form id={form} action={addFromRecord} className="flex gap-2 items-end flex-wrap mt-3">{hid}<input type="hidden" name="style" value={styleId} /><input type="hidden" name="record" value={recordId} />
        <label className="f"><span>{t('q.addTo')}</span><select className="input sm" name="lib" defaultValue={customer ? 'customer' : 'company'}>{customer && <option value="customer">{t('lib.brand', { name: customer })}</option>}<option value="company">{t('lib.company')}</option></select></label>
        <SubmitButton className="btn sm">{t('q.addGo')}</SubmitButton><span className="muted">{t('q.addNote')}</span></form>}
    </div>
  );
}
