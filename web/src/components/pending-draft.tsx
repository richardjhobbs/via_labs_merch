// The agent's reply waiting for approval, shown at the end of the chain it answers.
import { SubmitButton } from '@/components/submit-button';
import Link from 'next/link';
import { getLocale, getTranslations } from 'next-intl/server';
import { languageName } from '@/lib/countries';
import { approveDraft, rejectDraft } from '@/app/app/[tenant]/queue/actions';

export type PendingDraft = { id: string; seq: number; title: string; body: string; body_en: string | null; lang: string | null; stream: string; gate_level: number; impact: string | null; priority: number };

export async function PendingDraftCard({ slug, back, d, labels }: { slug: string; back: string; d: PendingDraft; labels: { waiting: string; approve: string; hold: string; reject: string; impact: string; english: string } }) {
  const en = d.body_en && d.lang && d.lang !== 'en';
  const [t, locale] = en ? await Promise.all([getTranslations('queue'), getLocale()]) : [null, 'en'];
  return (
    <div className="ml-auto" style={{ maxWidth: '88%', borderLeft: '3px solid var(--highlight)', paddingLeft: 10 }}>
      <div className="small muted mb-1" style={{ textAlign: 'right' }}>{labels.waiting} · <span className="mono">Q-{d.seq}</span> · {d.stream} · L{d.gate_level}</div>
      <div className="p-3 small" style={{ background: 'var(--draft-bg)', border: '1px dashed var(--draft-line)', borderRadius: 10, whiteSpace: 'pre-wrap' }}>
        <div className="font-medium mb-1">{d.title}</div>
        {/* English first (founder, 15 Dec 2026); the text that goes out is one press away */}
        {en ? d.body_en : d.body}
        {en && t && <details className="mt-2"><summary className="btn sm" style={{ listStyle: 'none', display: 'inline-flex' }}>{t('asSent', { language: languageName(d.lang!, locale) })}</summary><div className="mt-1" style={{ whiteSpace: 'pre-wrap' }}>{d.body}</div></details>}
        {d.impact && <div className="muted mt-2">{labels.impact}: {d.impact}</div>}
        <form action={approveDraft} className="flex gap-2 mt-3 flex-wrap"><input type="hidden" name="tenant" value={slug} /><input type="hidden" name="id" value={d.id} /><input type="hidden" name="back" value={back} />
          <SubmitButton className="btn primary sm">{labels.approve}</SubmitButton><Link className="btn sm" href={`/app/${slug}/queue`}>{labels.hold}</Link><SubmitButton className="btn sm" formAction={rejectDraft}>{labels.reject}</SubmitButton></form>
      </div>
    </div>
  );
}
