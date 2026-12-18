// After the sign-in code is verified: the network-only company is created and the person lands on its network
// page, where the agent drafts the profile (lib/network/join.ts).
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { requestUser } from '@/lib/supabase/server';
import { finishJoin } from '@/lib/join-network';

export const dynamic = 'force-dynamic';

export default async function JoinFinish({ searchParams }: { searchParams: Promise<{ r?: string }> }) {
  const { r = '' } = await searchParams;
  const user = await requestUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(`/join/finish?r=${r}`)}`);
  const res = /^[0-9a-f-]{36}$/i.test(r) ? await finishJoin(r, user) : ({ ok: false, error: 'not_found' } as const);
  if (res.ok) redirect(`/app/${res.slug}/network?msg=welcome`);
  const t = await getTranslations('landing.join');
  return (
    <main className="min-h-screen grid place-items-center p-6">
      <div className="card max-w-md">
        <h1 style={{ fontSize: 20 }}>{t('failTitle')}</h1>
        <p className="mt-2">{t(`fail.${res.error}`)}</p>
        <Link className="btn mt-4" href="/#join">{t('again')}</Link>
      </div>
    </main>
  );
}
