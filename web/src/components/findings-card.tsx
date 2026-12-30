// The assessment of a tech pack reading on the record page: what is missing, unclear or inconsistent, blocking
// first. A person ticks the questions to send (one draft to the customer, in the approval queue), types an answer
// they already have, or dismisses a finding. Read-only for viewers.
import { SubmitButton } from '@/components/submit-button';
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import type { FindingRow } from '@/lib/assess-job';
import { findingCounts } from '@/lib/assess';
import { askFindings, decideFinding, reassessRecord, confirmProposed } from '@/app/app/[tenant]/styles/[id]/assess-actions';

const PILL = { blocker: 'pill crit', query: 'pill warn', note: 'pill' } as const;

export async function FindingsCard({ unsent = false, findings, slug, styleId, recordId, canEdit, hasCustomer, assessedAt, tz, threadOf = {} }: { unsent?: boolean; threadOf?: Record<string, string>; findings: FindingRow[]; slug: string; styleId: string; recordId: string; canEdit: boolean; hasCustomer: boolean; assessedAt: string | null; tz: string }) {
  const t = await getTranslations('styles.assess');
  const n = findingCounts(findings);
  // points the customer's reply was matched to: a person confirms, corrects or sets aside each proposed answer
  const live = (f: FindingRow) => f.status === 'open' || f.status === 'asked';
  const replied = findings.filter((f) => live(f) && f.proposed_answer);
  const open = findings.filter((f) => f.status === 'open' && !f.proposed_answer), done = findings.filter((f) => f.status !== 'open' && !(live(f) && f.proposed_answer));
  const day = (d: string) => new Date(d).toLocaleDateString('en-GB', { timeZone: tz, day: '2-digit', month: 'short' });
  const hidden = <><input type="hidden" name="tenant" value={slug} /><input type="hidden" name="style" value={styleId} /><input type="hidden" name="id" value={recordId} /></>;
  const formId = `ask-${recordId}`;
  return (
    <div className="card">
      <div className="flex items-center gap-2 flex-wrap"><h2>{t('title')}</h2>
        {n.blocker > 0 && <span className="pill crit">{t('nBlocker', { n: n.blocker })}</span>}{n.query > 0 && <span className="pill warn">{t('nQuery', { n: n.query })}</span>}{n.note > 0 && <span className="pill">{t('nNote', { n: n.note })}</span>}
        {canEdit && <form action={reassessRecord} className="ml-auto">{hidden}<SubmitButton className="btn sm">{t('again')}</SubmitButton></form>}</div>
      <p className="muted small mt-1">{assessedAt ? t('intro', { when: new Date(assessedAt).toLocaleString('en-GB', { timeZone: tz, day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) }) : t('pending')}</p>
      {assessedAt && !findings.length && <div className="notice small mt-3">{t('clean')}</div>}
      {!!replied.length && <div className="mt-3" style={{ border: '1px solid var(--accent)', borderRadius: 10, padding: 12 }}>
        <div className="flex items-center gap-2 flex-wrap"><b className="small" style={{ color: 'var(--accent)' }}>{t('reply.title', { n: replied.length })}</b>
          {canEdit && replied.length > 1 && <form action={confirmProposed} className="ml-auto">{hidden}<SubmitButton className="btn sm primary">{t('reply.confirmAll', { n: replied.length })}</SubmitButton></form>}</div>
        <p className="muted small mt-1">{t('reply.intro')}</p>
        {replied.map((f) => <div key={f.id} className="small mt-2" style={{ borderTop: '1px solid var(--line2)', paddingTop: 8 }}>
          <span className={PILL[f.severity]}>{t(`sev.${f.severity}`)}</span> <span className="muted">{t(`area.${f.area}`)}{f.proposed_at ? ` · ${day(f.proposed_at)}` : ''}</span>
          <div className="mt-1">{f.detail}</div>
          <div className="muted mt-1">{t('reply.weWrote')} {f.question}</div>
          <blockquote className="mt-1 pl-3" style={{ borderLeft: '2px solid var(--accent)', whiteSpace: 'pre-wrap' }}>{f.proposed_quote}</blockquote>
          <div className="muted mt-1">{f.proposed_from === 'attachment' ? t('reply.fromFile') : t('reply.fromMessage')}{f.proposed_message_id && threadOf[f.proposed_message_id] && <> <Link className="btn sm" href={`/app/${slug}/threads/${threadOf[f.proposed_message_id]}`}>{t('reply.open')}</Link></>}</div>
          {canEdit ? <form action={decideFinding} className="flex gap-2 flex-wrap mt-1">{hidden}<input type="hidden" name="finding" value={f.id} />
            <input className="input" name="answer" maxLength={2000} defaultValue={f.proposed_answer || ''} aria-label={t('reply.answer')} style={{ flex: 1, minWidth: 220 }} />
            <SubmitButton className="btn sm primary" name="do" value="answer">{t('reply.confirm')}</SubmitButton><SubmitButton className="btn sm" name="do" value="unmatch">{t('reply.notAnswer')}</SubmitButton></form>
            : <div className="mt-1" style={{ color: 'var(--accent)' }}>{f.proposed_answer}</div>}
        </div>)}
      </div>}
      {!!open.length && <>
        {canEdit && <form id={formId} action={askFindings}>{hidden}</form>}
        <div className="grid gap-2 mt-3">
          {open.map((f) => <div key={f.id} className="small" style={{ borderTop: '1px solid var(--line2)', paddingTop: 8 }}>
            <div className="flex items-start gap-2">
              {canEdit && <input type="checkbox" name="f" value={f.id} form={formId} defaultChecked={f.severity !== 'note'} aria-label={t('include')} style={{ marginTop: 3 }} />}
              <div style={{ flex: 1, minWidth: 0 }}>
                <span className={PILL[f.severity]}>{t(`sev.${f.severity}`)}</span> <span className="muted">{t(`area.${f.area}`)}</span>{f.source === 'model' && <span className="muted"> · {t('fromDocument')}</span>}
                <div className="mt-1">{f.detail}</div>
                {canEdit ? <input className="input mt-1" name={`q_${f.id}`} form={formId} defaultValue={f.question} maxLength={600} aria-label={t('question')} /> : <div className="muted mt-1">{f.question}</div>}
                {canEdit && <form action={decideFinding} className="flex gap-2 flex-wrap mt-1">{hidden}<input type="hidden" name="finding" value={f.id} />
                  <input className="input" name="answer" maxLength={2000} placeholder={t('answerHint')} style={{ flex: 1, minWidth: 180 }} />
                  <SubmitButton className="btn sm" name="do" value="answer">{t('saveAnswer')}</SubmitButton><SubmitButton className="btn sm" name="do" value="dismiss">{t('dismiss')}</SubmitButton></form>}
              </div>
            </div>
          </div>)}
        </div>
        {canEdit && <div className="mt-3 flex items-center gap-2 flex-wrap"><SubmitButton className="btn primary" form={formId} disabled={!hasCustomer}>{t('ask')}</SubmitButton><span className="muted small">{hasCustomer ? t('askNote') : t('noCustomer')}</span></div>}
      </>}
      {!!done.filter((f) => f.status === 'asked').length && <div className="mt-4"><b className="small">{t(unsent ? 'askedHeadDraft' : 'askedHead')}</b>
        {done.filter((f) => f.status === 'asked').map((f) => <div key={f.id} className="small mt-2" style={{ borderTop: '1px solid var(--line2)', paddingTop: 8 }}>
          <span className={f.status === 'answered' ? 'pill ok' : 'pill'}>{t(`status.${f.status}`)}</span> <span className="muted">{t(`area.${f.area}`)}{f.decided_by_name ? ` · ${f.decided_by_name}` : ''}{f.decided_at ? ` · ${new Date(f.decided_at).toLocaleDateString('en-GB', { timeZone: tz, day: '2-digit', month: 'short' })}` : ''}</span>
          <div className="mt-1">{f.status === 'asked' ? f.question : f.detail}</div>
          {f.answer && <div className="mt-1" style={{ color: 'var(--accent)' }}>{f.answer}{f.answer_message_id && <span className="muted"> · {t('reply.source')}{threadOf[f.answer_message_id] && <> <Link href={`/app/${slug}/threads/${threadOf[f.answer_message_id]}`}>{t('reply.open')}</Link></>}</span>}</div>}
          {f.status === 'asked' && canEdit && <form action={decideFinding} className="flex gap-2 flex-wrap mt-1">{hidden}<input type="hidden" name="finding" value={f.id} />
            <input className="input" name="answer" maxLength={2000} placeholder={t('answerHint')} style={{ flex: 1, minWidth: 180 }} /><SubmitButton className="btn sm" name="do" value="answer">{t('saveAnswer')}</SubmitButton></form>}
        </div>)}
      </div>}
      {!!done.filter((f) => f.status !== 'asked').length && <div className="mt-4"><b className="small">{t('handled')}</b>
        {done.filter((f) => f.status !== 'asked').map((f) => <div key={f.id} className="small mt-2" style={{ borderTop: '1px solid var(--line2)', paddingTop: 8 }}>
          <span className={f.status === 'answered' ? 'pill ok' : 'pill'}>{t(`status.${f.status}`)}</span> <span className="muted">{t(`area.${f.area}`)}{f.decided_by_name ? ` · ${f.decided_by_name}` : ''}{f.decided_at ? ` · ${new Date(f.decided_at).toLocaleDateString('en-GB', { timeZone: tz, day: '2-digit', month: 'short' })}` : ''}</span>
          <div className="mt-1">{f.status === 'asked' ? f.question : f.detail}</div>
          {f.answer && <div className="mt-1" style={{ color: 'var(--accent)' }}>{f.answer}{f.answer_message_id && <span className="muted"> · {t('reply.source')}{threadOf[f.answer_message_id] && <> <Link href={`/app/${slug}/threads/${threadOf[f.answer_message_id]}`}>{t('reply.open')}</Link></>}</span>}</div>}
          {f.status === 'asked' && canEdit && <form action={decideFinding} className="flex gap-2 flex-wrap mt-1">{hidden}<input type="hidden" name="finding" value={f.id} />
            <input className="input" name="answer" maxLength={2000} placeholder={t('answerHint')} style={{ flex: 1, minWidth: 180 }} /><SubmitButton className="btn sm" name="do" value="answer">{t('saveAnswer')}</SubmitButton></form>}
        </div>)}
      </div>}
    </div>
  );
}
