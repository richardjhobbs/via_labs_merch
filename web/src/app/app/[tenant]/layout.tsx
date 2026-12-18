import { SubmitButton } from '@/components/submit-button';
import { Logo } from '@/components/logo';
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { requireTenant } from '@/lib/tenant';
import { LangSwitch } from '@/components/lang-switch';
import { Rail } from './rail';
import { MobileNav } from './mobile-nav';
import { Assistant } from '@/components/assistant';
import { supabaseServer } from '@/lib/supabase/server';
import { hasLlm } from '@/lib/llm';
import { getLocale } from 'next-intl/server';
import { ViewAs } from '@/components/view-as';
import { Avatar, CompanyLogo } from '@/components/avatar';
import { cookies } from 'next/headers';
import { TrackSwitch } from '@/components/track-switch';
import { memberTracks, currentTrack } from '@/lib/tracks';
import { deskLink, unseenForPerson } from '@/lib/helpdesk/desk';
import { updatesFor } from '@/lib/helpdesk/updates';
import { BuildWatch } from '@/components/build-watch';
import { hasFeature, type TenantSettings } from '@/lib/features';
import { UpdatesBell, UpdateNotice, TicketNotice, type BellItem } from '@/components/updates-bell';

export default async function TenantLayout({ children, params }: { children: React.ReactNode; params: Promise<{ tenant: string }> }) {
  const { tenant: slug } = await params;
  const { tenant, membership, isAdmin, viewingAs, user } = await requireTenant(slug, { partner: true, network: true });
  // Speed: every read the shell needs starts at once (one round of queries, not five in a row).
  const canDecide = ['owner', 'manager'].includes(membership.role);
  const netOnly = !!tenant.settings?.network_only;
  const shell = membership.role === 'partner' || netOnly ? null : supabaseServer().then((sb) => Promise.all([
    isAdmin ? sb.from('memberships').select('id, display_name, role').eq('tenant_id', tenant.id).neq('role', 'partner').order('role') : Promise.resolve({ data: null }),
    sb.from('tenants').select('settings').eq('id', tenant.id).single(),
    sb.from('agents').select('name, track').eq('tenant_id', tenant.id).eq('scope_kind', 'tenant').order('created_at'),
    // the desk this person runs, if any: shown in the assistant so it is clear who reports to whom
    sb.from('agents').select('name').eq('tenant_id', tenant.id).eq('layer', 'desk').eq('status', 'active').eq('person_id', /^[0-9a-f-]{36}$/i.test(membership.id) ? membership.id : '00000000-0000-0000-0000-000000000000').order('created_at').limit(1),
    canDecide ? sb.from('support_access').select('id, reason').eq('tenant_id', tenant.id).eq('status', 'requested').limit(1).maybeSingle() : Promise.resolve({ data: null }),
    // new entries per tab since this person last opened it (migration 0047)
    sb.rpc('nav_flags', { p_tenant: tenant.id }).then((r) => r, () => ({ data: null })),
  ]));
  shell?.catch(() => null);
  const [t, locale] = await Promise.all([getTranslations(), getLocale()]);
  // updates from VIA Labs: headlines here, the full text on the support desk
  const [ups, replies] = await Promise.all([updatesFor(tenant.id, user.id, membership.role === 'partner', locale, 5), unseenForPerson(user.id)]);
  const day = (d: string) => new Date(d).toLocaleDateString(locale, { day: 'numeric', month: 'short' });
  // the person's own support tickets that VIA Labs answered or completed since they last looked, then updates
  const mine: BellItem[] = replies.filter((x) => x.slug === slug).map((x) => ({ id: x.id, title: `#${x.number} ${x.title}`, unread: true, when: day(x.at), href: deskLink(`/${slug}/t/${x.id}`), tag: t(`help.status.${x.status}`) }));
  const news: BellItem[] = [...mine, ...ups.filter((u) => !u.locked).map((u) => ({ id: u.id, title: u.title, unread: u.unread, when: day(u.published_at) }))];
  const newsHref = deskLink(`/${slug}/updates`);
  const N = { updates: t('help.updates'), all: t('help.updatesAll'), isNew: t('help.new'), readMore: t('help.readMore'), dismiss: t('help.dismiss'), none: t('help.updatesNone') };
  const bell = <UpdatesBell items={news} href={newsHref} labels={N} />;
  const fresh = news.find((n) => n.unread && !n.tag);
  const notice = <><BuildWatch labels={{ text: t('help.newVersion'), reload: t('help.reload') }} />{mine.slice(0, 2).map((x) => <TicketNotice key={x.id} slug={slug} item={x} labels={N} />)}{fresh ? <UpdateNotice key={fresh.id} slug={slug} item={fresh} href={newsHref} labels={N} /> : null}</>;
  const ck = (await cookies()).get('merch_theme')?.value;
  const theme = ck === 'dark' || ck === 'system' ? ck : 'light';
  // a partner sees the shared compliance portal only, a network-only company its network page only: no workspace
  // navigation and no assistant
  const navLabels = { more: t('nav.more'), menu: t('nav.menu'), close: t('assistant.close') };
  if (membership.role === 'partner' || netOnly) {
    const account = <>
      <div className="flex items-center gap-2"><Avatar path={membership.avatar_path} name={membership.display_name} initials={membership.initials} /><b>{membership.display_name || 'You'}</b></div>
      <a href={deskLink(`/${slug}`)} target="_blank" rel="noopener" className="block mt-1">{t('nav.help')}</a>
      {bell}
      <div className="flex items-center gap-2 mt-2"><LangSwitch compact up /><form action="/auth/signout" method="post"><SubmitButton className="btn sm">{t('nav.signout')}</SubmitButton></form></div>
    </>;
    const pitems = (netOnly ? [['network', t('nav.network')]] : [['shared', t('nav.shared')]]) as [string, string][];
    const psub = netOnly ? t('nav.networkOnly') : t('roles.partner');
    return (
      <div data-theme={theme} className="ws min-h-screen md:grid md:grid-cols-[220px_minmax(0,1fr)]">
        <MobileNav base={`/app/${slug}`} tenantName={tenant.name} sub={psub} items={pitems} tabs={[]} labels={navLabels} brand={<CompanyLogo path={tenant.logo_path} name={tenant.name} />}>{account}</MobileNav>
        <aside className="rail hidden md:flex flex-col p-3 gap-1 sticky top-0 h-screen overflow-y-auto" style={{ borderRight: '1px solid var(--line)', background: 'var(--surface)' }}>
          <div className="flex items-center gap-2 px-2 py-2 mb-2"><Logo merch adaptive h={44} /></div>
          <div className="px-2 pb-2 flex items-center gap-2"><CompanyLogo path={tenant.logo_path} name={tenant.name} /><div className="min-w-0"><b className="small">{tenant.name}</b><div className="muted small">{psub}</div></div></div>
          <Rail base={`/app/${slug}`} items={pitems} />
          <div className="mt-auto px-2 pt-3 small" style={{ borderTop: '1px solid var(--line2)' }}>{account}</div>
        </aside>
        <main className="p-4 md:p-6 min-w-0" style={{ background: 'var(--paper)' }}>{notice}{children}</main>
      </div>
    );
  }
  const [{ data: team }, { data: tn }, { data: agentRows }, { data: myDesks }, { data: pendingSupport }, { data: navFlags }] = await shell!;
  const flags = (navFlags || {}) as Record<string, number>;
  // the track on screen: development or production (docs/development-merchandising.md)
  const tracks = memberTracks(membership, tn?.settings as { tracks?: { development?: boolean } });
  const track = await currentTrack(slug, tracks);
  const agent = (agentRows || []).find((a) => a.track === track) || (agentRows || [])[0] || null;
  const A = { title: t('assistant.title'), placeholder: t(track === 'development' ? 'assistant.placeholderDev' : 'assistant.placeholder'), send: t('assistant.send'), working: t('assistant.working'), queued: t('assistant.queued'), used: t('assistant.used'), gate1: t('queue.gate1'), gate2: t('queue.gate2'), approve: t('assistant.approve'), hold: t('assistant.hold'), reject: t('assistant.reject'), approved: t('assistant.approved'), rejected: t('assistant.rejected'), inQueue: t('assistant.inQueue'), open: t('assistant.open'), close: t('assistant.close'), clear: t('assistant.clear'), you: t('assistant.you'), noKey: t('assistant.noKey'), mic: t('assistant.mic'), micStop: t('assistant.micStop'), micDenied: t('assistant.micDenied'), listening: t('assistant.listening'), micService: t('assistant.micService'), micDevice: t('assistant.micDevice'), micSilence: t('assistant.micSilence'), micKeyboard: t('assistant.micKeyboard'), micFailed: t('assistant.micFailed'), transcribing: t('assistant.transcribing'), aiKey: t('assistant.aiKey'), aiBusy: t('assistant.aiBusy'), aiDown: t('assistant.aiDown'), sendHint: t('assistant.sendHint'), attach: t.raw(track === 'development' ? 'assistant.attach' : 'assistant.attachProd'), attached: t.raw('assistant.attached'), attachUploading: t.raw('assistant.attachUploading'), attachReading: t.raw('assistant.attachReading'), attachChecking: t.raw('assistant.attachChecking'), attachReady: t.raw('assistant.attachReady'), attachDeveloping: t.raw('assistant.attachDeveloping'), attachProposed: t.raw('assistant.attachProposed'), attachStored: t.raw('assistant.attachStored'), attachFailed: t.raw('assistant.attachFailed'), attachSlow: t.raw('assistant.attachSlow'), attachOpen: t.raw('assistant.attachOpen'), attachCompany: t.raw('assistant.attachCompany'), attachCompanyRead: t.raw('assistant.attachCompanyRead'), attachOwn: t.raw('assistant.attachOwn'), attachOwnDone: t.raw('assistant.attachOwnDone'), attachOwnFailed: t.raw('assistant.attachOwnFailed'), attachRemove: t.raw('assistant.attachRemove'), attachDevOnly: t.raw('assistant.attachDevOnly'), attachNoDev: t.raw('assistant.attachNoDev'), previewTo: t('day.preview.to'), previewNoParty: t('day.preview.noParty'), previewFiles: t.raw('day.preview.files'), previewCc: t('day.preview.cc'), asSent: t.raw('queue.asSent') };
  const items = (track === 'development' ? [
    ['', t('nav.day')], ['queue', t('nav.queue')], ['threads', t('nav.threads')], ['styles', t('nav.styles')], ['samples', t('nav.samples')], ['materials', t('nav.materials')], ['parties', t('nav.parties')],
    ['connections', t('nav.connections')], ['ledger', t('nav.ledger')], ['agents', t('nav.agents')], ['settings', t('nav.settings')],
  ] : [
    ['', t('nav.day')], ['queue', t('nav.queue')], ['threads', t('nav.threads')], ['orders', t('nav.orders')], ...(hasFeature(tn?.settings as TenantSettings | null, 'export_docs') ? [['documents', t('nav.documents')]] : []), ['parties', t('nav.parties')],
    ['connections', t('nav.connections')], ['esg', t('nav.esg')], ['ledger', t('nav.ledger')], ['agents', t('nav.agents')], ['settings', t('nav.settings')],
  ]) as [string, string][];
  const trackLabels = { development: t('nav.track.development'), production: t('nav.track.production') };
  const sw = tracks.length > 1 ? <TrackSwitch slug={slug} track={track} labels={trackLabels} compact /> : null;
  const account = <>
    <div className="flex items-center gap-2"><Avatar path={membership.avatar_path} name={membership.display_name} initials={membership.initials} /><div className="min-w-0"><b>{membership.display_name || 'You'}</b> <span className="muted">· {t(`roles.${membership.role}`)}</span></div></div>
    <a href={deskLink(`/${slug}`)} target="_blank" rel="noopener" className="block mt-1">{t('nav.help')}</a>
    {bell}
    {isAdmin && <Link href="/admin" className="block mt-1">{t('nav.admin')}</Link>}
    {isAdmin && <ViewAs slug={slug} current={viewingAs || ''} members={(team || []).map((m) => ({ id: m.id, name: m.display_name || '?', role: t(`roles.${m.role}`) }))} label={t('viewas.label')} self={t('viewas.self')} />}
    <div className="flex items-center gap-2 mt-2"><LangSwitch compact up /><form action="/auth/signout" method="post"><SubmitButton className="btn sm">{t('nav.signout')}</SubmitButton></form></div>
  </>;
  const tabs = [['', t('nav.short.day')], ['queue', t('nav.short.queue')], track === 'development' ? ['styles', t('nav.short.styles')] : ['orders', t('nav.short.orders')], ['threads', t('nav.short.threads')]] as [string, string][];
  const sub = tracks.length > 1 ? `${t(`parties.kinds.${tenant.kind}`)} · ${trackLabels[track]}` : t(`parties.kinds.${tenant.kind}`);
  return (
    <div data-theme={theme} className="ws min-h-screen md:grid md:grid-cols-[220px_minmax(0,1fr)]">
      <MobileNav base={`/app/${slug}`} tenantName={tenant.name} sub={sub} items={items} tabs={tabs} labels={navLabels} tenantId={tenant.id} flags={flags} brand={<CompanyLogo path={tenant.logo_path} name={tenant.name} />}>{sw && <div className="pb-3">{sw}</div>}{account}</MobileNav>
      <aside className="rail hidden md:flex flex-col p-3 gap-1 sticky top-0 h-screen overflow-y-auto" style={{ borderRight: '1px solid var(--line)', background: 'var(--surface)' }}>
        <div className="flex items-center gap-2 px-2 py-2 mb-2"><Logo merch adaptive h={44} /></div>
        <div className="px-2 pb-2 flex items-center gap-2"><CompanyLogo path={tenant.logo_path} name={tenant.name} /><div className="min-w-0"><b className="small">{tenant.name}</b><div className="muted small">{t(`parties.kinds.${tenant.kind}`)}</div></div></div>
        {sw && <div className="px-2 pb-2">{sw}</div>}
        <Rail base={`/app/${slug}`} items={items} tenantId={tenant.id} flags={flags} />
        <div className="mt-auto px-2 pt-3 small" style={{ borderTop: '1px solid var(--line2)' }}>{account}</div>
      </aside>
      <main className="app-main p-4 md:p-6 min-w-0" style={{ background: 'var(--paper)' }}>
        {pendingSupport && <Link href={`/app/${slug}/settings`} className="notice warn block mb-4 no-underline">{t('settings.pendingNotice', { reason: pendingSupport.reason })}</Link>}
        {notice}
        {children}
      </main>
      <Assistant slug={slug} agentName={agent?.name || t('day.agentOf', { company: tenant.name })} who={myDesks?.[0]?.name ? t('assistant.whoDesk', { company: tenant.name, desk: myDesks[0].name as string, name: agent?.name || t('day.agentOf', { company: tenant.name }) }) : t('assistant.who', { company: tenant.name })} lang={locale} live={hasLlm()} attach={['owner', 'manager', 'merchandiser', 'qc', 'compliance', 'logistics'].includes(membership.role) && membership.id !== 'admin'} styleFiles={track === 'development' ? 'here' : tracks.includes('development') ? 'switch' : 'none'} labels={A} />
    </div>
  );
}
