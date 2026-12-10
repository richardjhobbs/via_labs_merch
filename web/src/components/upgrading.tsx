'use client';
// In place of an error page (founder, 10 Dec 2026): during a release a tab can hit a server that is changing over
// or call an action the new build no longer has. A person sees that we are upgrading, and the page tries again by
// itself every 12 seconds, five times, reloading the whole page once production runs a newer build than the tab;
// after that it points to the support desk. The error is still logged.
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { UPGRADING, upgradingLocale, type UpgradingLocale } from '@/lib/upgrading-text';

const MINE = process.env.MERCH_BUILD_SHA || '';
const TRIES = 5, EVERY = 12_000;

export function Upgrading({ error, retry, full = false }: { error?: Error & { digest?: string }; retry: () => void; full?: boolean }) {
  const [loc, setLoc] = useState<UpgradingLocale>('en');
  const [tries, setTries] = useState(0);
  const [busy, setBusy] = useState(false);
  const retryRef = useRef(retry); retryRef.current = retry;
  useEffect(() => { setLoc(upgradingLocale()); }, []);
  useEffect(() => { if (error) console.error(error); }, [error]);
  const again = async () => {
    setBusy(true);
    try {
      const r = await fetch('/version.txt', { cache: 'no-store' });
      const now = r.ok ? (await r.text()).trim() : '';
      // a newer build is live: only a full load gives the tab its pages and actions
      if (/^[0-9a-f]{7,40}$/.test(now) && MINE && now !== MINE) { window.location.reload(); return; }
      if (r.ok) retryRef.current();
    } catch { /* still changing over */ }
    setTries((n) => n + 1); setBusy(false);
  };
  useEffect(() => {
    if (tries >= TRIES) return;
    const id = setTimeout(again, EVERY);
    return () => clearTimeout(id);
  }, [tries]);
  const t = UPGRADING[loc];
  // a plain img: the global error page has no image optimiser to rely on
  // eslint-disable-next-line @next/next/no-img-element
  const logo = <img src="/via-merch-black.png" alt="VIA Merch" style={{ height: 40, width: 'auto' }} />;
  const box = (
    <div className="card" style={{ maxWidth: 560, margin: full ? '0 auto' : undefined, borderLeft: '3px solid var(--accent, #2f6fed)' }} role="status" aria-live="polite">
      <h2 style={{ fontSize: 18 }}>{t.title}</h2>
      <p className="small mt-2" style={{ color: 'var(--fg2, #444)' }}>{t.body}</p>
      <div className="flex items-center gap-3 mt-4 flex-wrap">
        <button type="button" className="btn primary sm" disabled={busy} onClick={again}>{busy ? <><span className="spinner btn-spin" aria-hidden /> {t.trying}</> : t.retry}</button>
        {tries >= TRIES && <Link className="btn sm" href="/support">{t.support}</Link>}
      </div>
      {tries >= TRIES && <p className="small muted mt-3">{t.still}</p>}
    </div>
  );
  return full ? <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', padding: 24, fontFamily: 'system-ui, sans-serif' }}><div style={{ width: '100%' }}><div style={{ maxWidth: 560, margin: '0 auto 16px' }}>{logo}</div>{box}</div></div> : <div className="max-w-5xl">{box}</div>;
}
