// The agent's reply waiting for approval, shown at the end of the chain it answers.
import { SubmitButton } from '@/components/submit-button';
import Link from 'next/link';
import { getLocale, getTranslations } from 'next-intl/server';
import { languageName } from '@/lib/countries';
import { approveDraft, rejectDraft } from '@/app/app/[tenant]/queue/actions';
import { cache } from 'react';
import { supabaseServer } from '@/lib/supabase/server';
import type { Member } from '@/lib/draft-scope';
import { WaitingPill, BehalfNote } from '@/components/waiting-for';

// the members the reader may see, once per request, for the label that says whose decision a draft is
const membersOf = cache(async (tenantId: string) => ((await (await supabaseServer()).from('memberships').select('user_id, display_name, role, scopes').eq('tenant_id', tenantId)).data || []) as Member[]);

export type PendingDraft = { id: string; seq: number; title: string; body: string; body_en: string | null; lang: string | null; stream: string; gate_level: number; impact: string | null; priority: number; status?: string | null; waiting_layer?: string | null; assignee_user_id?: string | null; party_id?: string | null; orders?: unknown; styles?: unknown };

export async function PendingDraftCard({ slug, back, d, labels, tenantId, me }: { slug: string; back: string; d: PendingDraft; tenantId: string; me: string; labels: { waiting: string; approve: string; hold: string; reject: string; impact: string; english: string } }) {
  const en = d.body_en && d.lang && d.lang !== 'en';
  const [t, locale, tq, members] = await Promise.all([en ? getTranslations('queue') : null, en ? getLocale() : 'en', getTranslations('queue'), membersOf(tenantId)]);
  const wl = { forYou: tq('forYou'), forYouAnd: tq.raw('forYouAnd') as string, waitingFor: tq.raw('waitingFor') as string, managers: tq('waitingManagers'), colleague: tq('aColleague') };
  return (
    <div className="ml-auto" style={{ maxWidth: '88%', borderLeft: '3px solid var(--highlight)', paddingLeft: 10 }}>
      <div className="small muted mb-1" style={{ textAlign: 'right' }}>{labels.waiting} · <span className="mono">Q-{d.seq}</span> · {d.stream} · L{d.gate_level} <WaitingPill d={d} members={members} me={me} labels={wl} /></div>
      <div className="p-3 small" style={{ background: 'var(--draft-bg)', border: '1px dashed var(--draft-line)', borderRadius: 10, whiteSpace: 'pre-wrap' }}>
        <div className="font-medium mb-1">{d.title}</div>
        {/* English first (founder, 15 Dec 2026); the text that goes out is one press away */}
        {en ? d.body_en : d.body}
        {en && t && <details className="mt-2"><summary className="btn sm" style={{ listStyle: 'none', display: 'inline-flex' }}>{t('asSent', { language: languageName(d.lang!, locale) })}</summary><div className="mt-1" style={{ whiteSpace: 'pre-wrap' }}>{d.body}</div></details>}
        {d.impact && <div className="muted mt-2">{labels.impact}: {d.impact}</div>}
        <form action={approveDraft} className="flex gap-2 mt-3 flex-wrap"><input type="hidden" name="tenant" value={slug} /><input type="hidden" name="id" value={d.id} /><input type="hidden" name="back" value={back} />
          <BehalfNote d={d} members={members} me={me} label={tq.raw('reasonFor') as string} /><SubmitButton className="btn primary sm">{labels.approve}</SubmitButton><Link className="btn sm" href={`/app/${slug}/queue`}>{labels.hold}</Link><SubmitButton className="btn sm" formAction={rejectDraft}>{labels.reject}</SubmitButton></form>
      </div>
    </div>
  );
}
