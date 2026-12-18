import Link from 'next/link';
import { hasFeature, type TenantSettings } from '@/lib/features';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { requireTenant } from '@/lib/tenant';
import { supabaseServer } from '@/lib/supabase/server';
import { decideSupport, revokeSupport } from '../settings-actions';
import { FoldGroup } from '@/components/fold-group';
import { isActive, SUPPORT_HOURS, type SupportGrant } from '@/lib/support';
import { cookies } from 'next/headers';
import { Avatar, CompanyLogo } from '@/components/avatar';
import { ThemePicker } from '../theme-picker';
import { TeamAdmin } from '../team-admin';
import { revokeMcpToken } from '../mcp-actions';
import { McpCreate } from '@/components/mcp-tokens';
import { memberTracks } from '@/lib/tracks';
import { canWrite as mcpCanWrite } from '@/lib/mcp/core';
import { isLive, type McpToken } from '@/lib/mcp/tokens';
import { savePhone, saveAvatar, removeAvatar, saveLogo, removeLogo, saveMyTz, saveHours } from '../profile-actions';
import { hoursOf } from '@/lib/work-hours';
import { getLocale } from 'next-intl/server';
import { deskLink } from '@/lib/helpdesk/desk';
import { saveNames } from '../agents/soul-actions';
import { SubmitButton } from '@/components/submit-button';

const SECTIONS = ['settings'] as const;

