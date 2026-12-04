'use client';
// A page that fails to render shows this inside the workspace shell, with a retry, instead of a blank screen.
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';

export default function WorkspaceError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const t = useTranslations('nav');
  const router = useRouter();
  useEffect(() => { console.error(error); }, [error]);
  return (
    <div className="max-w-5xl">
      <div className="card notice warn">
        <b>{t('errorTitle')}</b>
        <div className="small mt-1">{t('errorBody')}</div>
        <button className="btn sm mt-3" onClick={() => { router.refresh(); reset(); }}>{t('errorRetry')}</button>
      </div>
    </div>
  );
}
