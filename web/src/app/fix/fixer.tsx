'use client';
// The WIP fixer page: drop zones, reading in the browser (the files never leave the device; only the parsed grid
// and chat messages are sent), the streamed progress, the free preview and the email gate.
import { useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { unzipSync, strFromU8 } from 'fflate';
import { gridFromBytes } from '@/lib/fixer/grid';
import { mergeChats, parseChat } from '@/lib/fixer/chat';
import { MAX_CHAT_BYTES, MAX_SHOTS, MAX_SHOT_EDGE, MAX_WIP_BYTES } from '@/lib/fixer/constants';
import type { Preview } from '@/lib/fixer/preview';
import type { Chat, Grid } from '@/lib/fixer/types';
import { CopyButton } from '@/components/copy-button';
import { FlagLine } from './flag-line';

type StepKey = 'wip' | 'chat' | 'path' | 'check' | 'drafts';
type Step = { step: StepKey; n?: number; messages?: number; people?: number };
const STEPS: StepKey[] = ['wip', 'chat', 'path', 'check', 'drafts'];
const ROLES = ['merchandiser', 'senior', 'manager', 'owner', 'other'] as const;
const localDay = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const kb = (n: number) => (n > 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`);

// screenshots are scaled down before upload so ten fit in one request
async function shrink(file: File): Promise<string> {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, MAX_SHOT_EDGE / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.8);
}

// a WhatsApp .zip holds the chat as a .txt next to the media; only the text is opened
async function chatText(file: File): Promise<string> {
  const buf = new Uint8Array(await file.arrayBuffer());
  if (buf[0] === 0x50 && buf[1] === 0x4b) {
    const files = unzipSync(buf, { filter: (f) => /\.txt$/i.test(f.name) && f.originalSize < MAX_CHAT_BYTES * 2 });
    const name = Object.keys(files).sort((a, b) => Number(/chat/i.test(b)) - Number(/chat/i.test(a)))[0];
    if (!name) throw new Error('type');
    return strFromU8(files[name]);
  }
  if (buf.slice(0, 1024).some((b) => b === 0)) throw new Error('type');
  return new TextDecoder('utf-8').decode(buf);
}

export function Fixer({ locale }: { locale: string }) {
  const t = useTranslations('fixer');
  const [wip, setWip] = useState<File | null>(null);
  const [chats, setChats] = useState<File[]>([]);
  const [shots, setShots] = useState<File[]>([]);
  const [pasted, setPasted] = useState('');
  const [showPaste, setShowPaste] = useState(false);
  const [error, setError] = useState('');
  const [phase, setPhase] = useState<'idle' | 'working' | 'preview' | 'queued'>('idle');
  const [steps, setSteps] = useState<Step[]>([]);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [run, setRun] = useState<{ runId: string; key: string } | null>(null);
  const wipInput = useRef<HTMLInputElement>(null), chatInput = useRef<HTMLInputElement>(null);

  const addChatFiles = (list: FileList | File[]) => {
    setError('');
    const files = [...list];
    const imgs = files.filter((f) => /^image\//.test(f.type) || /\.(png|jpe?g|webp|heic)$/i.test(f.name));
    const texts = files.filter((f) => !imgs.includes(f));
    if (texts.some((f) => f.size > MAX_CHAT_BYTES)) return setError(t('err.size'));
    if (shots.length + imgs.length > MAX_SHOTS) return setError(t('err.shots'));
    setChats((c) => [...c, ...texts]); setShots((s) => [...s, ...imgs]);
  };
  const setWipFile = (f: File | undefined) => {
    setError('');
    if (!f) return;
    if (f.size > MAX_WIP_BYTES) return setError(t('err.size'));
    if (!/\.(xlsx|xls|csv)$/i.test(f.name)) return setError(t('err.type'));
    setWip(f);
  };
  const loadSample = async () => {
    const [w, c] = await Promise.all(['wip-clean-en.xlsx', 'whatsapp-ios.txt'].map(async (n) => new File([await (await fetch(`/fix-samples/${n}`)).blob()], n)));
    setWip(w); setChats([c]); setShots([]); setPasted(''); setError('');
  };

  async function go() {
    if (!wip) return;
    setError(''); setPhase('working'); setSteps([]);
    try {
      // 1. read everything here, in the browser
      const today = localDay();
      const g = gridFromBytes(wip.name, new Uint8Array(await wip.arrayBuffer()));
      if ('error' in g) throw new Error(g.error);
      const parsed: Chat[] = [];
      for (const f of chats) parsed.push(parseChat(await chatText(f), today));
      if (pasted.trim()) parsed.push(parseChat(pasted, today));
      const chat = mergeChats(parsed.filter((c) => c.messages.length));
      const images = await Promise.all(shots.map(shrink));
      const body = JSON.stringify({ grid: g.grid as Grid, chat, shots: images, today, tz: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC', locale });
      // 2. the run, streamed
      const res = await fetch('/api/fix/run', { method: 'POST', headers: { 'content-type': 'application/json' }, body });
      if (!res.ok || !res.body) { const j = await res.json().catch(() => ({})); throw new Error(j.error || 'generic'); }
      if ((res.headers.get('content-type') || '').includes('application/json')) {
        const j = await res.json(); setRun({ runId: j.runId, key: j.key }); setPhase('queued'); return;
      }
      const reader = res.body.getReader(); const dec = new TextDecoder(); let buf = '';
      for (;;) {
        const { done, value } = await reader.read(); if (done) break;
        buf += dec.decode(value, { stream: true });
        let i;
        while ((i = buf.indexOf('\n\n')) >= 0) {
          const block = buf.slice(0, i); buf = buf.slice(i + 2);
          const ev = block.match(/^event: (.+)$/m)?.[1], data = block.match(/^data: (.+)$/m)?.[1];
          if (!ev || !data) continue;
          const d = JSON.parse(data);
          if (ev === 'step') setSteps((s) => [...s.filter((x) => x.step !== d.step), d]);
          if (ev === 'done') { setRun({ runId: d.runId, key: d.key }); setPreview(d.preview); setPhase('preview'); }
          if (ev === 'error') throw new Error(d.error || 'generic');
        }
      }
    } catch (e) {
      const k = e instanceof Error ? e.message : 'generic';
      setError(t(`err.${['type', 'macro', 'size', 'rows', 'shots', 'empty', 'header', 'limit', 'bot'].includes(k) ? k : 'generic'}`));
      setPhase((p) => (p === 'preview' ? p : 'idle'));
    }
  }

  if (phase === 'preview' && preview && run) return <PreviewView p={preview} run={run} />;
  if (phase === 'queued' && run) return <div className="card mt-6"><h2 style={{ fontSize: 20 }}>{t('queuedTitle')}</h2><p className="mt-2" style={{ color: 'var(--fg2)' }}>{t('queuedSub')}</p><div className="mt-4"><Gate run={run} /></div></div>;

  return (
    <div className="mt-8">
      <div className="grid gap-4 md:grid-cols-2">
        <Zone title={t('wipZone')} badge={t('required')} hint={t('wipHint')} onDrop={(f) => setWipFile(f[0])}>
          {wip ? <FileRow name={wip.name} size={wip.size} onRemove={() => setWip(null)} label={t('remove')} />
            : <button type="button" className="btn primary" onClick={() => wipInput.current?.click()}>{t('choose')}</button>}
          <input ref={wipInput} type="file" accept=".xlsx,.xls,.csv" hidden onChange={(e) => { setWipFile(e.target.files?.[0]); e.target.value = ''; }} />
        </Zone>
        <Zone title={t('chatZone')} badge={t('optional')} hint={t('chatHint')} onDrop={addChatFiles}>
          <div className="grid gap-2">
            {chats.map((f, i) => <FileRow key={i} name={f.name} size={f.size} onRemove={() => setChats((c) => c.filter((_, j) => j !== i))} label={t('remove')} />)}
            {!!shots.length && <FileRow name={t('shots', { n: shots.length })} size={shots.reduce((n, f) => n + f.size, 0)} onRemove={() => setShots([])} label={t('remove')} />}
            {pasted && !showPaste && <FileRow name={t('pasted', { n: pasted.length })} size={pasted.length} onRemove={() => setPasted('')} label={t('remove')} />}
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn" onClick={() => chatInput.current?.click()}>{t('chooseChat')}</button>
              <button type="button" className="btn" onClick={() => setShowPaste((v) => !v)}>{t('paste')}</button>
            </div>
            {showPaste && <textarea className="input" rows={5} placeholder={t('pastePlaceholder')} value={pasted} onChange={(e) => setPasted(e.target.value.slice(0, 2_000_000))} onBlur={() => pasted && setShowPaste(false)} />}
            <p className="muted small">{t('wechatNote')}</p>
          </div>
          <input ref={chatInput} type="file" multiple accept=".txt,.zip,image/*" hidden onChange={(e) => { if (e.target.files) addChatFiles(e.target.files); e.target.value = ''; }} />
        </Zone>
      </div>
      <p className="small mt-3" style={{ color: 'var(--fg2)' }}>{t('privacy')} <a href="/trust" target="_blank">{t('privacyLink')}</a></p>
      {error && <div className="notice crit mt-3" role="alert">{error}</div>}
      <div className="mt-4 flex flex-wrap items-center gap-4">
        <button type="button" className="btn primary" style={{ fontSize: 16, padding: '11px 22px' }} disabled={!wip || phase === 'working'} onClick={go}>{phase === 'working' ? t('working') : t('fix')}</button>
        {phase === 'idle' && <button type="button" className="btn sm" style={{ border: 'none', background: 'none', color: 'var(--accent)', textDecoration: 'underline' }} onClick={loadSample}>{t('sample')}</button>}
      </div>
      {phase === 'working' && (
        <ol className="card mt-5 grid gap-2" aria-live="polite">
          {STEPS.map((k, i) => {
            const s = steps.find((x) => x.step === k);
            const active = !s && (i === 0 || steps.some((x) => x.step === STEPS[i - 1]));
            return (
              <li key={k} className="flex items-center gap-3" style={{ color: s ? 'var(--fg)' : 'var(--muted)' }}>
                <span aria-hidden style={{ width: 18, textAlign: 'center', color: s ? 'var(--ok)' : 'var(--muted)' }}>{s ? '✓' : active ? <span className="fix-spin" /> : '·'}</span>
                <span>{t(`steps.${k}`, { n: s?.n ?? '…', messages: s?.messages ?? '…', people: s?.people ?? '…' })}</span>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}

function Zone({ title, badge, hint, onDrop, children }: { title: string; badge: string; hint: string; onDrop: (f: File[]) => void; children: React.ReactNode }) {
  const [over, setOver] = useState(false);
  return (
    <section className="card" style={{ borderStyle: 'dashed', borderWidth: 2, borderColor: over ? 'var(--accent)' : 'var(--line)', background: over ? 'var(--accent-soft)' : 'var(--surface)' }}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); onDrop([...e.dataTransfer.files]); }}>
      <div className="flex flex-wrap items-baseline justify-between gap-2"><h2 style={{ fontSize: 17 }}>{title}</h2><span className="pill">{badge}</span></div>
      <p className="muted small mt-1 mb-3">{hint}</p>
      {children}
    </section>
  );
}

function FileRow({ name, size, onRemove, label }: { name: string; size: number; onRemove: () => void; label: string }) {
  return <div className="flex items-center gap-2 small" style={{ minWidth: 0 }}><span aria-hidden>📄</span><span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1 }}>{name}</span><span className="muted">{kb(size)}</span><button type="button" className="btn sm" onClick={onRemove}>{label}</button></div>;
}

function PreviewView({ p, run }: { p: Preview; run: { runId: string; key: string } }) {
  const t = useTranslations('fixer');
  const c = p.counts;
  const kpis: [string, number, string?][] = [[t('c.pos'), c.pos], [t('c.late'), c.late, 'var(--crit)'], [t('c.atRisk'), c.atRisk, 'var(--warn)'], [t('c.exf'), c.exfRisk, 'var(--crit)'], [t('c.chat'), c.chatNotInWip, 'var(--warn)']];
  return (
    <div className="mt-6">
      <h2 style={{ fontSize: 22 }}>{t('previewTitle', { date: p.today })}</h2>
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 mt-4">
        {kpis.map(([label, n, color]) => <div key={label} className="kpi"><div style={{ fontSize: 26, fontWeight: 600, color: n && color ? color : 'var(--fg)' }}>{n}</div><div className="small muted">{label}</div></div>)}
      </div>
      {p.notes.filter((n) => ['model_off', 'shots_unread'].includes(n)).map((n) => <p key={n} className="small muted mt-2">{t(`notes.${n}`)}</p>)}
      {!!p.top.length && <h3 className="mt-6" style={{ fontSize: 16 }}>{t('worst')}</h3>}
      <div className="grid gap-2 mt-2">
        {p.top.map(({ flag, card }) => (
          <div key={flag.id} className="card" style={{ padding: 12 }}>
            <div className="flex flex-wrap items-baseline gap-x-3"><b>{card.po}</b><span className="small muted">{[card.style, card.colour, card.factory].filter(Boolean).join(' · ')}</span></div>
            <FlagLine f={flag} />
          </div>
        ))}
        {p.hidden > 0 && (
          <div className="card" style={{ padding: 12, position: 'relative', overflow: 'hidden' }} aria-label={t('hidden', { n: p.hidden })}>
            <div aria-hidden style={{ filter: 'blur(5px)', userSelect: 'none' }}>
              {Array.from({ length: Math.min(4, p.hidden) }, (_, i) => <div key={i} className="small" style={{ padding: '6px 0', borderBottom: '1px solid var(--line2)' }}>PO-•••• · ••••••••• · {t('flag.late')} ••/••</div>)}
            </div>
            <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center' }}><span className="pill" style={{ fontSize: 13 }}>{t('hidden', { n: p.hidden })}</span></div>
          </div>
        )}
      </div>
      {p.draft && (
        <div className="card mt-5" style={{ background: 'var(--draft-bg)', borderColor: 'var(--draft-line)' }}>
          <div className="flex items-baseline justify-between gap-2"><h3 style={{ fontSize: 16 }}>{t('draftTitle')}: {p.draft.party}</h3><CopyButton text={p.draft.text} label={t('copy')} done={t('copied')} /></div>
          <pre className="mt-2" style={{ whiteSpace: 'pre-wrap', fontFamily: 'inherit', margin: 0 }}>{p.draft.text}</pre>
          {p.draft.english !== p.draft.text && <><div className="small muted mt-3">{t('english')}</div><pre className="small" style={{ whiteSpace: 'pre-wrap', fontFamily: 'inherit', margin: 0, color: 'var(--fg2)' }}>{p.draft.english}</pre></>}
        </div>
      )}
      <div className="card mt-5" style={{ borderColor: 'var(--accent)' }}>
        <h3 style={{ fontSize: 18 }}>{t('unlockTitle')}</h3>
        <p className="small mt-1 mb-3" style={{ color: 'var(--fg2)' }}>{t('unlockSub')}</p>
        <Gate run={run} />
      </div>
    </div>
  );
}

function Gate({ run }: { run: { runId: string; key: string } }) {
  const t = useTranslations('fixer');
  const [state, setState] = useState<{ sending: boolean; sent: string; error: string }>({ sending: false, sent: '', error: '' });
  if (state.sent) return <div className="notice">{t('sent', { email: state.sent })}</div>;
  return (
    <form onSubmit={async (e) => {
      e.preventDefault();
      const f = new FormData(e.currentTarget);
      const body = { runId: run.runId, key: run.key, email: String(f.get('email') || ''), name: String(f.get('name') || ''), company: String(f.get('company') || ''), role: String(f.get('role') || ''), consent: f.get('consent') === 'on', fax: String(f.get('fax') || '') };
      setState({ sending: true, sent: '', error: '' });
      const res = await fetch('/api/fix/unlock', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      const j = await res.json().catch(() => ({}));
      if (res.ok) setState({ sending: false, sent: body.email, error: '' });
      else setState({ sending: false, sent: '', error: t(`err.${['email', 'form'].includes(j.error) ? j.error : 'generic'}`) });
    }}>
      <div className="grid sm:grid-cols-2 gap-x-3">
        <label className="f"><span>{t('email')}</span><input className="input" name="email" type="email" required maxLength={120} autoComplete="email" /></label>
        <label className="f"><span>{t('name')}</span><input className="input" name="name" required maxLength={80} autoComplete="name" /></label>
        <label className="f"><span>{t('company')}</span><input className="input" name="company" required maxLength={120} autoComplete="organization" /></label>
        <label className="f"><span>{t('role')}</span><select className="input" name="role" defaultValue="merchandiser">{ROLES.map((r) => <option key={r} value={r}>{t(`roles.${r}`)}</option>)}</select></label>
      </div>
      <label className="flex items-center gap-2 small mb-3" style={{ color: 'var(--fg2)' }}><input type="checkbox" name="consent" /> {t('consent')}</label>
      <input type="text" name="fax" tabIndex={-1} autoComplete="off" style={{ position: 'absolute', left: -9999 }} aria-hidden />
      {state.error && <div className="notice crit mb-3">{state.error}</div>}
      <button className="btn primary" disabled={state.sending}>{t('send')}</button>
    </form>
  );
}
