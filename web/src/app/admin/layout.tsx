import { SubmitButton } from '@/components/submit-button';
import { Logo } from '@/components/logo';
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { requireAdmin } from '@/lib/tenant';
import { LangSwitch } from '@/components/lang-switch';
import { supabaseAdmin } from '@/lib/supabase/server';
import { unseenForVia } from '@/lib/helpdesk/desk';
import { waitingRequests } from '@/lib/access-requests';
import { NotifyBell } from '@/components/notify-bell';
import { cookies } from 'next/headers';
import { ConsoleTheme } from '@/components/console-theme';

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const m = await requireAdmin();
  const t = await getTranslations();
  // drafts written for the founder's approval show as a count on the Updates link
  const [{ count: drafts }, unseen, waiting] = await Promise.all([
    supabaseAdmin().from('announcements').select('id', { count: 'exact', head: true }).eq('status', 'draft'),
    unseenForVia(),
    waitingRequests(),
  ]);
  const at = (s: string) => new Date(s).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Hong_Kong' });
  // companies waiting for access come first, then support tickets
  const items = [...waiting.map((r) => ({ href: '/admin/requests', title: `${r.company} is waiting for approval`, sub: `Access request · ${r.name} · ${at(r.created_at)}` })), ...unseen.map((x) => ({ href: `/admin/support/${x.id}`, title: `#${x.number} ${x.title}`, sub: `${x.company}${x.who ? ` · ${x.who}` : ''} · ${x.status.replace('_', ' ')} · ${at(x.at)}` }))];
  const tv = (await cookies()).get('merch_theme')?.value, theme = tv === 'dark' || tv === 'system' ? tv : 'light';
  return (
    <div data-theme={theme} className="console min-h-screen" style={{ background: 'var(--paper)' }}>
      <header className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 md:px-6 py-3" style={{ background: 'var(--surface)', borderBottom: '1px solid var(--line)' }}>
        <Link href="/admin" className="flex items-center gap-2 no-underline" style={{ color: 'inherit' }}><Logo h={20} sub={t('admin.title')} /></Link>
        <nav className="flex gap-4 small order-3 w-full sm:order-none sm:w-auto"><Link href="/admin">{t('admin.tenants')}</Link><Link href="/admin/requests">{t('admin.requests')}{waiting.length ? <span className="pill warn" style={{ marginLeft: 6 }}>{waiting.length}</span> : null}</Link><Link href="/admin/support">{t('admin.supportDesk')}</Link><Link href="/admin/watch">{t('admin.watch')}</Link><Link href="/admin/market">{t('admin.market')}</Link><Link href="/admin/scenarios">{t('admin.scenarios')}</Link><Link href="/admin/updates">{t('admin.updates')}{drafts ? ` (${drafts})` : ''}</Link><Link href="/trust">{t('admin.trust')}</Link></nav>
        <div className="ml-auto flex items-center gap-3 small"><NotifyBell items={items} label="Needs your attention" empty="Nothing new." /><span className="muted hidden sm:inline">{m.user.email}</span><ConsoleTheme current={theme} /><LangSwitch compact /><form action="/auth/signout" method="post"><SubmitButton className="btn sm">{t('nav.signout')}</SubmitButton></form></div>
      </header>
      <main className="p-4 md:p-6 max-w-7xl mx-auto min-w-0">{children}</main>
    </div>
  );
}
