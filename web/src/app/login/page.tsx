import { PublicNav, PublicFoot } from '@/components/public-frame';
import { getTranslations } from 'next-intl/server';
import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/supabase/server';
import { LoginForm } from './login-form';

export default async function Login({ searchParams }: { searchParams: Promise<{ next?: string; reason?: string; email?: string; code?: string }> }) {
  const { next = '/app', reason, email = '', code = '' } = await searchParams;
  // From the sign-in email's button: the code is prefilled, never submitted on its own.
  const prefill = /^[0-9]{6,10}$/.test(code) && /@/.test(email) ? { email: email.trim().toLowerCase(), code } : undefined;
  const safeNext = /^\/(?![\/\\])/.test(next) ? next : '/app';   // a path on this site only: //host would leave it
  if (await currentUser()) redirect(safeNext);
  const t = await getTranslations('login');
  return (
    <main className="lp lp-login min-h-screen">
      <PublicNav />
      <div className="lp-login-mid">
        <div className="lp-login-card">
          <h1>{t('title')}</h1>
          {reason === 'idle' && <div className="notice warn mt-4">{t('idle')}</div>}
          {reason === 'ended' && <div className="notice warn mt-4">{t('ended')}</div>}
          {reason === 'link' && <div className="notice warn mt-4">{t('link')}</div>}
          <p className="lp-login-intro">{t('intro')}</p>
          <LoginForm next={next} reason={reason} prefill={prefill} />
        </div>
      </div>
      <PublicFoot band />
    </main>
  );
}
