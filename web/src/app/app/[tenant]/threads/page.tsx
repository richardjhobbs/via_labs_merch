// Conversations: every thread with customers and suppliers, newest first, scoped to the person.
import { channelLabel } from '@/lib/channel-label';
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { requireTenant, scopeOf } from '@/lib/tenant';
import { supabaseServer } from '@/lib/supabase/server';
import { RowLink } from '@/components/row-link';
import { trackFor, inboxView } from '@/lib/tracks';
import { moveThread } from '../styles/actions';
import { SubmitButton } from '@/components/submit-button';

export default async function Threads({ params, searchParams }: { params: Promise<{ tenant: string }>; searchParams: Promise<{ side?: string; view?: string }> }) {
  const { tenant: slug } = await params; const q = await searchParams;
  const { tenant, membership } = await requireTenant(slug);
  const scope = scopeOf(membership);
  const t = await getTranslations('threads');
  const sb = await supabaseServer();
  const { tracks } = await trackFor(sb, slug, tenant.id, membership);
  const { view, shown: onTracks } = inboxView(q.view, tracks), both = tracks.length > 1;
  const tl = await getTranslations('nav.track');
  const canMove = !['viewer'].includes(membership.role) && membership.id !== 'admin';
  const [{ data: threads }, { data: lastMsgs }, { data: drafts }] = await Promise.all([
    sb.from('threads').select('id, subject, kind, track, track_unsure, last_message_at, summary, party_id, order_id, style_id, parties(name, kind), orders(po, customer_id), styles(id, code, customer_id)').eq('tenant_id', tenant.id).in('track', onTracks).order('last_message_at', { ascending: false }).limit(200),
    sb.from('messages').select('thread_id, direction, sender_name, text, text_en, received_at, processed_at').eq('tenant_id', tenant.id).order('received_at', { ascending: false }).limit(600),
    sb.from('drafts').select('seq, title, source_message_id, party_id, order_id').eq('tenant_id', tenant.id).in('status', ['queued', 'escalated']),
  ]);
  const CUSTOMER = ['brand', 'retailer', 'store', 'buying_office', 'trading'];
  const lastOf = new Map<string, NonNullable<typeof lastMsgs>[number]>(); const countOf = new Map<string, number>();
  for (const m of lastMsgs || []) { if (!m.thread_id) continue; if (!lastOf.has(m.thread_id)) lastOf.set(m.thread_id, m); countOf.set(m.thread_id, (countOf.get(m.thread_id) || 0) + 1); }
  let rows = (threads || []).filter((th) => { const o = th.orders as unknown as { customer_id: string } | null, st = th.styles as unknown as { customer_id: string } | null; return !scope || (th.party_id && scope.includes(th.party_id)) || (o?.customer_id && scope.includes(o.customer_id)) || (st?.customer_id && scope.includes(st.customer_id)); });
  const side = q.side === 'customers' ? 'customers' : q.side === 'suppliers' ? 'suppliers' : 'all';
  if (side !== 'all') rows = rows.filter((th) => { const k = (th.parties as unknown as { kind: string } | null)?.kind || ''; return side === 'customers' ? CUSTOMER.includes(k) : !CUSTOMER.includes(k); });
  const waiting = (th: (typeof rows)[number]) => (drafts || []).find((d) => d.order_id === th.order_id && d.party_id === th.party_id);
  return (
    <div className="max-w-6xl">
      <h1>{t('title')}</h1>
      <p className="muted mt-1" style={{ maxWidth: '70ch' }}>{t('sub')}</p>
      <div className="flex gap-2 mt-4 flex-wrap">{(['all', 'customers', 'suppliers'] as const).map((s) => <Link key={s} className={`btn sm ${side === s ? 'primary' : ''}`} href={`/app/${slug}/threads?${new URLSearchParams({ ...(s === 'all' ? {} : { side: s }), ...(view === 'all' || !both ? {} : { view }) })}`}>{t(`side.${s}`)}</Link>)}</div>
      {both && <div className="flex gap-2 mt-2 flex-wrap">{(['all', 'development', 'production'] as const).map((v) => <Link key={v} className={`btn sm ${view === v ? 'primary' : ''}`} href={`/app/${slug}/threads?${new URLSearchParams({ ...(side === 'all' ? {} : { side }), ...(v === 'all' ? {} : { view: v }) })}`}>{v === 'all' ? t('viewAll') : tl(v)}</Link>)}</div>}
      <div className="card tw mt-4" style={{ padding: 0 }}>
        <table className="t stack"><thead><tr><th>{t('party')}</th><th>{onTracks.length > 1 ? t('poOrStyle') : onTracks[0] === 'development' ? t('style') : t('po')}</th><th>{t('subject')}</th><th>{t('last')}</th><th></th></tr></thead><tbody>
          {rows.map((th) => { const p = th.parties as unknown as { name: string; kind: string } | null, o = th.orders as unknown as { po: string } | null, st = th.styles as unknown as { id: string; code: string } | null, last = lastOf.get(th.id); return (
            <RowLink key={th.id} href={`/app/${slug}/threads/${th.id}`}>
              <td><Link href={`/app/${slug}/threads/${th.id}`} className="font-medium">{p?.name || '—'}</Link><div className="muted small">{CUSTOMER.includes(p?.kind || '') ? t('customer') : t(`kind.${p?.kind || 'other'}`, { default: p?.kind || '' })}{th.kind ? ` · ${channelLabel(th.kind)}` : ''}</div></td>
              <td data-l={o?.po || st ? t('po') : undefined}>{last?.direction === 'in' && !last.processed_at ? <span className="pill" style={{ marginRight: 6 }}>{t('reading')}</span> : both && !th.track_unsure && <span className={`pill ${th.track === 'development' ? 'agent' : ''}`} style={{ marginRight: 6 }}>{tl((th.track || 'production') as 'development' | 'production')}</span>}{th.track_unsure && !(last?.direction === 'in' && !last.processed_at) && <div className="mb-1"><span className="pill warn">{t('unsure')}</span>{canMove && <span className="flex gap-1 mt-1">{(['development', 'production'] as const).map((k) => <form key={k} action={moveThread}><input type="hidden" name="tenant" value={slug} /><input type="hidden" name="id" value={th.id} /><input type="hidden" name="track" value={k} /><input type="hidden" name="back" value={`/app/${slug}/threads`} /><SubmitButton className="btn sm">{tl(k)}</SubmitButton></form>)}</span>}</div>}{o?.po && <Link className="mono small" href={`/app/${slug}/orders/${encodeURIComponent(o.po)}`}>{o.po}</Link>}{!o?.po && st && <Link className="small" href={`/app/${slug}/styles/${st.id}`}>{st.code}</Link>}</td>
              <td className="small">{th.subject || t('conversation')}<div className="muted">{countOf.get(th.id) || 0} {t('messages')}</div></td>
              <td className="small" style={{ maxWidth: 420 }}>{last && <><span className="muted">{last.direction === 'in' ? '← ' : '→ '}{last.sender_name} · {new Date(last.received_at).toLocaleDateString('en-GB', { timeZone: tenant.tz, day: '2-digit', month: 'short' })}</span><div>{(last.text_en || last.text).slice(0, 110)}{(last.text_en || last.text).length > 110 ? '…' : ''}</div></>}</td>
              <td className="small">{(() => { const w = waiting(th); return w ? <><span className="pill warn">{t('replyWaiting')}</span><div className="muted mt-1"><span className="mono">Q-{w.seq}</span> {w.title}</div></> : last?.direction === 'out' ? <span className="pill ok">{t('ours')}</span> : last?.direction === 'in' ? <span className="pill">{t('theirs')}</span> : null; })()}</td>
            </RowLink>); })}
          {!rows.length && <tr><td colSpan={5} className="muted">{t('none')}</td></tr>}
        </tbody></table>
      </div>
    </div>
  );
}
