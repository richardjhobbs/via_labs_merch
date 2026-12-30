import { requireAdmin } from '@/lib/tenant';
import { CompanyLogo } from '@/components/avatar';
import Link from 'next/link';
import { FEATURES } from '@/lib/features';
import { setFeature } from '../../actions';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { supabaseAdmin } from '@/lib/supabase/server';
import { decideNetwork, inviteMember, resendInvite, loadSampleAction, loadSampleThreadsAction, setMemberScope, requestSupport, endSupport, setAddon, declineAddon, setDevelopmentTrack, setSoul, setLogo } from '../../actions';
import { activeSupportGrant, pendingSupportRequest, supportHistory, SUPPORT_HOURS } from '@/lib/support';
import { InboundSim } from '@/app/app/[tenant]/agents/panels';
import { SubmitButton } from '@/components/submit-button';
import { loadNetworkRow } from '@/lib/network/profile-db';
import { CERT_NAMES } from '@/lib/network/maker-profile';

const ROLES = ['owner', 'manager', 'merchandiser', 'qc', 'compliance', 'logistics', 'viewer'] as const;

export default async function TenantAdmin({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string; sent?: string }> }) {
  await requireAdmin();   // the layout checks too, but a page can be asked for without its layout
  const { id } = await params; const { error, sent } = await searchParams;
  const t = await getTranslations();
  const sb = supabaseAdmin();
  const { data: tenant } = await sb.from('tenants').select('*').eq('id', id).maybeSingle();
  if (!tenant) notFound();
  // Records (customers, suppliers, ledger, sample loaders, the inbound test) only under an active support grant.
  const [grant, pending, history, { data: watchSig }, { data: watchLive }] = await Promise.all([activeSupportGrant(id), pendingSupportRequest(id), supportHistory(id, 6),
    // Merch Watch: health and live findings, from counts only (lib/watch)
    sb.from('watch_signals').select('health, summary, computed_at').eq('tenant_id', id).order('day', { ascending: false }).limit(1).maybeSingle(),
    sb.from('watch_findings').select('id, severity, status, title').eq('tenant_id', id).in('status', ['open', 'acknowledged']).order('severity')]);
  const none = Promise.resolve({ data: [] as never[] });
  const [{ data: members }, { data: customers }, { data: customersAll }, { data: invites }, { data: gates }, { data: ledger }] = await Promise.all([
    sb.from('memberships').select('id, role, display_name, title, user_id, created_at, scopes, tracks').eq('tenant_id', id).order('created_at'),
    grant ? sb.from('parties').select('id, name').eq('tenant_id', id).in('kind', ['brand', 'retailer', 'store', 'buying_office', 'trading']).order('name') : none,
    grant ? sb.from('parties').select('id, name, kind').eq('tenant_id', id).order('kind').order('name') : none,
    sb.from('invites').select('id, email, role, display_name, created_at, expires_at').eq('tenant_id', id).is('accepted_at', null).order('created_at', { ascending: false }),
    sb.from('gates').select('stream, level, locked').eq('tenant_id', id).order('stream'),
    grant ? sb.from('ledger').select('id, at, actor, what, gate').eq('tenant_id', id).order('id', { ascending: false }).limit(20) : none,
  ]);
  // a company that joined the network directly: its profile waits for VIA's approval before it can publish
  const netOnly = !!(tenant.settings as { network_only?: boolean })?.network_only;
  const net = netOnly ? await loadNetworkRow(id) : null;
  const nd = net?.draft || {};
  const when = (s: string | null) => (s ? new Date(s).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : '');
  const { data: addonReq } = await sb.from('addon_requests').select('id, note, requested_by_name, requested_at').eq('tenant_id', id).eq('status', 'requested').maybeSingle();
  // the company's own instructions to its agent are its content: read and set here only under a support grant
  const { data: companyAgents } = !grant ? { data: [] as { id: string; name: string; track: string; soul: string | null }[] } : await sb.from('agents').select('id, name, track, soul').eq('tenant_id', id).eq('layer', 'manager').eq('scope_kind', 'tenant').order('created_at');
  // one lookup per member: listUsers fails for everyone when a single auth row is malformed (seen 9 Dec 2026)
  const emails = new Map(await Promise.all((members || []).map(async (m) => [m.user_id, (await sb.auth.admin.getUserById(m.user_id)).data?.user?.email || ''] as const)));
  const emailOf = (uid: string) => emails.get(uid) || uid;
  return (
    <div>
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-2"><h1>{tenant.name}</h1><span className="pill">{tenant.kind.replace('_', ' ')}</span><span className="pill">{tenant.plan}</span><span className="muted small mono">{tenant.slug}</span>{grant && <><form action={loadSampleAction} className="ml-auto"><input type="hidden" name="tenant_id" value={id} /><SubmitButton className="btn sm" title="Loads the Meridian sample world: 5 customers, 17 suppliers, 38 POs. Only into an empty company.">Load sample data</SubmitButton></form><form action={loadSampleThreadsAction}><input type="hidden" name="tenant_id" value={id} /><SubmitButton className="btn sm" title="Loads the sample order files: conversations with factories, mills, forwarder, lab and each customer function.">Load sample conversations</SubmitButton></form><Link className="btn sm" href={`/app/${tenant.slug}`}>Open workspace →</Link></>}</div>
      {error && <div className="notice crit mt-3">{error}</div>}
      {sent && <div className="notice mt-3">{sent === 'support request' ? 'Support access requested. The owners and managers have been emailed.' : sent === 'agent instructions saved' ? 'Agent instructions saved.' : sent.startsWith('profile ') ? `The company profile is ${sent.slice(8)}; the owners and managers have been emailed.` : `Invite emailed to ${sent}.`}</div>}
      <div className="grid gap-6 mt-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="grid gap-5 min-w-0">
          {netOnly && <div className="card" id="network" style={{ borderColor: net?.approval === 'requested' ? 'var(--warn)' : undefined }}>
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1"><h2>VIA network profile</h2>
              <span className={`pill ${net?.approval === 'approved' ? 'ok' : net?.approval === 'declined' ? 'crit' : 'warn'}`}>{net?.approval === 'requested' ? 'waiting for approval' : net?.approval === 'approved' ? 'approved' : net?.approval === 'declined' ? 'not approved' : 'not sent yet'}</span>
              {net?.status && net.status !== 'none' && <span className="pill">{net.status}</span>}</div>
            <p className="muted small mt-2">This company joined the network directly. It can publish only after you approve its profile. Publishing then screens it against the sanctions and forced labour lists on app.getvia.xyz.</p>
            {net?.approval_requested_at && <p className="small mt-2">Sent by {net.approval_requested_by_name || 'the company'} · {when(net.approval_requested_at)}</p>}
            {net?.approval_decided_at && <p className="small mt-1 muted">Decided by {net.approval_decided_by} · {when(net.approval_decided_at)}{net.approval_note ? ` · ${net.approval_note}` : ''}</p>}
            {Object.keys(nd).length ? <div className="grid gap-1 small mt-3">
              <div style={{ fontSize: 15 }}><b>{nd.name}</b>{nd.trading_name ? <span className="muted"> ({nd.trading_name})</span> : null}{nd.type ? <span className="pill ml-2">{String(nd.type).replace('_', ' ')}</span> : null}</div>
              {nd.about && <p style={{ whiteSpace: 'pre-wrap' }}>{nd.about}</p>}
              {([['Facilities', (nd.facilities || []).map((f) => [f.name, f.city, f.country].filter(Boolean).join(', ')).join(' · ')], ['Categories', (nd.categories || []).join(', ')], ['Processes', (nd.processes || []).join(', ')], ['Materials', (nd.materials || []).join(', ')], ['Certificates (as stated)', (nd.certifications || []).map((c) => CERT_NAMES[c.code] + (c.valid_until ? ` (${c.valid_until})` : '')).join(', ')], ['Minimums', [nd.moq_per_style && `${nd.moq_per_style} per style`, nd.moq_per_colour && `${nd.moq_per_colour} per colour`].filter(Boolean).join(', ')], ['Website', nd.website || ''], ['Markets', (nd.markets || []).join(', ')], ['Wants', nd.wants?.note || '']] as [string, string][]).filter(([, v]) => v).map(([k, v]) => <div key={k} className="grid gap-2 sm:grid-cols-[170px_1fr]"><span className="muted">{k}</span><span>{v}</span></div>)}
              {net?.read_meta && <div className="muted mt-1">Drafted by its agent from {net.read_meta.sources.join(', ')} · {when(net.read_meta.at)}</div>}
            </div> : <p className="muted small mt-3">No profile drafted yet.</p>}
            {net && ['requested', 'approved', 'declined'].includes(net.approval) && <div className="flex flex-wrap items-end gap-2 mt-4">
              {net.approval !== 'approved' && <form action={decideNetwork}><input type="hidden" name="tenant_id" value={id} /><input type="hidden" name="decision" value="approved" /><SubmitButton className="btn primary sm">Approve</SubmitButton></form>}
              {net.approval !== 'declined' && <form action={decideNetwork} className="flex flex-wrap items-end gap-2" style={{ flex: '1 1 320px' }}><input type="hidden" name="tenant_id" value={id} /><input type="hidden" name="decision" value="declined" />
                <label className="f" style={{ margin: 0, flex: '1 1 240px' }}><span>Reason the company will see</span><input className="input sm" name="note" maxLength={500} required placeholder="e.g. We could not confirm the factory address. Add your Open Supply Hub ID." /></label>
                <SubmitButton className="btn sm red">{net.approval === 'approved' ? 'Withdraw approval' : 'Decline'}</SubmitButton></form>}
            </div>}
          </div>}
          <div className="card">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1"><h2>Merch Watch</h2>{watchSig?.health ? <span className={`pill ${watchSig.health === 'act' ? 'crit' : watchSig.health === 'watch' ? 'warn' : 'ok'}`}>{watchSig.health === 'good' ? 'fine' : watchSig.health}</span> : <span className="pill">not checked</span>}<Link className="btn sm ml-auto" href="/admin/watch">Open Merch Watch</Link></div>
            {watchSig?.summary && <p className="small mt-2">{watchSig.summary}</p>}
            {(watchLive || []).length ? <ul className="small mt-2">{(watchLive || []).map((f) => <li key={f.id}><span className={`pill ${f.severity === 'act' ? 'crit' : 'warn'}`}>{f.severity}</span> {f.title}{f.status === 'acknowledged' ? ' (acknowledged)' : ''}</li>)}</ul> : <p className="muted small mt-2">Nothing raised.</p>}
          </div>
          <div className="card" style={{ borderColor: grant ? 'var(--accent)' : undefined }}>
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1"><h2>{t('admin.support')}</h2>{grant ? <span className="pill ok">until {when(grant.expires_at)}</span> : pending ? <span className="pill warn">requested {when(pending.requested_at)}</span> : <span className="pill">no access</span>}</div>
            <p className="muted small mt-2">{grant ? t('admin.supportActive', { who: grant.decided_by_name || 'the company', when: when(grant.expires_at) }) : pending ? t('admin.supportPending') : t('admin.supportNone')}</p>
            {grant && <p className="small mt-2">Reason: {grant.reason}{grant.opened_at ? ` · first opened ${when(grant.opened_at)}` : ' · not opened yet'}</p>}
            {pending && <p className="small mt-2">Reason: {pending.reason}</p>}
            <div className="mt-3 flex flex-wrap items-end gap-2">
              {!grant && !pending && <form action={requestSupport} className="flex flex-wrap items-end gap-2 w-full"><input type="hidden" name="tenant_id" value={id} /><label className="f" style={{ margin: 0, flex: '1 1 260px', minWidth: 0 }}><span>{t('admin.reason')}</span><input className="input" name="reason" required minLength={8} maxLength={300} placeholder="e.g. Set up the order import with you on Thursday" /></label><SubmitButton className="btn primary sm">{t('admin.request')}</SubmitButton></form>}
              {(grant || pending) && <form action={endSupport}><input type="hidden" name="tenant_id" value={id} /><input type="hidden" name="id" value={(grant || pending)!.id} /><SubmitButton className="btn sm">{grant ? t('admin.end') : 'Withdraw request'}</SubmitButton></form>}
            </div>
            {!!history.length && <details className="mt-3 small"><summary className="muted">History</summary><ul className="mt-2 grid gap-1">{history.map((h) => <li key={h.id} className="muted">{when(h.requested_at)} · {h.status}{h.expires_at ? ` until ${when(h.expires_at)}` : ''}{h.decided_by_name ? ` · ${h.decided_by_name}` : ''} · {h.reason}</li>)}</ul></details>}
          </div>
          {grant && <InboundSim slug={tenant.slug} live={!!process.env.ANTHROPIC_API_KEY} parties={(customersAll || []).map((p) => ({ id: p.id, name: p.name, kind: p.kind }))} labels={{ title: 'Test: inject an inbound message', sub: 'VIA staff only. Runs the inbound pipeline on a pasted message as if it had arrived on a channel: logged, linked to the party and PO, dates captured, reply queued for the company.', from: 'From (name)', party: 'Customer or supplier', channel: 'Channel', subject: 'Subject', text: 'Message', run: 'Run the pipeline', result: 'Result', openQueue: 'Open the company queue', thinking: 'Working...' }} />}
          <div className="card tw cq" style={{ padding: 0 }}><div className="p-4 pb-2"><h2>{t('admin.members')}</h2></div>
            <table className="t stack"><thead><tr><th>Email</th><th>{t('admin.name')}</th><th>{t('admin.role')}</th><th>{t('admin.scope')}</th></tr></thead><tbody>
              {(members || []).map((m) => { const sc = ((m.scopes as { parties?: string[] })?.parties) || []; return (<tr key={m.id}><td>{emailOf(m.user_id)}<div className="muted small">{new Date(m.created_at).toLocaleDateString('en-GB')}</div></td><td data-l={t('admin.name')}>{m.display_name}</td><td data-l={t('admin.role')}><span className="pill">{t(`roles.${m.role}`)}</span></td><td>
                <form action={setMemberScope} className="grid gap-1" style={{ minWidth: 220 }}><input type="hidden" name="tenant_id" value={id} /><input type="hidden" name="id" value={m.id} />
                  <input className="input sm" name="title" defaultValue={m.title || ''} placeholder={t('admin.jobTitle')} />
                  <div className="flex gap-3 small"><label className="flex items-center gap-1"><input type="checkbox" name="tracks" value="production" defaultChecked={(m.tracks || ['production']).includes('production')} />Production</label><label className="flex items-center gap-1"><input type="checkbox" name="tracks" value="development" defaultChecked={(m.tracks || []).includes('development')} disabled={!(tenant.settings as { tracks?: { development?: boolean } })?.tracks?.development} />Development</label></div>
                  {grant ? <select className="input sm" name="parties" multiple defaultValue={sc} size={Math.min(5, Math.max(2, (customers || []).length))} title={t('admin.scopeHint')}>{(customers || []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select> : <span className="muted small">{sc.length ? `${sc.length} customers (names need support access)` : t('admin.allCustomers')}</span>}
                  <div className="flex items-center gap-2"><SubmitButton className="btn sm">{t('admin.saveScope')}</SubmitButton><span className="muted small">{sc.length ? '' : t('admin.allCustomers')}</span></div>
                </form></td></tr>); })}
              {!members?.length && <tr><td colSpan={4} className="muted">{t('common.none')}</td></tr>}
            </tbody></table></div>
          <div className="card tw cq" style={{ padding: 0 }}><div className="p-4 pb-2"><h2>{t('admin.pending')}</h2></div>
            <table className="t stack"><thead><tr><th>Email</th><th>{t('admin.role')}</th><th>Sent</th><th>Expires</th><th></th></tr></thead><tbody>
              {(invites || []).map((i) => <tr key={i.id}><td>{i.email}<div className="muted small">{i.display_name}</div></td><td data-l={t('admin.role')}><span className="pill">{t(`roles.${i.role}`)}</span></td><td className="muted whitespace-nowrap" data-l="Sent">{new Date(i.created_at).toLocaleDateString('en-GB')}</td><td className="muted whitespace-nowrap" data-l="Expires">{new Date(i.expires_at).toLocaleDateString('en-GB')}</td><td className="text-right"><form action={resendInvite}><input type="hidden" name="id" value={i.id} /><SubmitButton className="btn sm">Resend</SubmitButton></form></td></tr>)}
              {!invites?.length && <tr><td colSpan={5} className="muted">{t('common.none')}</td></tr>}
            </tbody></table></div>
          <div className="card">
            <div className="flex items-baseline gap-3"><h2>Tracks</h2></div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 mt-3 small"><b>Development</b>{(tenant.settings as { tracks?: { development?: boolean } })?.tracks?.development ? <span className="pill ok">on</span> : <span className="pill">off</span>}
              <span className="muted" style={{ flex: '1 1 320px' }}>Briefs, tech packs, materials and sample rounds before a PO exists, as a second track beside production. Every company starts with both; its owner and managers decide in Settings, Team, who works in one or both.</span>
              <form action={setDevelopmentTrack} className="ml-auto"><input type="hidden" name="tenant_id" value={id} /><input type="hidden" name="on" value={(tenant.settings as { tracks?: { development?: boolean } })?.tracks?.development ? '0' : '1'} /><SubmitButton className="btn sm">{(tenant.settings as { tracks?: { development?: boolean } })?.tracks?.development ? 'Switch off' : 'Switch on'}</SubmitButton></form></div>
          </div>
          <div className="card">
            <div className="flex items-baseline gap-3"><h2>Add-ons</h2></div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 mt-3 small"><b>ESG &amp; compliance</b>{(tenant.settings as { addons?: { esg?: boolean } })?.addons?.esg ? <span className="pill ok">on</span> : <span className="pill">off</span>}
              <span className="muted" style={{ flex: '1 1 320px' }}>Lender, fund, customer and certifier requirements turned into dated tasks, reminders, evidence and reports.</span>
              {addonReq && <span className="pill warn">requested</span>}
              <form action={setAddon} className="ml-auto"><input type="hidden" name="tenant_id" value={id} /><input type="hidden" name="addon" value="esg" /><input type="hidden" name="on" value={(tenant.settings as { addons?: { esg?: boolean } })?.addons?.esg ? '0' : '1'} /><SubmitButton className="btn sm">{(tenant.settings as { addons?: { esg?: boolean } })?.addons?.esg ? 'Switch off' : 'Switch on'}</SubmitButton></form></div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 mt-3 small"><b>Brief to tech pack</b>{(tenant.settings as { addons?: { brief_tech_pack?: boolean } })?.addons?.brief_tech_pack ? <span className="pill ok">on</span> : <span className="pill">off</span>}
              <span className="muted" style={{ flex: '1 1 320px' }}>A customer&apos;s rough brief or sketch developed into a proposed tech pack with proposals for the customer to confirm. Uses the main model; billed on the &quot;develop&quot; usage feature.</span>
              <form action={setAddon} className="ml-auto"><input type="hidden" name="tenant_id" value={id} /><input type="hidden" name="addon" value="brief_tech_pack" /><input type="hidden" name="on" value={(tenant.settings as { addons?: { brief_tech_pack?: boolean } })?.addons?.brief_tech_pack ? '0' : '1'} /><SubmitButton className="btn sm">{(tenant.settings as { addons?: { brief_tech_pack?: boolean } })?.addons?.brief_tech_pack ? 'Switch off' : 'Switch on'}</SubmitButton></form></div>
            {addonReq && <div className="notice warn small mt-3"><b>Requested by {addonReq.requested_by_name} · {when(addonReq.requested_at)}</b>{addonReq.note && <div className="mt-1">{addonReq.note}</div>}
              <form action={declineAddon} className="flex flex-wrap gap-2 mt-2 items-center"><input type="hidden" name="tenant_id" value={id} /><input type="hidden" name="id" value={addonReq.id} /><input className="input sm" name="note" placeholder="Reason (sent to them)" maxLength={500} style={{ maxWidth: 320 }} /><SubmitButton className="btn sm">Decline</SubmitButton><span className="muted">or Switch on above</span></form></div>}
          </div>
          <div className="card">
            <div className="flex items-baseline gap-3"><h2>Features</h2></div>
            {!FEATURES.length && <p className="muted small mt-2">No switchable features yet. An enhancement for some companies only is added to the feature list in the code, then switched on here per company.</p>}
            {FEATURES.map((f) => { const on = !!(tenant.settings as { features?: Record<string, boolean> })?.features?.[f.key]; return (
              <div key={f.key} className="flex flex-wrap items-center gap-x-3 gap-y-2 mt-3 small"><b>{f.name}</b>{on ? <span className="pill ok">on</span> : <span className="pill">off</span>}<span className="muted" style={{ flex: '1 1 320px' }}>{f.description}</span>
                <form action={setFeature} className="ml-auto"><input type="hidden" name="tenant_id" value={id} /><input type="hidden" name="feature" value={f.key} /><input type="hidden" name="on" value={on ? '0' : '1'} /><SubmitButton className="btn sm">{on ? 'Switch off' : 'Switch on'}</SubmitButton></form></div>
            ); })}
          </div>
          <div className="card"><h2>Company logo</h2>
            <p className="muted small mt-2">Shown in the workspace header and on the company&apos;s pages. PNG, JPEG or WebP, up to 2 MB; a square image looks best. An owner sets it in Settings; VIA Labs can set it here while the company has no owner yet or has granted support access.</p>
            <div className="flex items-center gap-4 mt-3 flex-wrap">
              {tenant.logo_path ? <span className="p-2" style={{ border: '1px solid var(--line)', borderRadius: 8, background: 'var(--surface)' }}><CompanyLogo path={tenant.logo_path} name={tenant.name} h={48} /></span> : <span className="muted small">No logo yet.</span>}
              <form action={setLogo} className="flex items-center gap-2 flex-wrap"><input type="hidden" name="tenant_id" value={id} /><input type="file" name="file" accept="image/png,image/jpeg,image/webp" required style={{ maxWidth: 260 }} /><SubmitButton className="btn sm">Upload</SubmitButton></form>
              {tenant.logo_path && <form action={setLogo}><input type="hidden" name="tenant_id" value={id} /><input type="hidden" name="remove" value="1" /><SubmitButton className="btn sm red">Remove</SubmitButton></form>}
            </div>
          </div>
          {grant && <div className="card"><h2>Agent: name and company instructions</h2>
            <p className="muted small mt-2">What is specific to this company: who they are, how they want their agent to write and work. It is added after the platform rules, which are the same for every company and live in code, and it cannot change autonomy levels or caps. Never put another company&apos;s detail here, and no prices, bank details or personal data. An owner can edit the same text on the agent&apos;s page; every change is on the company&apos;s ledger.</p>
            {(companyAgents || []).map((a) => <form key={a.id} action={setSoul} className="grid gap-2 mt-3"><input type="hidden" name="tenant_id" value={id} /><input type="hidden" name="id" value={a.id} />
              <label className="f" style={{ margin: 0 }}><span>Name ({a.track}). The one agent this company&apos;s people talk to; no two companies share a name.</span><input className="input" name="name" required minLength={2} maxLength={24} defaultValue={a.name} style={{ maxWidth: 260 }} /></label>
              <label className="f" style={{ margin: 0 }}><span>How this company wants {a.name} to work</span><textarea className="input" name="soul" rows={6} maxLength={2000} defaultValue={a.soul || ''} placeholder="e.g. A knitwear buying office in Hong Kong. Keep messages to factories short and direct; always put the PO and style in the first line." /></label>
              <div><SubmitButton className="btn sm">Save</SubmitButton></div></form>)}
            {!companyAgents?.length && <p className="muted small mt-3">No company agent yet.</p>}
          </div>}
          <div className="card tw cq" style={{ padding: 0 }}><div className="p-4 pb-2"><h2>Autonomy by stream</h2></div>
            <table className="t"><thead><tr><th>Stream</th><th>Level</th><th>Cap</th></tr></thead><tbody>
              {(gates || []).map((g) => <tr key={g.stream}><td>{g.stream}</td><td><span className={`pill ${g.level >= 2 ? 'ok' : g.level === 0 ? '' : 'warn'}`}>L{g.level}</span></td><td className="muted">{g.locked !== null ? `capped at L${g.locked}` : ''}</td></tr>)}
            </tbody></table></div>
          {grant && <div className="card tw cq" style={{ padding: 0 }}><div className="p-4 pb-2"><h2>Ledger (latest 20)</h2></div>
            <table className="t stack"><thead><tr><th>When</th><th>Who</th><th>What</th><th>Gate</th></tr></thead><tbody>
              {(ledger || []).map((r) => <tr key={r.id}><td className="muted mono">{new Date(r.at).toLocaleString('en-GB')}</td><td data-l="Who">{r.actor}</td><td>{r.what}</td><td data-l="Gate"><span className="pill warn">{r.gate}</span></td></tr>)}
            </tbody></table></div>}
        </div>
        <form action={inviteMember} className="card self-start order-first lg:order-none lg:sticky lg:top-4">
          <h2>{t('admin.invite')}</h2>
          <input type="hidden" name="tenant_id" value={id} />
          <label className="f mt-3"><span>Email</span><input className="input" name="email" type="email" required /></label>
          <label className="f"><span>{t('admin.name')}</span><input className="input" name="display_name" /></label>
          <label className="f"><span>{t('admin.role')}</span><select className="input" name="role" defaultValue="merchandiser">{ROLES.map((r) => <option key={r} value={r}>{t(`roles.${r}`)}</option>)}</select></label>
          <SubmitButton className="btn primary">{t('admin.send')}</SubmitButton>
        </form>
      </div>
    </div>
  );
}