export default async function Section({ params, searchParams }: { params: Promise<{ tenant: string; section: string }>; searchParams: Promise<{ saved?: string; error?: string; psaved?: string; perr?: string; mcp?: string; tsent?: string; tsaved?: string; terr?: string; names?: string }> }) {
  const { tenant: slug, section } = await params;
  if (!(SECTIONS as readonly string[]).includes(section)) notFound();
  const { tenant, membership, memberships, user, viewingAs } = await requireTenant(slug);
  const { saved, error, psaved, perr, mcp, tsent, tsaved, terr, names: namesMsg } = await searchParams;
  const t = await getTranslations();
  const canDecide = ['owner', 'manager'].includes(membership.role);
  const sb = await supabaseServer();
  const [{ data }, ck, { data: tokenRows }, { data: tn }, { data: names }, { data: agentRows }] = await Promise.all([
    sb.from('support_access').select('*').eq('tenant_id', tenant.id).order('requested_at', { ascending: false }).limit(12),
    cookies(),
    // RLS: a person sees their own tokens, owners and managers see everyone's in the company
    sb.from('mcp_tokens').select('*').eq('tenant_id', tenant.id).order('created_at', { ascending: false }).limit(60),
    sb.from('tenants').select('settings').eq('id', tenant.id).single(),
    sb.from('memberships').select('id, display_name').eq('tenant_id', tenant.id),
    sb.from('agents').select('id, name, layer, scope_kind, person_id').eq('tenant_id', tenant.id).neq('layer', 'order').neq('status', 'closed').order('created_at'),
  ]);
  const mainAgent = (agentRows || []).find((x) => x.layer === 'manager' && x.scope_kind === 'tenant');
  const deskRows = (agentRows || []).filter((x) => x.layer === 'desk');
  const tv = ck.get('merch_theme')?.value, theme = tv === 'dark' || tv === 'system' ? tv : 'light';
  // personal fields belong to the signed-in person's own membership; VIA staff walking the workspace have none
  const mine = viewingAs ? null : memberships.find((x) => x.tenant_id === tenant.id) || null;
  const isOwner = mine?.role === 'owner';
  const PERR: Record<string, string> = { own: t('profile.errOwn'), file: t('profile.errFile'), type: t('profile.errType'), size: t('profile.errSize'), phone: t('profile.errPhone'), owner: t('profile.errOwner'), tz: t('hours.errTz'), hours: t('hours.errHours'), role: t('hours.errRole') };
  const locale = await getLocale();
  const { data: tset } = await sb.from('tenants').select('settings, tz').eq('id', tenant.id).single();
  const wh = hoursOf((tset?.tz as string) || tenant.tz, tset?.settings);
  const zones = (Intl as unknown as { supportedValuesOf: (k: string) => string[] }).supportedValuesOf('timeZone');
  const dayName = (d: number) => new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' }).format(new Date(Date.UTC(2026, 10, 8 + d)));
  const canHours = ['owner', 'manager'].includes(membership.role) && !viewingAs;
  const rows = (data || []) as SupportGrant[];
  const tokens = ((tokenRows || []) as McpToken[]);
  const myTokens = mine ? tokens.filter((x) => x.membership_id === mine.id) : [];
  const otherTokens = canDecide ? tokens.filter((x) => !mine || x.membership_id !== mine.id) : [];
  const nameOf = (id: string) => (names || []).find((n) => n.id === id)?.display_name || '?';
  const mcpTracks = mine ? memberTracks(mine, tn?.settings as never) : [];
  const mcpUrl = `${process.env.NEXT_PUBLIC_APP_URL || 'https://merch.getvia.xyz'}/api/mcp`;
  const tokenState = (x: McpToken) => x.revoked_at ? t('mcp.revoked') : !isLive(x) ? t('mcp.expired') : x.writes ? t('mcp.queues') : t('mcp.readOnly');
  const tokenTable = (list: McpToken[], withPerson: boolean) => (
    <table className="t stack mt-3 small"><thead><tr>{withPerson && <th>{t('mcp.colPerson')}</th>}<th>{t('mcp.colName')}</th><th>{t('mcp.colTracks')}</th><th>{t('mcp.colAccess')}</th><th>{t('mcp.colClient')}</th><th>{t('mcp.colUsed')}</th><th>{t('mcp.colExpires')}</th><th></th></tr></thead>
      <tbody>{list.map((x) => (
        <tr key={x.id} style={isLive(x) ? undefined : { opacity: .6 }}>
          {withPerson && <td>{nameOf(x.membership_id)}</td>}
          <td className="font-medium">{x.name}</td>
          <td>{x.tracks.map((tr) => t(`mcp.${tr}` as never)).join(', ')}</td>
          <td>{tokenState(x)}</td>
          <td>{x.last_client || '–'}</td>
          <td>{x.last_used_at ? `${when(x.last_used_at)} · ${t('mcp.calls', { n: x.calls })}` : t('mcp.neverUsed')}</td>
          <td>{new Date(x.expires_at).toLocaleDateString('en-GB', { dateStyle: 'medium' })}</td>
          <td className="text-right">{isLive(x) && <form action={revokeMcpToken}><input type="hidden" name="slug" value={slug} /><input type="hidden" name="id" value={x.id} /><SubmitButton className="btn sm red">{t('mcp.revoke')}</SubmitButton></form>}</td>
        </tr>
      ))}</tbody></table>
  );
  const pending = rows.filter((r) => r.status === 'requested');
  const active = rows.find((r) => isActive(r)) || null;
  const when = (s: string | null) => (s ? new Date(s).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : '');
  const label = (r: SupportGrant) => r.status === 'granted' ? (isActive(r) ? t('settings.stActive') : t('settings.stExpired')) : t(`settings.st_${r.status}` as never);
  return (
    <div className="max-w-[1760px]">
      <div className="flex flex-wrap items-baseline gap-3"><h1>{t('nav.settings')}</h1>{canDecide && <a className="btn sm ml-auto" href={deskLink(`/${slug}/setup`)} target="_blank" rel="noopener">{t('help.setup.title')}</a>}</div>
      {saved && <div className="notice mt-3">{t('settings.decided')}</div>}
      {error && <div className="notice crit mt-3">{error === 'role' ? t('settings.onlyManagers') : error}</div>}

      {psaved && <div className="notice mt-3">{t('profile.saved')}</div>}
      {perr && <div className="notice crit mt-3">{PERR[perr] || perr}</div>}

      {/* one column of folding cards, one open at a time (founder, 15 Dec 2026; components/fold-group.tsx) */}
      <FoldGroup id="settings" initial={pending.length && canDecide ? 'support' : 'profile'} className="grid gap-3 mt-4 max-w-[960px]">
      <section id="profile" className="card">
        <h2 style={{ fontSize: 17 }}>{t('profile.title')}</h2>
        {mine ? <>
          <div className="flex items-center gap-4 mt-3 flex-wrap">
            <Avatar path={mine.avatar_path} name={mine.display_name} initials={mine.initials} size={64} />
            <form action={saveAvatar} className="flex items-center gap-2 flex-wrap">
              <input type="hidden" name="slug" value={slug} />
              <input type="file" name="file" accept="image/png,image/jpeg,image/webp" required className="small" style={{ maxWidth: 230 }} />
              <SubmitButton className="btn sm">{t('profile.upload')}</SubmitButton>
            </form>
            {mine.avatar_path && <form action={removeAvatar}><input type="hidden" name="slug" value={slug} /><SubmitButton className="btn sm red">{t('profile.remove')}</SubmitButton></form>}
          </div>
          <p className="muted small mt-2">{t('profile.imageHelp')}</p>
          <div className="grid gap-3 mt-4 sm:grid-cols-2">
            <label className="f"><span>{t('profile.name')}</span><input className="input" value={mine.display_name || ''} readOnly disabled /><span className="muted small mt-1" style={{ fontWeight: 400 }}>{t('profile.nameFixed')}</span></label>
            <label className="f"><span>{t('profile.email')}</span><input className="input" value={user.email || ''} readOnly disabled /></label>
          </div>
          <form action={savePhone} className="grid gap-2 sm:grid-cols-[1fr_auto] items-end">
            <input type="hidden" name="slug" value={slug} />
            <label className="f" style={{ marginBottom: 0 }}><span>{t('profile.phone')}</span><input className="input" type="tel" name="phone" defaultValue={mine.phone || ''} placeholder="+84 90 123 4567" autoComplete="tel" maxLength={24} /></label>
            <SubmitButton className="btn primary">{t('profile.savePhone')}</SubmitButton>
          </form>
          <p className="muted small mt-2">{t('profile.phoneHelp')}</p>
          <form action={saveMyTz} className="grid gap-2 sm:grid-cols-[1fr_auto] items-end mt-4">
            <input type="hidden" name="slug" value={slug} />
            <label className="f" style={{ margin: 0 }}><span>{t('hours.myTz')}</span><select className="input" name="tz" defaultValue={(mine as { tz?: string | null }).tz || ''}><option value="">{t('hours.companyTz', { tz: wh.tz })}</option>{zones.map((z) => <option key={z} value={z}>{z}</option>)}</select></label>
            <SubmitButton className="btn">{t('hours.save')}</SubmitButton>
          </form>
          <p className="muted small mt-2">{t('hours.myTzHelp')}</p>
        </> : <p className="muted small mt-2">{t('profile.errOwn')}</p>}
      </section>

      <TeamAdmin slug={slug} tenantId={tenant.id} role={viewingAs ? 'viewer' : membership.role} userId={viewingAs ? null : user.id} msg={{ tsent, tsaved, terr }} />

      <section id="agents" className="card">
        <h2 style={{ fontSize: 17 }}>{t('mcp.title')}</h2>
        <p className="muted small mt-1">{t('mcp.sub')}</p>
        {mcp === 'revoked' && <div className="notice mt-3">{t('mcp.revokedMsg')}</div>}
        {mcp?.startsWith('err_') && <div className="notice crit mt-3">{mcp === 'err_role' ? t('mcp.errRole') : mcp.slice(4)}</div>}
        <div className="small mt-3" style={{ color: 'var(--fg2)' }}>{t('mcp.server')}: <code>{mcpUrl}</code><br />{t('mcp.header')}</div>
        {mine && mine.role !== 'partner' ? <>
          <McpCreate slug={slug} tracks={mcpTracks} canWrite={mcpCanWrite(mine.role)} labels={{ name: t('mcp.name'), namePh: t('mcp.namePh'), tracks: t('mcp.tracks'), development: t('mcp.development'), production: t('mcp.production'), writes: t('mcp.writes'), noWrites: t('mcp.noWrites'), create: t('mcp.create'), shownOnce: t('mcp.shownOnce', { when: '{when}' }), copy: t('mcp.copy'), copied: t('mcp.copied'), errRole: t('mcp.errRole'), errName: t('mcp.errName'), errLimit: t('mcp.errLimit', { n: 5 }), errOwn: t('profile.errOwn') }} />
          <h3 className="mt-5" style={{ fontSize: 14 }}>{t('mcp.mine')}</h3>
          {myTokens.length ? tokenTable(myTokens, false) : <p className="muted small mt-2">{t('mcp.none')}</p>}
        </> : <p className="muted small mt-2">{t('profile.errOwn')}</p>}
        {canDecide && otherTokens.length > 0 && <><h3 className="mt-5" style={{ fontSize: 14 }}>{t('mcp.all')}</h3>{tokenTable(otherTokens, true)}</>}
      </section>

      <section id="hours" className="card">
        <h2 style={{ fontSize: 17 }}>{t('hours.title')}</h2>
        <p className="muted small mt-1">{t('hours.sub')}</p>
        {canHours ? <form action={saveHours} className="grid gap-3 mt-3">
          <input type="hidden" name="slug" value={slug} />
          <div className="flex gap-2 flex-wrap">{[1, 2, 3, 4, 5, 6, 7].map((d) => <label key={d} className="pill" style={{ cursor: 'pointer', padding: '6px 10px' }}><input type="checkbox" name="days" value={d} defaultChecked={wh.days.includes(d)} style={{ marginRight: 6 }} />{dayName(d)}</label>)}</div>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="f" style={{ margin: 0 }}><span>{t('hours.start')}</span><input className="input" type="time" name="start" defaultValue={wh.start} required /></label>
            <label className="f" style={{ margin: 0 }}><span>{t('hours.end')}</span><input className="input" type="time" name="end" defaultValue={wh.end} required /></label>
            <label className="f" style={{ margin: 0 }}><span>{t('hours.companyZone')}</span><select className="input" name="tz" defaultValue={wh.tz}>{zones.map((z) => <option key={z} value={z}>{z}</option>)}</select></label>
          </div>
          <div><SubmitButton className="btn primary sm">{t('hours.save')}</SubmitButton></div>
        </form> : <p className="mt-3">{wh.days.map(dayName).join(' · ')} · {wh.start}-{wh.end} · {wh.tz}</p>}
      </section>

      <section className="card">
        <h2 style={{ fontSize: 17 }}>{t('profile.display')}</h2>
        <p className="muted small mt-1">{t('profile.displaySub')}</p>
        <ThemePicker slug={slug} current={theme} labels={{ light: t('profile.day'), dark: t('profile.night'), system: t('profile.system') }} />
      </section>

      <section className="card">
        <h2 style={{ fontSize: 17 }}>{t('profile.logo')}</h2>
        <p className="muted small mt-1">{t('profile.logoSub')}</p>
        <div className="flex items-center gap-4 mt-3 flex-wrap">
          {tenant.logo_path ? <span className="p-2" style={{ border: '1px solid var(--line)', borderRadius: 8, background: 'var(--surface)' }}><CompanyLogo path={tenant.logo_path} name={tenant.name} h={48} /></span> : <span className="muted small">{t('profile.noLogo')}</span>}
          {isOwner && <form action={saveLogo} className="flex items-center gap-2 flex-wrap">
            <input type="hidden" name="slug" value={slug} />
            <input type="file" name="file" accept="image/png,image/jpeg,image/webp" required className="small" style={{ maxWidth: 230 }} />
            <SubmitButton className="btn sm">{t('profile.upload')}</SubmitButton>
          </form>}
          {isOwner && tenant.logo_path && <form action={removeLogo}><input type="hidden" name="slug" value={slug} /><SubmitButton className="btn sm red">{t('profile.remove')}</SubmitButton></form>}
        </div>
        {isOwner ? <p className="muted small mt-2">{t('profile.logoHelp')}</p> : <p className="muted small mt-2">{t('profile.ownerOnly')}</p>}
      </section>

      {isOwner && mainAgent && <section id="names" className="card">
        <h2 style={{ fontSize: 17 }}>{t('settings.names.title')}</h2>
        <p className="muted small mt-1">{t('settings.names.sub')}</p>
        {namesMsg && <div className={`notice mt-3 ${namesMsg === 'saved' ? '' : 'crit'}`}>{t(`settings.names.${['saved', 'name', 'desk', 'same', 'taken', 'owner'].includes(namesMsg) ? namesMsg : 'err'}` as never)}</div>}
        <form action={saveNames} className="grid gap-3 mt-3">
          <input type="hidden" name="slug" value={slug} />
          <label className="f" style={{ margin: 0 }}><span>{t('settings.names.agent')}</span><input className="input" name={`name:${mainAgent.id}`} required minLength={2} maxLength={24} defaultValue={mainAgent.name as string} /><span className="muted small mt-1" style={{ fontWeight: 400 }}>{t('settings.names.agentHelp')}</span></label>
          {deskRows.map((d) => <label key={d.id as string} className="f" style={{ margin: 0 }}><span>{t('settings.names.deskLabel')}{d.person_id ? ` · ${nameOf(d.person_id as string)}` : ''}</span><input className="input" name={`name:${d.id}`} required maxLength={60} defaultValue={d.name as string} /></label>)}
          <p className="muted small">{deskRows.length ? t('settings.names.deskHelp') : t('settings.names.noDesks')} <Link href={`/app/${slug}/agents#desks`}>{t('settings.names.deskLink')}</Link></p>
          <div><SubmitButton className="btn primary">{t('settings.names.save')}</SubmitButton></div>
        </form>
      </section>}

      {canDecide && hasFeature(tn?.settings as TenantSettings, 'network_profile') && <section id="network" className="card">
        <h2 style={{ fontSize: 17 }}>{t('network.title')}</h2>
        <p className="muted small mt-1">{t('network.cardSub')}</p>
        <Link href={`/app/${slug}/network`} className="btn sm mt-3">{t('network.open')}</Link>
      </section>}

      <section id="support" className="card">
        <h2 style={{ fontSize: 17 }}>{t('settings.support')}</h2>
        <p className="muted small mt-1">{t('settings.supportSub', { hours: SUPPORT_HOURS })}</p>
        {pending.map((r) => (
          <div key={r.id} className="notice warn mt-4">
            <b>{t('settings.pending')}</b>
            <div className="mt-1">{t('settings.reason')}: {r.reason}</div>
            <div className="small mt-1" style={{ opacity: .8 }}>{t('settings.requestedBy')}: {r.requested_by_email || 'VIA Labs'} · {when(r.requested_at)}</div>
            {canDecide ? (
              <div className="flex gap-2 mt-3">
                <form action={decideSupport}><input type="hidden" name="slug" value={slug} /><input type="hidden" name="id" value={r.id} /><input type="hidden" name="decision" value="grant" /><SubmitButton className="btn primary sm">{t('settings.grant', { hours: SUPPORT_HOURS })}</SubmitButton></form>
                <form action={decideSupport}><input type="hidden" name="slug" value={slug} /><input type="hidden" name="id" value={r.id} /><input type="hidden" name="decision" value="decline" /><SubmitButton className="btn sm">{t('settings.decline')}</SubmitButton></form>
              </div>
            ) : <div className="small mt-2">{t('settings.onlyManagers')}</div>}
          </div>
        ))}
        {active && (
          <div className="notice mt-4">
            <b>{t('settings.active', { when: when(active.expires_at) })}</b>
            <div className="mt-1">{t('settings.reason')}: {active.reason} · {active.decided_by_name}</div>
            {active.opened_at && <div className="small mt-1" style={{ opacity: .8 }}>{t('settings.opened', { when: when(active.opened_at) })}</div>}
            {canDecide && <form action={revokeSupport} className="mt-3"><input type="hidden" name="slug" value={slug} /><input type="hidden" name="id" value={active.id} /><SubmitButton className="btn sm">{t('settings.revoke')}</SubmitButton></form>}
          </div>
        )}
        {!pending.length && !active && <p className="mt-4" style={{ color: 'var(--fg2)' }}>{t('settings.none')}</p>}
        {!!rows.length && (
          <details className="mt-4 small"><summary className="muted">{t('settings.history')}</summary>
            <ul className="mt-2 grid gap-1">{rows.map((r) => <li key={r.id} className="muted">{when(r.requested_at)} · {label(r)}{r.expires_at ? ` · ${t('settings.until')} ${when(r.expires_at)}` : ''}{r.decided_by_name ? ` · ${r.decided_by_name}` : ''} · {r.reason}</li>)}</ul>
          </details>
        )}
      </section>

      <section className="card">
        <h2 style={{ fontSize: 17 }}>{t('settings.data')}</h2>
        <ul className="mt-2 grid gap-2 small" style={{ color: 'var(--fg2)' }}>
          {(['d1', 'd2', 'd3', 'd4', 'd5'] as const).map((k) => <li key={k} className="flex gap-2"><span style={{ color: 'var(--accent)' }}>→</span><span>{t(`settings.${k}`)}</span></li>)}
        </ul>
        <Link href="/trust" className="btn sm mt-4" target="_blank">{t('settings.dataLink')}</Link>
      </section>
      </FoldGroup>
    </div>
  );
}
