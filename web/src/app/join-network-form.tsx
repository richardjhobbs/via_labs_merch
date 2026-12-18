'use client';
// Join the VIA network without the full workspace: the company's details, then the sign-in code sent to the
// email, then the company is created and the person lands on its network page (app/api/network-signup,
// app/join/finish). Nothing is published until a person presses Publish there.
import { useState } from 'react';
import { useTranslations } from 'next-intl';

const KINDS = ['factory', 'trading', 'buying_office'] as const;

export function JoinNetworkForm() {
  const t = useTranslations('landing.join');
  const k = useTranslations('landing.kinds');
  const [step, setStep] = useState<'details' | 'code'>('details');
  const [id, setId] = useState('');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  async function send(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); setBusy(true); setErr('');
    const f = new FormData(e.currentTarget);
    const body = Object.fromEntries(['company', 'kind', 'name', 'email', 'country', 'url', 'fax'].map((x) => [x, String(f.get(x) || '')]));
    const r = await fetch('/api/network-signup', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({ ok: false, error: 'failed' }));
    setBusy(false);
    if (!j.ok) { setErr(t(`err.${['fields', 'limit', 'wait', 'bot'].includes(j.error) ? j.error : 'failed'}`)); return; }
    setId(j.id); setEmail(body.email.trim().toLowerCase()); setStep('code');
  }
  async function verify(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr('');
    const next = `/join/finish?r=${id}`;
    const r = await fetch('/auth/verify', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, token: code.trim(), next }) });
    const j = await r.json().catch(() => ({ ok: false }));
    if (!r.ok || !j.ok) { setBusy(false); setErr(t('err.code')); return; }
    window.location.assign(j.next || next);
  }

  if (step === 'code') return (
    <form onSubmit={verify}>
      <div className="notice mb-3">{t('sentTo', { email })}</div>
      <label className="f"><span>{t('code')}</span><input className="input mono" inputMode="numeric" pattern="[0-9]{6,10}" autoFocus required value={code} onChange={(e) => setCode(e.target.value)} style={{ fontSize: 20, letterSpacing: '.3em' }} /></label>
      {err && <div className="notice crit mb-3">{err}</div>}
      <button className="btn primary" disabled={busy}>{busy ? t('creating') : t('verify')}</button>
    </form>
  );
  return (
    <form onSubmit={send}>
      <label className="f"><span>{t('company')}</span><input className="input" name="company" required minLength={2} maxLength={120} /></label>
      <label className="f"><span>{t('kind')}</span><select className="input" name="kind" defaultValue="factory">{KINDS.map((x) => <option key={x} value={x}>{k(x)}</option>)}</select></label>
      <div className="grid grid-cols-2 gap-3">
        <label className="f"><span>{t('name')}</span><input className="input" name="name" required minLength={2} maxLength={80} /></label>
        <label className="f"><span>{t('country')}</span><input className="input" name="country" maxLength={60} /></label>
      </div>
      <label className="f"><span>{t('email')}</span><input className="input" name="email" type="email" required maxLength={120} /></label>
      <label className="f"><span>{t('url')}</span><input className="input" name="url" inputMode="url" placeholder="https://" maxLength={200} /></label>
      <input type="text" name="fax" tabIndex={-1} autoComplete="off" style={{ position: 'absolute', left: -9999 }} aria-hidden />
      {err && <div className="notice crit mb-3">{err}</div>}
      <button className="btn primary" disabled={busy}>{t('send')}</button>
      <p className="small muted mt-3">{t('fine')}</p>
    </form>
  );
}
