// The full result, opened from the emailed link (signed token, 7 days). Read through the service role after the
// token check; fixer_runs has no public read.
import Link from 'next/link';
import { Logo } from '@/components/logo';
import { fixLocale, fixT } from '@/lib/fixer/locale';
import { verify } from '@/lib/fixer/token';
import { getRun, leadEmail } from '@/lib/fixer/store';
import { FixLang } from '../../fix-lang';
import { ResultView } from './result-view';

export const dynamic = 'force-dynamic';

export default async function ResultPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const [locale, id] = [await fixLocale(), verify('r', token)];
  const t = await fixT(locale);
  const run = id ? await getRun(id) : null;
  const header = (
    <header className="flex items-center justify-between py-4 gap-3 print:hidden">
      <Link href="/fix" aria-label="VIA Merch"><Logo merch h={40} /></Link>
      <FixLang />
    </header>
  );
  if (!run || run.status !== 'done' || !run.result) {
    return <main className="max-w-3xl mx-auto px-4 pb-16">{header}<div className="card mt-8"><p>{t('expired')}</p><Link className="btn primary mt-4" href="/fix">{t('again')}</Link></div></main>;
  }
  const lead = await leadEmail(run.lead_id);
  const r = run.result;
  const q = new URLSearchParams({ ...(lead?.name ? { name: lead.name } : {}), ...(lead?.email ? { email: lead.email } : {}), ...(lead?.company ? { company: lead.company } : {}), from: 'fixer' });
  return (
    <main className="max-w-5xl mx-auto px-4 sm:px-6 pb-16">
      {header}
      <div className="flex flex-wrap items-end justify-between gap-3 mt-4">
        <div>
          <h1 style={{ fontSize: 28, letterSpacing: '-0.01em' }}>{t('resultTitle')}: {r.wip.file}</h1>
          <p className="small muted mt-1">{t('checkedOn', { date: r.today, tz: r.tz })} · {t('expires', { date: run.expires_at.slice(0, 10) })}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <span className="small muted self-center">{t('downloads')}:</span>
          <a className="btn sm" href={`/api/fix/xlsx?t=${encodeURIComponent(token)}`}>{t('xlsx')}</a>
          <a className="btn sm" href={`/fix/r/${token}/print`} target="_blank">{t('pdf')}</a>
        </div>
      </div>
      <ResultView r={r} token={token} />
      <div className="card mt-8" style={{ borderColor: 'var(--accent)', background: 'var(--accent-soft)' }}>
        <h2 style={{ fontSize: 20 }}>{t('cta')}</h2>
        <p className="mt-2" style={{ color: 'var(--fg2)', maxWidth: '62ch' }}>{t('ctaSub')}</p>
        <a className="btn primary mt-4" href={`/?${q.toString()}#request`}>{t('cta')} →</a>
      </div>
    </main>
  );
}
