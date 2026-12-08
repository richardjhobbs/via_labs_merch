'use client';
// Start a style from its tech pack: one upload opens the style with a placeholder code, sends the file to it by
// signed link and reads it; the reading fills in the code, name, season, customer and targets. Same route as
// the style page's upload (prepare link, PUT, readUploaded), so the file and record are handled identically.
import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { startStyleFromTechPack, readUploaded } from './actions';
import { SyncToSystem } from '@/components/system-sync';

export function StartFromTechPack({ tenant, live }: { tenant: string; live: boolean }) {
  const t = useTranslations('styles');
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<'idle' | 'uploading' | 'reading'>('idle');
  const [error, setError] = useState('');
  // picking the file starts the upload: no second button to press (Tony, 8 Dec 2026)
  async function send(f: File | undefined) {
    if (!f) return;
    const again = () => { if (fileRef.current) fileRef.current.value = ''; };
    setError(''); setState('uploading');
    try {
      const link = await startStyleFromTechPack(tenant, f.name, f.size);
      if (!link.ok) { setError(link.error); setState('idle'); again(); return; }
      const put = await fetch(link.url, { method: 'PUT', headers: { 'content-type': f.type || 'application/octet-stream', 'x-upsert': 'true' }, body: f });
      if (!put.ok) { setError(t('uploadFailed', { status: String(put.status) })); setState('idle'); again(); return; }
      setState('reading');
      const r = await readUploaded(tenant, link.styleId, link.path, f.name, f.type, 'tech_pack');
      if (!r.ok) { setError(r.error); setState('idle'); again(); return; }
      router.push(`/app/${tenant}/styles/${link.styleId}/records/${r.recordId}`);
    } catch (err) { setError(err instanceof Error ? err.message : String(err)); setState('idle'); again(); }
  }
  return (
    <form onSubmit={(e) => e.preventDefault()} className="card grid gap-3">
      <div><h2>{t('fromTechPack')}</h2><p className="muted small mt-1" style={{ maxWidth: '70ch' }}>{live ? t('fromTechPackNote') : t('addRecordNoAgent')}</p></div>
      <div className="flex gap-2 flex-wrap items-end">
        <label className="f" style={{ margin: 0, flex: '1 1 260px' }}><span>{t('file')}</span><input ref={fileRef} type="file" className="input" accept=".pdf,.xlsx,.xls,.xlsm,.csv,.png,.jpg,.jpeg,.webp" disabled={state !== 'idle'} onChange={(e) => send(e.target.files?.[0])} /></label>
        {state !== 'idle' && <span className="pill agent" style={{ marginBottom: 8 }}>{state === 'uploading' ? t('uploading') : t('reading')}</span>}
      </div>
      <SyncToSystem kind="style" />
      {error && <div className="notice crit small">{error}</div>}
    </form>
  );
}
