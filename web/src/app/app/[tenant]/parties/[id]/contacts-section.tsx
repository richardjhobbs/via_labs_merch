// The people at a customer or supplier: every contact, which one is the main contact, and forms to add, edit or remove.
import { PROD_STREAMS, DEV_STREAMS } from '@/lib/tracks';
import { SubmitButton } from '@/components/submit-button';
import { getLocale, getTranslations } from 'next-intl/server';
import { LANGUAGES, languageName } from '@/lib/countries';
import { addContact, updateContact, makePrimary, removeContact } from '../contact-actions';

export type ContactRow = { id: string; name: string; role: string | null; email: string | null; phone: string | null; lang: string | null; track_default: string | null; is_primary: boolean; streams?: string[] | null };

export async function ContactsSection({ slug, partyId, contacts, canWrite, dev }: { slug: string; partyId: string; contacts: ContactRow[]; canWrite: boolean; dev: boolean }) {
  const [t, tt, locale] = await Promise.all([getTranslations('parties.contacts'), getTranslations('nav.track'), getLocale()]);
  const hidden = <><input type="hidden" name="tenant" value={slug} /><input type="hidden" name="party_id" value={partyId} /></>;
  const list = [...contacts].sort((a, b) => Number(b.is_primary) - Number(a.is_primary) || a.name.localeCompare(b.name));
  const Fields = ({ c }: { c?: ContactRow }) => (
    <div className="grid gap-x-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))' }}>
      <label className="f"><span>{t('name')}</span><input className="input" name="name" maxLength={80} defaultValue={c?.name || ''} /></label>
      <label className="f"><span>{t('role')}</span><input className="input" name="role" maxLength={60} placeholder={t('rolePh')} defaultValue={c?.role || ''} /></label>
      <label className="f"><span>{t('email')}</span><input className="input" name="email" type="email" maxLength={120} defaultValue={c?.email || ''} /></label>
      <label className="f"><span>{t('phone')}</span><input className="input" name="phone" maxLength={30} placeholder="+880…" defaultValue={c?.phone || ''} /></label>
      <label className="f"><span>{t('lang')}</span><select className="input" name="lang" defaultValue={c?.lang || ''}><option value="">{t('langParty')}</option>{LANGUAGES.map((l) => <option key={l} value={l} suppressHydrationWarning>{languageName(l, locale)}</option>)}</select></label>
      {dev && <label className="f"><span>{t('track')}</span><select className="input" name="track_default" defaultValue={c?.track_default || ''}><option value="">{t('trackEither')}</option><option value="development">{tt('development')}</option><option value="production">{tt('production')}</option></select></label>}
      <details className="f" style={{ gridColumn: '1 / -1' }} open={!!c?.streams?.length}>
        <summary className="btn sm" style={{ listStyle: 'none', display: 'inline-flex' }}>{t('subjects')}</summary>
        <p className="muted small mt-1">{t('subjectsNote')}</p>
        {[{ k: 'production', l: PROD_STREAMS as readonly string[] }, ...(dev ? [{ k: 'development', l: DEV_STREAMS.filter((x) => !(PROD_STREAMS as readonly string[]).includes(x)) as readonly string[] }] : [])].map((g) => (
          <div key={g.k} className="mt-2"><div className="small muted">{tt(g.k as 'production' | 'development')}</div>
            <div className="flex flex-wrap gap-x-4 gap-y-1 mt-1">{g.l.map((s) => <label key={s} className="small flex items-center gap-1"><input type="checkbox" name="streams" value={s} defaultChecked={!!c?.streams?.includes(s)} />{s}</label>)}</div>
          </div>
        ))}
      </details>
    </div>
  );
  return (
    <div id="contacts" className="card mt-4">
      <h2>{t('title')}</h2>
      <p className="muted small mt-1">{t('intro')}</p>
      {!list.length && <p className="small mt-3">{t('none')}</p>}
      {list.map((c) => (
        <div key={c.id} className="mt-3" style={{ borderTop: '1px solid var(--card-line)', paddingTop: 10 }}>
          <div className="flex flex-wrap items-center gap-2">
            <b>{c.name}</b>{c.role && <span className="muted small">{c.role}</span>}
            {c.is_primary && <span className="pill">{t('primary')}</span>}
            {c.track_default && dev && <span className="pill">{tt(c.track_default)}</span>}
          </div>
          {!!c.streams?.length && <div className="small mt-1"><span className="muted">{t('handles')}:</span> {c.streams.join(', ')}</div>}
          <div className="small mt-1" style={{ overflowWrap: 'anywhere' }}>
            {c.email && <a href={`mailto:${c.email}`}>{c.email}</a>}{c.email && c.phone && ' · '}{c.phone}
            {c.lang && <span className="muted"> · {languageName(c.lang, locale)}</span>}
          </div>
          {canWrite && (
            <details className="mt-2">
              <summary className="btn sm" style={{ listStyle: 'none', display: 'inline-flex' }}>{t('edit')}</summary>
              <form action={updateContact} className="mt-2">{hidden}<input type="hidden" name="id" value={c.id} />
                <Fields c={c} />
                <div className="flex flex-wrap gap-2">
                  <SubmitButton className="btn primary sm">{t('save')}</SubmitButton>
                  {!c.is_primary && <SubmitButton className="btn sm" formAction={makePrimary} formNoValidate>{t('makePrimary')}</SubmitButton>}
                  <SubmitButton className="btn red sm" formAction={removeContact} formNoValidate>{t('remove')}</SubmitButton>
                </div>
                <p className="muted small mt-2">{t('removeNote')}</p>
              </form>
            </details>
          )}
        </div>
      ))}
      {canWrite && (
        <details className="mt-4" open={!list.length}>
          <summary className="btn sm" style={{ listStyle: 'none', display: 'inline-flex' }}>{t('add')}</summary>
          <form action={addContact} className="mt-2">{hidden}<Fields /><SubmitButton className="btn primary sm">{t('addSave')}</SubmitButton></form>
        </details>
      )}
    </div>
  );
}
