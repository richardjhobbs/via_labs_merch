'use client';
// One flag in words, with where it comes from: the cell (sheet and reference, original text) or the quoted message.
import { useTranslations } from 'next-intl';
import type { Flag } from '@/lib/fixer/types';

const COLOR: Record<Flag['severity'], string> = { red: 'var(--crit)', amber: 'var(--warn-fg)', grey: 'var(--muted)' };
const BG: Record<Flag['severity'], string> = { red: 'var(--crit-bg)', amber: 'var(--warn-bg)', grey: 'var(--paper)' };

export function FlagLine({ f }: { f: Flag }) {
  const t = useTranslations('fixer');
  const m = f.milestone ? t(`m.${f.milestone}`) : '';
  let text = '';
  switch (f.kind) {
    case 'exf_risk': text = t('d.exf', { planned: f.planned ?? '', forecast: f.forecast ?? '' }) + (f.milestone && f.milestone !== 'exf' ? `, ${t('d.exfBy', { m })}` : ''); break;
    case 'late': text = t('d.late', { m, date: f.date ?? '', days: f.days }) + (f.detail ? ` (${t('d.note', { text: f.detail })})` : ''); break;
    case 'at_risk': text = t('d.atRisk', { m, date: f.date ?? '' }); break;
    case 'wip_out_of_date':
      text = f.detail.startsWith('problem:') ? t('d.wipProblem', { problem: f.detail.slice(9) }) + (m ? ` (${m})` : '')
        : f.detail.startsWith('done') ? `${m}: ${t('d.wipDone', { date: f.date ?? '' })}`
        : `${m}: ${t('d.wipDate', { date: f.date ?? '', wip: f.detail.split('WIP ')[1] || '' })}`;
      break;
    case 'unanswered': text = t('d.unanswered', { date: f.date ?? '', days: f.days }); break;
    case 'unclear': text = t('d.unclear', { m, text: f.detail }); break;
  }
  return (
    <div className="mt-2 small">
      <span className="pill" style={{ color: COLOR[f.severity], background: BG[f.severity], borderColor: 'transparent' }}>{t(`flag.${f.kind}`)}</span>{' '}
      <span>{text}</span>
      {f.quote ? (
        <blockquote className="mt-1" style={{ margin: '4px 0 0', padding: '4px 10px', borderLeft: '3px solid var(--line)', color: 'var(--fg2)', whiteSpace: 'pre-wrap' }}>
          <span className="muted">{f.quote.sender}, {f.quote.at.replace('T', ' ')}:</span> {f.quote.text}
        </blockquote>
      ) : f.cell?.ref ? <span className="muted"> · {f.cell.sheet} {t('cell', { ref: f.cell.ref })}{f.cell.text ? ` “${f.cell.text}”` : ''}</span> : null}
    </div>
  );
}
