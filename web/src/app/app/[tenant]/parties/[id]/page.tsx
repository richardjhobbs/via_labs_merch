import { SubmitButton } from '@/components/submit-button';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { requireTenant } from '@/lib/tenant';
import { supabaseServer, supabaseAdmin } from '@/lib/supabase/server';
import { activityOf, purgeDate } from '@/lib/party-lifecycle';
import { updateParty, removeParty, restoreParty } from '../actions';
import { PartyFields } from '../party-fields';
import { BankSection } from './bank-section';
import { BANK_COLUMNS, type BankRow } from '@/lib/bank';
import { ComplianceCard } from '@/components/compliance-card';
import { PartnerAccess } from '@/components/partner-access';
import { ContactsSection, type ContactRow } from './contacts-section';
import { tenantTracks } from '@/lib/tracks';

export default async function EditParty({ params, searchParams }: { params: Promise<{ tenant: string; id: string }>; searchParams: Promise<{ error?: string; saved?: string }> }) {
  const { tenant: slug, id } = await params; const { error, saved } = await searchParams;
  const { tenant, membership } = await requireTenant(slug);
  if (membership.role === 'viewer') redirect(`/app/${slug}/parties`);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const t = await getTranslations('parties');
  const sb = await supabaseServer();
  const { data: p } = await sb.from('parties').select('id, kind, name, country, city, lang, tier, channel_pref, meta, archived_at, contacts(id, name, role, email, phone, lang, track_default, is_primary, streams)').eq('id', id).eq('tenant_id', tenant.id).maybeSingle();
  if (!p) notFound();
  const canRemove = membership.id !== 'admin' && ['owner', 'manager'].includes(membership.role);
  const [{ data: accounts }, act, { data: tn }] = await Promise.all([
    sb.from('party_bank_accounts').select(BANK_COLUMNS).eq('party_id', id).eq('tenant_id', tenant.id).order('created_at', { ascending: false }),
    canRemove ? activityOf(supabaseAdmin(), tenant.id, id) : Promise.resolve(null),
    sb.from('tenants').select('settings').eq('id', tenant.id).single(),
  ]);
  const tr = await getTranslations('parties.remove');
  const fmt = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { timeZone: tenant.tz, day: 'numeric', month: 'short', year: 'numeric' });
  const contacts = (p.contacts || []) as ContactRow[];
  const dev = tenantTracks((tn as { settings?: unknown } | null)?.settings as never).includes('development');
  return (
    <div className="max-w-xl">
      <Link href={`/app/${slug}/parties`} className="btn sm">← {t('title')}</Link>
      <h1 className="mt-2">{t('editTitle', { name: p.name })}</h1>
      {p.archived_at && <div className="notice warn mt-3">{tr('archivedNote', { date: fmt(p.archived_at), purge: fmt(purgeDate(p.archived_at)) })}</div>}
      {error && <div className="notice crit mt-3">{error}</div>}
      {saved && saved !== 'contact' && <div className="notice mt-3">{t('saved')}</div>}
      <form action={updateParty} className="card mt-4">
        <input type="hidden" name="tenant" value={slug} /><input type="hidden" name="id" value={p.id} />
        <PartyFields defaults={{ name: p.name, kind: p.kind, country: p.country, city: p.city, address: (p.meta as { address?: string })?.address, lang: p.lang, tier: p.tier, channel_pref: p.channel_pref }} noContact />
        <div className="flex gap-2 mt-2"><SubmitButton className="btn primary">{t('save')}</SubmitButton><Link className="btn" href={`/app/${slug}/parties`}>{t('cancel')}</Link></div>
      </form>
      {saved === 'contact' && <div className="notice mt-4">{t('saved')}</div>}
      <ContactsSection slug={slug} partyId={p.id} contacts={contacts} canWrite={membership.role !== 'partner'} dev={dev} />
      <div className="mt-4"><ComplianceCard slug={slug} tenantId={tenant.id} partyId={p.id} /></div>
      <PartnerAccess slug={slug} tenantId={tenant.id} partyId={p.id} kind={p.kind} role={membership.id === 'admin' ? 'viewer' : membership.role} />
      <BankSection slug={slug} partyId={p.id} role={membership.id === 'admin' ? 'viewer' : membership.role} accounts={(accounts || []) as unknown as BankRow[]} />
      {canRemove && act && (
        <div className="card mt-4">
          <h2>{p.archived_at ? tr('restoreTitle') : act.total ? tr('archiveTitle') : tr('deleteTitle')}</h2>
          {p.archived_at ? (
            <form action={restoreParty} className="mt-2"><input type="hidden" name="tenant" value={slug} /><input type="hidden" name="id" value={p.id} />
              <p className="muted small">{tr('restoreHelp')}</p><SubmitButton className="btn mt-2">{tr('restore')}</SubmitButton></form>
          ) : (
            <form action={removeParty} className="mt-2"><input type="hidden" name="tenant" value={slug} /><input type="hidden" name="id" value={p.id} /><input type="hidden" name="mode" value={act.total ? 'archive' : 'delete'} />
              <p className="muted small">{act.total ? tr('archiveHelp', { records: Object.entries(act.by).map(([k, n]) => tr(`kinds.${k}`, { n })).join(', ') }) : tr('deleteHelp')}</p>
              <label className="flex items-center gap-2 mt-2 small"><input type="checkbox" required />{act.total ? tr('confirmArchive', { name: p.name }) : tr('confirmDelete', { name: p.name })}</label>
              <SubmitButton className="btn red mt-2">{act.total ? tr('archive') : tr('delete')}</SubmitButton>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
