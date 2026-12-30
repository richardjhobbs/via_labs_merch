import { requireAdmin } from '@/lib/tenant';
import Link from 'next/link';
import { approvalQueue } from '@/lib/network/profile-db';
import { getTranslations } from 'next-intl/server';
import { supabaseAdmin } from '@/lib/supabase/server';
import { createTenant } from './actions';
import { waitingRequests, waitedFor } from '@/lib/access-requests';
import { SubmitButton } from '@/components/submit-button';

const KINDS = ['buying_office', 'brand', 'factory', 'trading', 'retailer'];

const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);

export default async function AdminHome({ searchParams }: { searchParams: Promise<{ error?: string; from?: string }> }) {
  await requireAdmin();   // the layout checks too, but a page can be asked for without its layout
  const t = await getTranslations();
  const { error, from } = await searchParams;
  const sb = supabaseAdmin();
  // ?from=<access request id>: prefill the form from the request; createTenant then marks it provisioned.
  const { data: req } = /^[0-9a-f-]{36}$/i.test(from || '') ? await sb.from('access_requests').select('id, company, kind, name, email').eq('id', from!).maybeSingle() : { data: null };
  const pre = req ? { name: req.company, slug: slugify(req.company), kind: req.kind || 'buying_office', email: req.email } : null;
  const { data: tenants } = await sb.from('tenants').select('id, slug, name, kind, plan, created_at, memberships(count), invites(count)').order('created_at', { ascending: false });
  const requests = await waitingRequests();
  const waiting = await approvalQueue();
  const { data: waitingT } = waiting.length ? await sb.from('tenants').select('id, name').in('id', waiting.map((w) => w.tenant_id)) : { data: [] as { id: string; name: string }[] };
  const { data: addonReqs } = await sb.from('addon_requests').select('id, tenant_id, requested_by_name, requested_at, tenants(name)').eq('status', 'requested').order('requested_at');
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div className="min-w-0">
        <h1>{t('admin.tenants')}</h1>
        {requests.map((r) => <Link key={r.id} href="/admin/requests" className="notice warn block mt-3"><b>{r.company}</b> is waiting for approval: {r.name}, for {waitedFor(r.created_at)}</Link>)}
        {(waitingT || []).map((w) => <Link key={w.id} href={`/admin/tenants/${w.id}#network`} className="notice warn block mt-3">VIA network profile to approve: {w.name}</Link>)}
        {(addonReqs || []).map((r) => <Link key={r.id} href={`/admin/tenants/${r.tenant_id}`} className="notice warn block mt-3">ESG &amp; compliance requested by {r.requested_by_name} at {(r.tenants as unknown as { name: string } | null)?.name} · {new Date(r.requested_at).toLocaleDateString('en-GB')}</Link>)}
        <div className="card mt-4 tw cq" style={{ padding: 0 }}>
          <table className="t stack"><thead><tr><th>{t('admin.name')}</th><th>{t('admin.kind')}</th><th>{t('admin.plan')}</th><th>{t('admin.members')}</th><th>{t('admin.pending')}</th><th>{t('admin.created')}</th></tr></thead>
            <tbody>{(tenants || []).map((x) => (
              <tr key={x.id}><td><Link href={`/admin/tenants/${x.id}`}><b>{x.name}</b></Link><div className="muted mono">{x.slug}</div></td><td data-l={t('admin.kind')}>{t(`landing.kinds.${x.kind}` as never)}</td><td data-l={t('admin.plan')}>{x.plan}</td><td data-l={t('admin.members')}>{(x.memberships as unknown as { count: number }[])[0]?.count ?? 0}</td><td data-l={t('admin.pending')}>{(x.invites as unknown as { count: number }[])[0]?.count ?? 0}</td><td className="muted" data-l={t('admin.created')}>{new Date(x.created_at).toLocaleDateString('en-GB')}</td></tr>
            ))}{!tenants?.length && <tr><td colSpan={6} className="muted">{t('common.none')}</td></tr>}</tbody></table>
        </div>
      </div>
      <form action={createTenant} className="card self-start min-w-0 lg:sticky lg:top-4">
        <h2>{t('admin.newTenant')}</h2>
        {error && <div className="notice crit mt-2">{error}</div>}
        {pre && req && <div className="notice mt-2">{t('admin.fromRequest', { name: req.name, company: req.company })}</div>}
        {pre && <input type="hidden" name="request_id" value={req!.id} />}
        <label className="f mt-3"><span>{t('admin.name')}</span><input className="input" name="name" required defaultValue={pre?.name} /></label>
        <label className="f"><span>{t('admin.slug')}</span><input className="input mono" name="slug" pattern="[a-z0-9-]{3,40}" required placeholder="meridian" defaultValue={pre?.slug} /></label>
        <label className="f"><span>{t('admin.kind')}</span><select className="input" name="kind" defaultValue={pre?.kind}>{KINDS.map((k) => <option key={k} value={k}>{t(`landing.kinds.${k}` as never)}</option>)}</select></label>
        <label className="f"><span>{t('admin.plan')}</span><select className="input" name="plan"><option value="retainer">Retainer</option><option value="trial">Trial</option><option value="per_user">Per user</option></select></label>
        <div className="grid grid-cols-2 gap-3"><label className="f"><span>Locale</span><select className="input" name="locale"><option value="en">en</option><option value="de">de</option><option value="bn">bn</option><option value="zh">zh</option><option value="vi">vi</option><option value="es">es</option><option value="ja">ja</option></select></label><label className="f"><span>Timezone</span><input className="input" name="tz" defaultValue="Asia/Hong_Kong" /></label></div>
        <label className="f"><span>Agent name (the owner can change it; no two companies share one)</span><input className="input" name="agent_name" required minLength={2} maxLength={24} placeholder="e.g. Nova" /></label>
        <label className="f"><span>Owner email (invited)</span><input className="input" name="owner_email" type="email" required defaultValue={pre?.email} /></label>
        <SubmitButton className="btn primary">{t('common.save')}</SubmitButton>
      </form>
    </div>
  );
}
