// The message a draft will send, as the approver should see it before pressing Approve: who it goes to, in which
// language, the files with it, and the text itself (scrolls when long). Used on My day for both tracks.
import { getLocale, getTranslations } from 'next-intl/server';
import { languageName } from '@/lib/countries';

export type PreviewDraft = { body: string; body_en?: string | null; lang: string | null; to_addr?: string | null; party?: string | null; contact?: string | null; replyTo?: string | null; files?: { filename: string }[] | null; cc?: string[] | null };

export async function DraftPreview({ d }: { d: PreviewDraft }) {
  const [t, tq, locale] = await Promise.all([getTranslations('day.preview'), getTranslations('queue'), getLocale()]);
  const en = !!(d.body_en && d.lang && d.lang !== 'en'); // English first (founder, 15 Dec 2026)
  const pre = (x: string) => <pre className="mt-1 p-2" style={{ whiteSpace: 'pre-wrap', background: 'var(--paper)', borderRadius: 8, fontFamily: 'inherit', maxHeight: '12em', overflow: 'auto' }}>{x}</pre>;
  const addr = d.to_addr || d.replyTo || null;
  const who = [d.contact, addr && d.contact !== addr ? `<${addr}>` : addr && !d.contact ? addr : null].filter(Boolean).join(' ');
  const files = d.files || [];
  return (
    <div className="mt-2">
      <div className="muted" style={{ overflowWrap: 'anywhere' }}>
        <b style={{ color: 'var(--fg2)' }}>{t('to')}</b> {d.party || t('noParty')}{who && ` · ${who}`}{d.lang && d.lang !== 'en' ? ` · ${languageName(d.lang, locale)}` : ''}
      </div>
      {!!d.cc?.length && <div className="muted mt-1" style={{ overflowWrap: 'anywhere' }}><b style={{ color: 'var(--fg2)' }}>{t('cc')}</b> {d.cc.join(', ')}</div>}
      {!!files.length && <div className="muted mt-1" style={{ overflowWrap: 'anywhere' }}><b style={{ color: 'var(--fg2)' }}>{t('files', { n: files.length })}</b> {files.map((f) => f.filename).join(', ')}</div>}
      {pre(en ? d.body_en! : d.body)}
      {en && <details className="mt-1"><summary className="btn sm" style={{ listStyle: 'none', display: 'inline-flex' }}>{tq('asSent', { language: languageName(d.lang!, locale) })}</summary>{pre(d.body)}</details>}
    </div>
  );
}
