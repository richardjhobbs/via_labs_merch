// A PO with no factory yet (the company is the vendor and places the work itself): the agent's proposal with its
// reasons, and a person places the order with that factory or another one on file (placeWithFactory).
import { SubmitButton } from '@/components/submit-button';
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { supabaseServer } from '@/lib/supabase/server';
import { placeWithFactory } from '@/app/app/[tenant]/orders/actions';
import type { FactoryProposal } from '@/lib/path-draft';

export async function FactoryCard({ slug, tenantId, orderId, proposal, canPlace }: { slug: string; tenantId: string; orderId: string; proposal: FactoryProposal | null; canPlace: boolean }) {
  const t = await getTranslations('orders');
  const sb = await supabaseServer();
  const { data: fs } = await sb.from('parties').select('id, name, city, country').eq('tenant_id', tenantId).eq('kind', 'factory').is('archived_at', null).order('name');
  const list = fs || [];
  const def = proposal?.party_id && list.some((f) => f.id === proposal.party_id) ? proposal.party_id : list[0]?.id || '';
  return (
    <div className="card small" style={{ borderColor: 'var(--warn-line)' }}>
      <h3>{t('factoryTitle')}</h3>
      <p className="muted mt-1">{t('factoryNone')}</p>
      {proposal?.party_id && <div className="mt-2">
        <div className="flex items-center gap-2 flex-wrap"><span className="pill agent">{proposal.by}</span><span>{t('factoryProposes', { agent: proposal.by, factory: proposal.name || '' })}</span></div>
        <ul className="mt-2 grid gap-1" style={{ paddingLeft: 18 }}>{proposal.reasons.map((r, i) => <li key={i}>{r}</li>)}</ul>
      </div>}
      {!proposal?.party_id && proposal?.reasons?.[0] && <p className="mt-2">{proposal.reasons[0]}</p>}
      {list.length === 0 && <p className="mt-2"><Link className="btn sm" href={`/app/${slug}/parties/document`}>{t('factoryAdd')}</Link></p>}
      {canPlace && list.length > 0 && <form action={placeWithFactory} className="mt-3 grid gap-2">
        <input type="hidden" name="tenant" value={slug} /><input type="hidden" name="order_id" value={orderId} />
        <select name="factory_id" className="input" defaultValue={def}>{list.map((f) => <option key={f.id} value={f.id}>{f.name}{f.city ? ` · ${f.city}` : ''}{f.id === proposal?.party_id ? ` (${t('factoryProposed')})` : ''}</option>)}</select>
        <SubmitButton className="btn primary sm">{t('factoryPlace')}</SubmitButton>
        <p className="muted">{t('factoryPlaceNote')}</p>
      </form>}
    </div>
  );
}
