// Approval queue: drafts the agents prepared, waiting for a person.
import { SubmitButton } from '@/components/submit-button';
import Link from 'next/link';
import { getLocale, getTranslations } from 'next-intl/server';
import { languageName } from '@/lib/countries';
import { requireTenant, viewerOf } from '@/lib/tenant';
import { seesDraft, type Member } from '@/lib/draft-scope';
import { WaitingPill, BehalfNote } from '@/components/waiting-for';
import { onBehalf, waitingFor } from '@/lib/draft-scope';
import { supabaseServer, supabaseAdmin } from '@/lib/supabase/server';
import { teamMail } from '@/lib/cc-suggest';
import { seesTeam, tenantSettings } from '@/lib/private-members';
import { approveDraft, rejectDraft, saveDraft, setRecipients, answerGoogle } from './actions';
import { agentConfigured } from '@/lib/connectors/google';
import type { GoogleAsk } from '@/lib/connectors/outbound';
import { ccFor, validEmail, type RouteContact } from '@/lib/contact-route';
import { trackFor, inboxView } from '@/lib/tracks';

export default async function Queue({ params, searchParams }: { params: Promise<{ tenant: string }>; searchParams: Promise<{ saved?: string; error?: string; mine?: string; drafted?: string; view?: string }> }) {
  const { tenant: slug } = await params; const q = await searchParams;
  const ctx = await requireTenant(slug), { tenant, membership } = ctx;
  const me = viewerOf(ctx), user = { id: me.userId }; // the person whose view this is (View as included)
  const [t, locale] = await Promise.all([getTranslations('queue'), getLocale()]);
  const sb = await supabaseServer();
  const since = new Date(new Date().setHours(0, 0, 0, 0)).toISOString();
  const { tracks } = await trackFor(sb, slug, tenant.id, membership);
  const { view, shown: onTracks } = inboxView(q.view, tracks), both = tracks.length > 1;
  const tl = await getTranslations('nav.track');
  const [{ data: draftsAll }, { data: decided }, { data: people }, { data: recent }, { data: docRows }, { data: contactRows }] = await Promise.all([
    sb.from('drafts').select('id, seq, track, priority, stream, title, impact, body, body_en, lang, gate_level, status, created_at, written_at, order_id, style_id, party_id, assignee_user_id, waiting_layer, to_addr, cc_addrs, cc_why, contact_id, source_message_id, out:channels!drafts_channel_id_fkey(kind, account, status), files:draft_attachments(id, filename, bytes), orders(po, customer_id), styles(id, code, customer_id), parties(name, short, channel_pref), source:messages!drafts_source_message_id_fkey(sender_name, from_addr, text_en, text, thread_id, raw, channel:channels(kind, account, status))').eq('tenant_id', tenant.id).in('track', onTracks).in('status', ['queued', 'escalated']).order('created_at', { ascending: false }),
    sb.from('drafts').select('id, seq, title, status, decided_at, decision_note, orders(po), styles(code)').eq('tenant_id', tenant.id).in('track', onTracks).in('status', ['approved', 'sent', 'rejected']).gte('decided_at', since).order('decided_at', { ascending: false }).limit(20),
    sb.from('memberships').select('user_id, display_name, role, scopes').eq('tenant_id', tenant.id),
    // messages that arrived after a draft was written, on the same style or PO: the draft may be overtaken
    sb.from('messages').select('order_id, style_id, created_at, sender_name, parties(name)').eq('tenant_id', tenant.id).eq('direction', 'in').gte('created_at', new Date(Date.now() - 14 * 864e5).toISOString()).order('created_at', { ascending: false }).limit(400),
    sb.from('trade_docs').select('draft_id').eq('tenant_id', tenant.id).eq('status', 'submitted').not('draft_id', 'is', null),
    // the people at each company, for choosing who an email goes to and who is copied
    sb.from('contacts').select('id, party_id, name, role, email, is_primary, streams').eq('tenant_id', tenant.id).not('email', 'is', null).limit(3000),
  ]);
  const tr = await getTranslations('queue.recipients');
  // colleagues who can be copied; with a private member list, only yourself
  const hasMail = (draftsAll || []).some((d) => d.to_addr || d.source_message_id);
  const team = hasMail ? await teamMail(supabaseAdmin(), tenant.id) : [];
  const colleagues = seesTeam(membership.role, await tenantSettings(tenant.id), membership.id) ? team : team.filter((m) => m.userId === user.id);
  const peopleOf = (pid: string | null) => ((contactRows || []) as (RouteContact & { party_id: string; role: string | null })[]).filter((c) => c.party_id === pid && validEmail(c.email));
  const docDrafts = new Set((docRows || []).map((r) => r.draft_id as string));
  const newer = (d: { order_id: string | null; style_id: string | null; written_at: string; party_id: string | null }) => (recent || []).find((m) => m.created_at > d.written_at && ((d.order_id && m.order_id === d.order_id) || (!d.order_id && d.style_id && m.style_id === d.style_id)));
  // a merchandiser, QC, compliance or logistics person sees only their own drafts (lib/draft-scope.ts)
  const drafts = (draftsAll || []).filter((d) => seesDraft(d, me));
  // decisions routed to a person by the layers: theirs first, and a filter for just mine
  const members = (people || []) as Member[];
  const wl = { forYou: t('forYou'), forYouAnd: t.raw('forYouAnd') as string, waitingFor: t.raw('waitingFor') as string, managers: t('waitingManagers'), colleague: t('aColleague') };
  // Mine counts what the label calls yours: routed to you, in your view unrouted, or sent up to you as owner or manager
  const isMine = (d: (typeof drafts)[number]) => { const w = waitingFor(d, members); return w.kind === 'person' ? w.ids.includes(user.id) : ['owner', 'manager'].includes(membership.role); };
  const mineCount = drafts.filter(isMine).length;
  const shown = (q.mine ? drafts.filter(isMine) : drafts).sort((a, b) => Number(String(b.seq) === q.drafted) - Number(String(a.seq) === q.drafted) || Number(isMine(b)) - Number(isMine(a)));
  const P = ['', 'crit', 'warn', ''];
  // approved messages Google's MCP server wants the owner of the mailbox to allow: shown to that owner only
  const asks = agentConfigured() ? await googleAsks(tenant.id, ctx.user.id) : [];
  const tg = await getTranslations('queue.google');
  return (
    <div className="max-w-5xl">
      <h1>{t('title')}</h1>
      <p className="muted mt-1" style={{ maxWidth: '70ch' }}>{t('sub')}</p>
      {q.error && <div className="notice crit mt-4">{q.error}</div>}
      {q.saved && <div className="notice ok mt-4">{q.saved === 'gallowed' ? tg('allowed') : q.saved === 'gdenied' ? tg('denied') : q.saved === 'recipients' ? tr('saved') : t(q.saved === 'rejected' ? 'rejectedNote' : q.saved === 'text' ? 'keptNote' : 'approvedNote')}</div>}
      {q.drafted && <div className="notice ok mt-4"><b>{t('draftedTitle', { ref: `Q-${q.drafted}` })}</b> {t('draftedNote')}</div>}
      {both && <div className="flex gap-2 mt-4 flex-wrap">{(['all', 'development', 'production'] as const).map((v) => <Link key={v} className={`btn sm ${view === v ? 'primary' : ''}`} href={`/app/${slug}/queue${v === 'all' ? '' : `?view=${v}`}`}>{v === 'all' ? t('viewAll') : tl(v)}</Link>)}</div>}
      {((mineCount > 0 && mineCount < drafts.length) || q.mine) && <div className="flex gap-2 mt-4 flex-wrap"><Link className={`btn sm ${q.mine ? '' : 'primary'}`} href={`/app/${slug}/queue`}>{t('all', { n: drafts.length })}</Link><Link className={`btn sm ${q.mine ? 'primary' : ''}`} href={`/app/${slug}/queue?mine=1`}>{t('mine', { n: mineCount })}</Link></div>}
      {asks.length > 0 && <div className="card mt-6" style={{ borderColor: 'var(--warn)' }}>
        <h2>{tg('title')}</h2>
        <p className="small muted mt-1" style={{ maxWidth: '75ch' }}>{tg('sub')}</p>
        <div className="grid gap-3 mt-3">{asks.map((a) => (
          <form key={a.id} action={answerGoogle} className="grid gap-2" style={{ borderTop: '1px solid var(--card-line)', paddingTop: 12 }}>
            <input type="hidden" name="tenant" value={slug} /><input type="hidden" name="id" value={a.id} />
            <div className="small"><b>{a.from}</b> → {a.to}{a.subject ? ` · ${a.subject}` : ''}</div>
            <div className="small"><b>{a.ask.question}</b></div>
            {a.ask.preview && <div className="small muted" style={{ whiteSpace: 'pre-wrap' }}>{a.ask.preview}</div>}
            <div className="flex gap-2 flex-wrap">{a.ask.choices.map((c) => <SubmitButton key={c.id} name="choice" value={c.id} className={`btn sm ${c.id === 'ALLOW_ONCE' ? 'primary' : ''}`}>{c.label}</SubmitButton>)}</div>
          </form>))}</div>
      </div>}
      <div className="grid gap-4 mt-6">
        {!shown.length && <div className="card muted">{t('empty')}</div>}
        {shown.map((d) => {
          const po = (d.orders as unknown as { po: string; customer_id: string } | null)?.po, st = d.styles as unknown as { id: string; code: string } | null, party = d.parties as unknown as { name: string; short: string | null; channel_pref: string | null } | null, src = d.source as unknown as { sender_name: string | null; from_addr: string | null; text_en: string | null; text: string; thread_id: string | null; raw: { gmail?: { reply_to?: string | null }; m365?: { reply_to?: string | null } } | null; channel: { kind: string; account: string | null; status: string } | null } | null;
          // where an approved reply really goes: back out through the mailbox the original came in on, else a person sends it
          const box = src?.channel && ['email_gmail', 'email_m365'].includes(src.channel.kind) ? src.channel : null;
          const chat = src?.channel && ['whatsapp', 'zalo'].includes(src.channel.kind) ? src.channel : null;
          const fresh = !src && d.to_addr ? (d.out as unknown as { kind: string; account: string | null; status: string } | null) : null, files = (d.files as unknown as { id: string; filename: string; bytes: number }[] | null) || [];
          const replyTo = (src?.raw?.gmail || src?.raw?.m365)?.reply_to || src?.from_addr || '';
          return (
            <div key={d.id} id={`q-${d.seq}`} className="card" style={{ ...(String(d.seq) === q.drafted ? { outline: '2px solid var(--accent)', outlineOffset: 2 } : {}), borderLeft: `3px solid ${d.priority === 1 ? 'var(--crit)' : d.priority === 2 ? '#c9a24a' : 'var(--line)'}` }}>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="mono small muted">Q-{d.seq}</span>
                <span className={`pill ${P[d.priority] || ''}`}>{t(`prio.${d.priority === 1 ? 1 : d.priority === 2 ? 2 : 3}`)}</span>
                {both && <span className={`pill ${d.track === 'development' ? 'agent' : ''}`}>{tl(d.track as 'development' | 'production')}</span>}
                <span className="pill">{d.stream}</span>
                <span className="pill agent" title={t('gateHelp')}>{d.gate_level >= 2 ? t('gate2') : t('gate1')}</span>{docDrafts.has(d.id) && <span className="pill warn">{t('docPill')}</span>}
                <WaitingPill d={d} members={members} me={user.id} labels={wl} />
                {po && <Link className="pill" href={`/app/${slug}/orders/${encodeURIComponent(po)}`}>PO {po}</Link>}
                {st && <Link className="pill" href={`/app/${slug}/styles/${st.id}`}>{st.code}</Link>}
                <span className="ml-auto small muted">{new Date(d.created_at).toLocaleString('en-GB', { timeZone: tenant.tz, day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</span>
              </div>
              <h2 className="mt-2" style={{ fontSize: 16 }}>{d.title}</h2>
              {(() => { const n = newer(d as unknown as { order_id: string | null; style_id: string | null; written_at: string; party_id: string | null }); return n ? <div className="notice warn small mt-2">{t('overtaken', { who: (n.parties as unknown as { name: string } | null)?.name || n.sender_name || '?', when: new Date(n.created_at).toLocaleString('en-GB', { timeZone: tenant.tz, hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short' }) })}</div> : null; })()}
              {d.impact && <div className="small mt-1" style={{ color: 'var(--fg2)' }}><span className="muted">{t('impact')}:</span> {d.impact}</div>}
              <div className="small mt-1"><span className="muted">{t('to')}:</span> {party?.name || '—'} · {fresh ? t('viaNew', { to: d.to_addr || '', from: fresh.account || '' }) : box ? t('viaEmail', { to: replyTo, from: box.account || '' }) : chat ? t('viaChat', { app: chat.kind === 'zalo' ? 'Zalo OA' : 'WhatsApp Business', to: src?.sender_name || src?.from_addr || '' }) : t('manual', { channel: party?.name || '—' })}</div>
              {(() => {
                // one company, several people, and colleagues of ours: the copy list comes preloaded with its reasons
                const ppl = peopleOf(d.party_id as string | null), cc = ((d.cc_addrs as string[] | null) || []), why = (d.cc_why || {}) as Record<string, { why: string; name: string | null; team?: boolean }>;
                const isMail = !!fresh || !!box;
                if (!isMail) return null;
                const toNow = (fresh ? d.to_addr : replyTo || '').toLowerCase();
                const suggest = new Set(ccFor(ppl, d.stream, ppl.find((c) => (c.email || '').toLowerCase() === toNow)?.id || null).map((c) => (c.email || '').toLowerCase()));
                const mates = colleagues.filter((m) => m.email !== toNow && m.email !== (fresh?.account || box?.account || '').toLowerCase());
                const label = (e: string) => { const w = why[e]; const n = w?.name || ppl.find((c) => (c.email || '').toLowerCase() === e)?.name || mates.find((m) => m.email === e)?.name; return `${n ? `${n} <${e}>` : e}${w?.team ? ` (${tr('colleague')})` : ''}${w && ['thread', 'before', 'subject', 'agent'].includes(w.why) ? ` · ${tr(`why.${w.why}` as 'why.thread')}` : ''}`; };
                return <>
                  {!!cc.length && <div className="small mt-1" style={{ overflowWrap: 'anywhere' }}><span className="muted">{tr('cc')}:</span> {cc.map(label).join('; ')}</div>}
                  <details className="mt-2"><summary className="btn sm" style={{ listStyle: 'none', display: 'inline-flex' }}>{tr('change')}</summary>
                    <form action={setRecipients} className="grid gap-2 mt-2 p-3" style={{ border: '1px solid var(--card-line)', borderRadius: 8 }}>
                      <input type="hidden" name="tenant" value={slug} /><input type="hidden" name="id" value={d.id} /><input type="hidden" name="seq" value={d.seq} />
                      {fresh && ppl.length ? <label className="small grid gap-1"><span className="muted">{tr('to')}</span>
                        <select name="to" className="input" defaultValue={toNow}>{ppl.map((c) => <option key={c.id} value={(c.email || '').toLowerCase()}>{c.name || c.email}{c.role ? ` (${c.role})` : ''} · {c.email}{(c.streams || []).includes(d.stream) ? ` · ${tr('handles')}` : ''}</option>)}</select>
                      </label> : <div className="small"><span className="muted">{tr('to')}:</span> {toNow} {!fresh && <span className="muted">{tr('replyStays')}</span>}</div>}
                      <div className="small muted">{tr('ccLabel')}: {party?.name || ''}</div>
                      {ppl.filter((c) => fresh || (c.email || '').toLowerCase() !== toNow).map((c) => { const e = (c.email || '').toLowerCase(); return <label key={c.id} className="small flex items-center gap-2"><input type="checkbox" name="cc" value={e} defaultChecked={cc.includes(e)} />{c.name || c.email}{c.role ? ` (${c.role})` : ''} · {c.email}{suggest.has(e) ? <span className="pill">{tr('handles')}</span> : null}</label>; })}
                      {!!mates.length && <div className="small muted">{tr('ccTeam')}</div>}
                      {mates.map((m) => <label key={m.email} className="small flex items-center gap-2"><input type="checkbox" name="cc" value={m.email} defaultChecked={cc.includes(m.email)} />{m.name || m.email} · {m.email}</label>)}
                      {cc.filter((e) => why[e]?.team && !mates.some((m) => m.email === e)).map((e) => <input key={e} type="hidden" name="cc" value={e} />)}
                      <div className="small muted">{tr('note')}</div>
                      <div><SubmitButton className="btn sm">{tr('save')}</SubmitButton></div>
                    </form></details>
                </>;
              })()}
              {!!files.length && <div className="small mt-1"><span className="muted">{t('files', { n: files.length })}:</span> {files.map((f, i) => <span key={f.id}>{i ? ', ' : ''}<a style={{ textDecoration: "underline" }} href={`/api/drafts/file?id=${f.id}`} target="_blank" rel="noreferrer">{f.filename}</a></span>)}</div>}
              {src && <details className="small mt-2"><summary className="muted" style={{ cursor: 'pointer' }}>{t('source')} {src.sender_name || src.from_addr}</summary><blockquote className="mt-1 pl-3" style={{ borderLeft: '2px solid var(--line)', whiteSpace: 'pre-wrap', color: 'var(--fg2)' }}>{src.text_en || src.text}</blockquote>{src.thread_id && <Link className="btn sm" href={`/app/${slug}/threads/${src.thread_id}`}>{t('openThread')}</Link>}</details>}
              <form action={approveDraft} className="mt-3 grid gap-2">
                <input type="hidden" name="tenant" value={slug} /><input type="hidden" name="id" value={d.id} />
                {(() => {
                  // English first (founder, 15 Dec 2026): a message in another language is read in English, and the
                  // text that goes out is one press away, where it is checked and edited
                  const box = <textarea name="body" defaultValue={d.body} rows={Math.min(12, Math.max(4, d.body.split('\n').length + 1))} className="input mono" style={{ fontSize: 13 }} />;
                  if (!(d.lang && d.lang !== 'en' && d.body_en)) return <><label className="small muted">{t('body')}{d.lang && d.lang !== 'en' ? ` (${languageName(d.lang, locale)})` : ''}</label>{box}</>;
                  return <>
                    <label className="small muted">{t('inEnglish')}</label>
                    <pre className="p-3" style={{ whiteSpace: 'pre-wrap', background: 'var(--paper)', borderRadius: 8, fontFamily: 'inherit', fontSize: 13.5, margin: 0 }}>{d.body_en}</pre>
                    <details className="small"><summary className="btn sm" style={{ listStyle: 'none', display: 'inline-flex' }}>{t('asSent', { language: languageName(d.lang, locale) })}</summary>
                      <div className="grid gap-1 mt-2"><span className="muted">{t('editNote')}</span>{box}</div></details>
                  </>;
                })()}
                <div className="flex gap-2 flex-wrap items-center">
                  <SubmitButton className="btn primary sm" name="intent" value="approve">{t('approve')}</SubmitButton>
                  {!docDrafts.has(d.id) && <SubmitButton className="btn sm" formAction={saveDraft}>{t('keep')}</SubmitButton>}
                  <SubmitButton className="btn sm" formAction={rejectDraft}>{t('reject')}</SubmitButton>
                  {onBehalf(d, members, ctx.user.id).length ? <BehalfNote d={d} members={members} me={ctx.user.id} label={t.raw('reasonFor') as string} /> : <input name="note" className="input sm" placeholder={t('note')} style={{ maxWidth: 320, flex: '1 1 180px' }} />}
                </div>
              </form>
            </div>
          );
        })}
      </div>
      {!!decided?.length && (
        <div className="mt-8">
          <h2 style={{ fontSize: 15 }}>{t('decided')}</h2>
          <div className="card tw mt-2" style={{ padding: 0 }}><table className="t stack"><tbody>
            {decided.map((d) => <tr key={d.id}><td className="mono small muted">Q-{d.seq}</td><td>{d.title}</td><td className="small muted">{(d.orders as unknown as { po: string } | null)?.po || (d.styles as unknown as { code: string } | null)?.code}</td><td><span className={`pill ${d.status === 'rejected' ? 'crit' : 'ok'}`}>{t(`st.${d.status}`)}</span></td><td className="small muted">{d.decision_note}</td><td className="small muted">{d.decided_at ? new Date(d.decided_at).toLocaleTimeString('en-GB', { timeZone: tenant.tz, hour: '2-digit', minute: '2-digit' }) : ''}</td></tr>)}
          </tbody></table></div>
        </div>
      )}
    </div>
  );
}

async function googleAsks(tenantId: string, userId: string) {
  const admin = supabaseAdmin();
  const { data: boxes } = await admin.from('channels').select('id, account').eq('tenant_id', tenantId).eq('owner_user_id', userId).eq('kind', 'email_gmail');
  if (!boxes?.length) return [];
  const { data } = await admin.from('messages').select('id, channel_id, raw').eq('tenant_id', tenantId).eq('direction', 'out').is('sent_at', null).eq('raw->>google_wait', '1').in('channel_id', boxes.map((b) => b.id)).order('created_at').limit(20);
  return (data || []).flatMap((m) => {
    const raw = (m.raw || {}) as { google?: GoogleAsk; reply?: { to?: string; subject?: string | null } };
    return raw.google?.choices?.length ? [{ id: m.id as string, from: boxes.find((b) => b.id === m.channel_id)?.account || '', to: raw.reply?.to || '', subject: raw.reply?.subject || '', ask: raw.google }] : [];
  });
}
