'use client';
// Files that came with a Gmail message but that Google's connection for AI agents did not pass on. The person
// saves them from Gmail and adds them here: each goes straight from the browser to the private bucket by signed
// link, then the message is read with them.
import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { prepareMessageFile, addMessageFile, readHeldMessage } from '@/app/app/[tenant]/threads/held-actions';

export function HeldFiles({ tenant, messageId, names, waiting, viewUrl, sender }: { tenant: string; messageId: string; names: string[]; waiting: boolean; viewUrl: string | null; sender: string }) {
  const t = useTranslations('threads.held');
  const router = useRouter();
  const [busy, setBusy] = useState<'' | 'adding' | 'going'>('');
  const [note, setNote] = useState<{ kind: 'ok' | 'crit'; text: string } | null>(null);
  const ref = useRef<HTMLInputElement>(null);

  async function add(list: FileList | null) {
    const files = [...(list || [])];
    if (!files.length) return;
    setBusy('adding'); setNote(null);
    let added = 0, bad = false;
    try {
      for (const f of files) {
        const link = await prepareMessageFile(tenant, messageId, f.name, f.size);
        if (!link.ok) { bad = true; continue; }
        const put = await fetch(link.url, { method: 'PUT', headers: { 'content-type': f.type || 'application/octet-stream', 'x-upsert': 'true' }, body: f });
        if (!put.ok || !(await addMessageFile(tenant, messageId, link.path, f.name, f.type)).ok) { bad = true; continue; }
        added++;
      }
      if (added) { const r = await readHeldMessage(tenant, messageId, true); setNote({ kind: bad ? 'crit' : 'ok', text: bad ? t('someBad') : r.wasWaiting ? t('added') : t('addedLate') }); }
      else setNote({ kind: 'crit', text: t('fileBad') });
    } catch { setNote({ kind: 'crit', text: t('fileBad') }); }
    if (ref.current) ref.current.value = '';
    setBusy(''); router.refresh();
  }
  async function goOn() { setBusy('going'); setNote(null); await readHeldMessage(tenant, messageId, false); setBusy(''); router.refresh(); }

  return (
    <div className="mt-4 pt-3" style={{ borderTop: '1px solid var(--card-line)' }}>
      <div className="small font-medium">{t('title')}</div>
      <p className="small mt-1">{t('why', { sender, names: names.join(', ') })}</p>
      <p className="small muted mt-1">{waiting ? t('waiting') : t('late')}</p>
      <div className="flex gap-2 flex-wrap items-center mt-2">
        {viewUrl && <a className="btn sm" href={viewUrl} target="_blank" rel="noopener noreferrer">{t('openInGmail')}</a>}
        <input ref={ref} type="file" multiple className="input" style={{ maxWidth: 340 }} accept=".pdf,.xlsx,.xls,.xlsm,.csv,.png,.jpg,.jpeg,.webp,.glb,.gltf,.usdz,.obj,.fbx,.zprj,.zpac,.bw,.bwg" disabled={!!busy} aria-label={t('add')} onChange={(e) => add(e.target.files)} />
        {busy === 'adding' && <span className="pill agent">{t('adding')}</span>}
        {waiting && <button type="button" className="btn sm" disabled={!!busy} aria-busy={busy === 'going'} onClick={goOn}>{busy === 'going' ? t('adding') : t('goOn')}</button>}
      </div>
      {note && <div className={`notice ${note.kind} small mt-2`}>{note.text}</div>}
    </div>
  );
}
