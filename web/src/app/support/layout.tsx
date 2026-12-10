import { SubmitButton } from '@/components/submit-button';
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { Logo } from '@/components/logo';
import { LangSwitch } from '@/components/lang-switch';
import { requireMe } from '@/lib/tenant';
import { getLocale } from 'next-intl/server';
import { cookies } from 'next/headers';
import { unseenForPerson, supportBase } from '@/lib/helpdesk/desk';
import { NotifyBell } from '@/components/notify-bell';

// The support desk: its own frame, outside the workspace. Any signed-in member reaches it, partners included.
export default async function SupportLayout({ children }: { children: React.ReactNode }) {
  const m = await requireMe();
  const [t, locale, unseen] = await Promise.all([getTranslations(), getLocale(), unseenForPerson(m.user.id)]);
  const items = unseen.map((x) => ({ href: `/support/${x.slug}/t/${x.id}`, title: `#${x.number} ${x.title}`, sub: `${t(`help.status.${x.status}`)} · ${new Date(x.at).toLocaleDateString(locale, { day: 'numeric', month: 'short' })}` }));
  // day or night as in the workspace and the console: the same merch_theme cookie (carried across hosts by /auth/handoff)
  const tv = (await cookies()).get('merch_theme')?.value, theme = tv === 'dark' || tv === 'system' ? tv : 'light';
  return (
    <div data-theme={theme} className="min-h-screen" style={{ background: 'var(--paper)' }}>
      <header className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 md:px-6 py-3" style={{ background: 'var(--surface)', borderBottom: '1px solid var(--line)' }}>
        <Link href="/support" className="flex items-center gap-2 no-underline" style={{ color: 'inherit' }}><Logo merch h={36} sub={t('help.title')} /></Link>
        {/* back to the workspace on every desk page, signed in there through /auth/handoff (no second code) */}
        <a href={supportBase() ? '/auth/handoff?to=/app' : '/app'} className="btn sm">← {t('help.workspace')}</a>
        <div className="ml-auto flex items-center gap-3 small"><NotifyBell items={items} label={t('help.notifications')} empty={t('help.noNotifications')} /><span className="muted hidden sm:inline">{m.user.email}</span><LangSwitch compact /><form action="/auth/signout" method="post"><SubmitButton className="btn sm">{t('nav.signout')}</SubmitButton></form></div>
      </header>
      <main className="p-4 md:p-6 mx-auto min-w-0" style={{ maxWidth: 760 }}>{children}</main>
    </div>
  );
}
