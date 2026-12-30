// Entry after sign-in: one tenant → straight in; several → pick; none → explain.
import { SubmitButton } from '@/components/submit-button';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { requireMe } from '@/lib/tenant';
import { supabaseAdmin } from '@/lib/supabase/server';
import { JOIN_SOURCE } from '@/lib/join-network';
import { waitingRequests } from '@/lib/access-requests';

export default async function AppHome() {
  const m = await requireMe();
  if (m.memberships.length === 1 && !m.isAdmin) redirect(`/app/${m.memberships[0].tenants.slug}`);
  // Signed in with no company yet: an invitation or a network sign-up for this address is waiting, so finish it
  // here instead of saying there is no account (the sign-in link does not always carry the way back).
  if (!m.memberships.length && !m.isAdmin && m.user.email) {
    const sb = supabaseAdmin(), mail = m.user.email.toLowerCase().replace(/[%_\\]/g, '\\$&');
    const [{ data: inv }, { data: req }] = await Promise.all([
      sb.from('invites').select('token').ilike('email', mail).is('accepted_at', null).gt('expires_at', new Date().toISOString()).order('created_at', { ascending: false }).limit(1),
      sb.from('access_requests').select('id').eq('source', JOIN_SOURCE).ilike('email', mail).eq('status', 'new').is('tenant_id', null).order('created_at', { ascending: false }).limit(1),
    ]);
    if (inv?.[0]?.token) redirect(`/invite/${inv[0].token}`);
    if (req?.[0]?.id) redirect(`/join/finish?r=${req[0].id}`);
  }
  const t = await getTranslations();
  const waiting = m.isAdmin ? await waitingRequests() : [];
  return (
    <main className="min-h-screen p-6" style={{ background: 'var(--paper)' }}>
      <div className="max-w-xl mx-auto">
        <h1>VIA Merch</h1>
        {m.memberships.length === 0 && !m.isAdmin && <div className="notice warn mt-4">{t('login.noAccount')}</div>}
        <div className="grid gap-3 mt-4">
          {m.memberships.map((x) => (
            <Link key={x.id} className="card flex items-center justify-between" href={`/app/${x.tenants.slug}`}>
              <div><b>{x.tenants.name}</b><div className="muted small">{t(`parties.kinds.${x.tenants.kind}`)} · {t(`roles.${x.role}`)}</div></div><span>→</span>
            </Link>
          ))}
          {m.isAdmin && <Link className="card flex items-center justify-between" href="/admin"><div><b>{t('admin.title')}</b><div className="muted small">{t('admin.tenants')}, {t('admin.requests').toLowerCase()}</div></div><span>{!!waiting.length && <span className="pill warn" style={{ marginRight: 8 }}>{t('admin.requests')}: {waiting.length}</span>}→</span></Link>}
        </div>
        <form action="/auth/signout" method="post" className="mt-6"><SubmitButton className="btn sm">{t('nav.signout')}</SubmitButton></form>
      </div>
    </main>
  );
}
