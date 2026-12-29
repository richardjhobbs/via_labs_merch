// One conversation: the chain, the agent's "where we are", and any draft waiting on it.
import { channelLabel } from '@/lib/channel-label';
import { languageName } from '@/lib/countries';
import { SubmitButton } from '@/components/submit-button';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { requireTenant, viewerOf } from '@/lib/tenant';
import { seesDraft } from '@/lib/draft-scope';
import { trackFor } from '@/lib/tracks';
import { supabaseServer } from '@/lib/supabase/server';
import { threadSummary } from '@/lib/threads';
import { Chain } from '@/components/chain';
import { refreshThreadSummary } from '../actions';
import { PendingDraftCard } from '@/components/pending-draft';
import { moveThread } from '../../styles/actions';
import { fileAttachment } from '../attachment-actions';
import { HeldFiles } from '@/components/held-files';

export default async function Thread({ params }: { params: Promise<{ tenant: string; id: string }> }) {
  const { tenant: slug, id } = await params;
  const ctx = await requireTenant(slug), { tenant, membership } = ctx, viewer = viewerOf(ctx);
  const [t, locale] = await Promise.all([getTranslations('threads'), getLocale()]);
  const sb = await supabaseServer();
  const { data: th } = await sb.from('threads').select('id, subject, kind, party_id, order_id, style_id, track, track_unsure, parties(name, kind, lang, channel_pref), orders(po, style, description), styles(id, code, name)').eq('tenant_id', tenant.id).eq('id', id).maybeSingle();
  if (!th) notFound();
  const [{ data: msgs }, { data: drafts }, sum, { data: contacts }, { data: atts }, { data: stylesList }] = await Promise.all([
    sb.from('messages').select('id, direction, sender_name, lang, text, text_en, stream, received_at, sent_at, processed_at, raw, contacts(role)').eq('thread_id', id).order('received_at'),
    sb.from('drafts').select('id, seq, title, body, body_en, lang, stream, gate_level, impact, priority, status, waiting_layer, source_message_id, party_id, order_id, assignee_user_id, orders(customer_id), styles(customer_id)').eq('tenant_id', tenant.id).in('status', ['queued', 'escalated']).eq('party_id', th.party_id || '00000000-0000-0000-0000-000000000000'),
    threadSummary(tenant.id, id),
    th.party_id ? sb.from('contacts').select('name, role, email, phone').eq('party_id', th.party_id) : Promise.resolve({ data: [] as { name: string; role: string | null; email: string | null; phone: string | null }[] }),
    sb.from('attachments').select('id, message_id, filename, mime, bytes, record_id, records(style_id)').eq('tenant_id', tenant.id).in('message_id', (await sb.from('messages').select('id').eq('thread_id', id)).data?.map((x) => x.id) || ['00000000-0000-0000-0000-000000000000']),
    sb.from('styles').select('id, code, name, season').eq('tenant_id', tenant.id).neq('status', 'dropped').order('updated_at', { ascending: false }).limit(100),
  ]);
  const p0 = th.parties as unknown as { name: string } | null;
  const canFile = membership.role !== 'viewer' && membership.id !== 'admin';
  // files Google's MCP connection named but did not pass on, not yet added by a person (components/held-files.tsx)
  type HeldRaw = { files_held?: boolean; files_wait?: string; attachments?: { name?: string }[]; gmail?: { view_url?: string | null } };
  const held = canFile && membership.role !== 'partner' ? (msgs || []).flatMap((m) => {
    const r = (m.raw || {}) as HeldRaw;
    const names = r.files_held === false ? (r.attachments || []).map((a) => String(a.name || '')).filter((n) => n && !(atts || []).some((a) => a.message_id === m.id && a.filename === n)) : [];
    return m.direction === 'in' && names.length ? [{ id: m.id as string, names, waiting: r.files_wait === '1' && !m.processed_at, viewUrl: r.gmail?.view_url || null, sender: m.sender_name || p0?.name || '' }] : [];
  }) : [];
  const canMove = canFile && (await trackFor(sb, slug, tenant.id, membership)).tracks.length > 1;
  const p = th.parties as unknown as { name: string; kind: string; lang: string; channel_pref: string | null } | null, o = th.orders as unknown as { po: string; style: string; description: string } | null;
  // drafts that answer a message in this chain, or were raised for this party on this PO
  const open = (drafts || []).filter((d) => seesDraft(d, viewer)).filter((d) => d.order_id === th.order_id || (msgs || []).some((m) => m.id === d.source_message_id));
  const labels = { waiting: t('pendingReply'), approve: t('approve'), hold: t('hold'), reject: t('reject'), impact: t('impact'), english: t('english') };
  return (
    <div className="max-w-5xl">
      <div className="small muted"><Link href={`/app/${slug}/threads`}>{t('title')}</Link> › {p?.name}</div>
      <h1 className="mt-1">{p?.name} <span className="muted" style={{ fontWeight: 400 }}>· {th.subject || t('conversation')}</span></h1>
      <div className="flex gap-2 mt-2 flex-wrap small">
        {o && <Link className="pill" href={`/app/${slug}/orders/${encodeURIComponent(o.po)}`}>PO {o.po} · {o.style}</Link>}
        <span className="pill">{channelLabel(th.kind || p?.channel_pref) || '—'}</span>{p?.lang && <span className="pill">{languageName(p.lang, locale)}</span>}
        {(contacts || []).map((c) => <span key={c.name} className="pill" title={c.email || c.phone || ''}>{c.name}{c.role ? ` · ${c.role}` : ''}</span>)}
      </div>
      <div className="grid gap-6 mt-5 lg:grid-cols-[1fr_320px]">
        <div className="card"><Chain messages={(msgs || []).map((m) => ({ id: m.id, direction: m.direction as 'in' | 'out', sender_name: m.sender_name, role: (m.contacts as unknown as { role: string } | null)?.role || null, lang: m.lang, text: m.text, text_en: m.text_en, stream: m.stream, received_at: m.received_at, sent_at: m.sent_at }))} tz={tenant.tz} labels={{ original: t('original'), awaiting: t('awaitingChannel'), us: t('us') }} />
          {open.map((d) => <div key={d.id} className="grid mt-3"><PendingDraftCard slug={slug} back={`/app/${slug}/threads/${id}`} d={d} labels={labels} tenantId={tenant.id} me={viewer.userId} /></div>)}
          {held.map((h) => <HeldFiles key={h.id} tenant={slug} messageId={h.id} names={h.names} waiting={h.waiting} viewUrl={h.viewUrl} sender={h.sender} />)}
          {!!atts?.length && <div className="mt-4 pt-3" style={{ borderTop: '1px solid var(--line2)' }}><div className="small font-medium">{t('attachments')}</div>
            {atts.map((a) => { const rec = a.records as unknown as { style_id: string | null } | null; return (
              <div key={a.id} className="small flex items-center gap-2 flex-wrap mt-2"><a href={`/api/attachments/file?id=${a.id}`} target="_blank" rel="noopener">{a.filename}</a><span className="muted">{a.bytes ? `${(a.bytes / 1048576).toFixed(1)} MB` : ''}</span>
                {a.record_id && rec?.style_id ? <Link className="pill ok" href={`/app/${slug}/styles/${rec.style_id}/records/${a.record_id}`}>{t('filed')}</Link> : canFile && !!stylesList?.length ? <form action={fileAttachment} className="flex gap-1 items-center"><input type="hidden" name="tenant" value={slug} /><input type="hidden" name="thread" value={id} /><input type="hidden" name="id" value={a.id} /><select name="style_id" className="input sm" style={{ width: 'auto' }} defaultValue={th.style_id || ''}><option value="">{t('fileTo')}</option>{stylesList.map((st) => <option key={st.id} value={st.id}>{st.code}{st.name ? ` ${st.name}` : ''}{st.season ? ` (${st.season})` : ''}</option>)}</select><SubmitButton className="btn sm">{t('file')}</SubmitButton></form> : null}
              </div>); })}
          </div>}
        </div>
        <div className="grid gap-4" style={{ alignContent: 'start' }}>
          <div className="card" style={{ background: 'var(--accent-soft)' }}>
            <div className="flex items-center gap-2"><span className="small font-medium" style={{ color: 'var(--accent)' }}>{t('whereWeAre')}</span><form action={refreshThreadSummary} className="ml-auto"><input type="hidden" name="tenant" value={slug} /><input type="hidden" name="id" value={id} /><SubmitButton className="btn sm">{t('refresh')}</SubmitButton></form></div>
            <div className="small mt-2" style={{ whiteSpace: 'pre-wrap' }}>{sum.summary || t('noSummaryYet')}</div>
            {sum.at && <div className="muted small mt-2">{new Date(sum.at).toLocaleString('en-GB', { timeZone: tenant.tz, day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}</div>}
          </div>
          {!!open.length && <div className="card"><div className="small font-medium">{t('draftsHere')}</div>{open.map((d) => <div key={d.id} className="small mt-2"><span className="mono muted">Q-{d.seq}</span> {d.title}</div>)}<Link className="btn sm mt-3" href={`/app/${slug}/queue`}>{t('openQueue')}</Link></div>}
          {o && <Link className="btn sm" href={`/app/${slug}/orders/${encodeURIComponent(o.po)}`}>{t('openOrderFile')}</Link>}
          {(() => { const st = th.styles as unknown as { id: string; code: string; name: string | null } | null; return st ? <Link className="btn sm" href={`/app/${slug}/styles/${st.id}`}>{t('openStyle', { code: st.code })}</Link> : null; })()}
          {canMove && th.track_unsure && <form action={moveThread} className="small flex gap-2 items-center flex-wrap"><input type="hidden" name="tenant" value={slug} /><input type="hidden" name="id" value={id} /><input type="hidden" name="track" value={th.track || 'production'} /><span className="pill warn">{t('unsureLong')}</span><SubmitButton className="btn sm">{t('keepOn', { track: t(`track.${th.track || 'production'}`) })}</SubmitButton></form>}
          {canMove && <form action={moveThread} className="small muted flex gap-2 items-center flex-wrap"><input type="hidden" name="tenant" value={slug} /><input type="hidden" name="id" value={id} /><input type="hidden" name="track" value={th.track === 'development' ? 'production' : 'development'} />{t('onTrack', { track: t(`track.${th.track || 'production'}`) })}<SubmitButton className="btn sm">{t('moveTo', { track: t(`track.${th.track === 'development' ? 'production' : 'development'}`) })}</SubmitButton></form>}
        </div>
      </div>
    </div>
  );
}
