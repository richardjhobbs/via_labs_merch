'use client';
// An open tab runs the version it was loaded from, even after a release (founder, 10 Dec 2026: a draft written
// from a stale tab missed a fix that was already live). When the tab comes back into view, and every five minutes
// while it is open, this compares the tab's build with the one production runs and offers a reload. No model, no
// database: one small text file.
import { useEffect, useState } from 'react';

const MINE = process.env.MERCH_BUILD_SHA || '';

export function BuildWatch({ labels }: { labels: { text: string; reload: string } }) {
  const [stale, setStale] = useState(false);
  useEffect(() => {
    if (!MINE || stale) return;
    let off = false;
    const check = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const r = await fetch('/version.txt', { cache: 'no-store' });
        const now = r.ok ? (await r.text()).trim() : '';
        if (!off && /^[0-9a-f]{7,40}$/.test(now) && now !== MINE) setStale(true);
      } catch { /* offline: try again later */ }
    };
    const timer = setInterval(check, 5 * 60_000);
    document.addEventListener('visibilitychange', check);
    void check();
    return () => { off = true; clearInterval(timer); document.removeEventListener('visibilitychange', check); };
  }, [stale]);
  if (!stale) return null;
  return (
    <div className="notice mb-4 flex flex-wrap items-center gap-x-3 gap-y-1" role="status">
      <b className="min-w-0" style={{ flex: '1 1 200px' }}>{labels.text}</b>
      <button type="button" className="btn primary sm" onClick={() => window.location.reload()}>{labels.reload}</button>
    </div>
  );
}
