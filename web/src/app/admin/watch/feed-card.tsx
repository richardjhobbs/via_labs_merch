'use client';
// "Feed for Jordan": generates the bearer token for GET /api/watch/feed and shows it once.
import { useState, useTransition } from 'react';
import { makeFeedToken } from './actions';

export function FeedCard({ since, url }: { since: string | null; url: string }) {
  const [token, setToken] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="card">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <b>Feed for Jordan</b>
        {since ? <span className="pill ok">token set</span> : <span className="pill warn">no token</span>}
        <span className="muted small">{since ? `Since ${new Date(since).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}` : 'Jordan cannot read the findings until a token is set.'}</span>
      </div>
      <p className="small muted mt-2">Jordan reads <span className="mono">{url}</span> with this token: live findings, health and the daily reading per company. No signals and nothing from inside a company. A new token replaces the old one.</p>
      {token ? (
        <div className="mt-2">
          <div className="notice warn small">Shown once. Put it on the Box as <span className="mono">MERCH_WATCH_TOKEN</span> in Jordan&apos;s secrets.</div>
          <div className="flex gap-2 mt-2"><input className="input mono" readOnly value={token} onFocus={(e) => e.currentTarget.select()} /><button className="btn sm" onClick={() => navigator.clipboard.writeText(token)}>Copy</button></div>
        </div>
      ) : (
        <button className="btn sm mt-2" disabled={pending} onClick={() => start(async () => setToken((await makeFeedToken()).token))}>{pending ? 'Generating…' : since ? 'Replace the token' : 'Generate token'}</button>
      )}
    </div>
  );
}
