'use client';
// The full result: counts, filters by factory and flag, one card per PO with its milestones as dots, the chase
// drafts with copy buttons, the column mapping with a fix that runs the check again, and the chat events.
import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { CopyButton } from '@/components/copy-button';
import { IDENTITY, MILESTONE_KEYS, type DotStatus, type FixResult, type FlagKind } from '@/lib/fixer/types';
import { FlagLine } from '../../flag-line';

const DOT: Record<DotStatus, { bg: string; border: string }> = {
  done: { bg: 'var(--ok)', border: 'var(--ok)' }, on_track: { bg: 'var(--surface)', border: 'var(--ok)' }, at_risk: { bg: 'var(--warn)', border: 'var(--warn)' },
  late: { bg: 'var(--crit)', border: 'var(--crit)' }, estimated: { bg: 'var(--surface)', border: 'var(--line)' }, unclear: { bg: 'var(--line)', border: 'var(--muted)' },
};
const FIELDS = ['ignore', ...IDENTITY, ...MILESTONE_KEYS.flatMap((m) => [`${m}.plan`, `${m}.revised`, `${m}.actual`])];

export function ResultView({ r, token }: { r: FixResult; token: string }) {
  const t = useTranslations('fixer');
  const router = useRouter();
  const [factory, setFactory] = useState('');
  const [kind, setKind] = useState<FlagKind | ''>('');
  const [busy, setBusy] = useState(false);
  const factories = useMemo(() => [...new Set(r.pos.map((p) => p.factory).filter(Boolean) as string[])].sort(), [r.pos]);
  const flagsById = useMemo(() => new Map(r.flags.map((f) => [f.id, f])), [r.flags]);
  const cards = r.pos.filter((p) => (!factory || p.factory === factory) && (!kind || p.flags.some((id) => flagsById.get(id)?.kind === kind)));
  const fieldLabel = (f: string) => (f.includes('.') ? `${t(`m.${f.split('.')[0]}`)} (${t(`kind.${f.split('.')[1]}`)})` : t(`field.${f}`));
  const c = r.counts;
  const kpis: [string, number, string?][] = [[t('c.pos'), c.pos], [t('c.late'), c.late, 'var(--crit)'], [t('c.atRisk'), c.atRisk, 'var(--warn)'], [t('c.exf'), c.exfRisk, 'var(--crit)'], [t('c.chat'), c.chatNotInWip, 'var(--warn)']];

  async function remap(sheet: string, index: number, field: string) {
    setBusy(true);
    const res = await fetch('/api/fix/remap', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token, sheet, index, field }) });
    setBusy(false);
    if (res.ok) router.refresh();
  }

  return (
    <div>
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 mt-5">
        {kpis.map(([label, n, color]) => <div key={label} className="kpi"><div style={{ fontSize: 26, fontWeight: 600, color: n && color ? color : 'var(--fg)' }}>{n}</div><div className="small muted">{label}</div></div>)}
      </div>
      {r.notes.filter((n) => ['model_off', 'template_drafts', 'shots_unread'].includes(n)).map((n) => <p key={n} className="small muted mt-2">{t(`notes.${n}`)}</p>)}

      {/* chasers first: they are what the merchandiser acts on */}
      {!!r.drafts.length && (
        <section className="mt-8">
          <h2 style={{ fontSize: 20 }}>{t('draftsTitle')}</h2>
          <p className="small muted mt-1">{t('draftsSub')}</p>
          <div className="grid gap-3 mt-3 md:grid-cols-2">
            {r.drafts.map((d) => (
              <div key={d.party} className="card" style={{ background: 'var(--draft-bg)', borderColor: 'var(--draft-line)' }}>
                <div className="flex items-baseline justify-between gap-2"><b>{d.party}</b><CopyButton text={d.text} label={t('copy')} done={t('copied')} /></div>
                <pre className="mt-2" style={{ whiteSpace: 'pre-wrap', fontFamily: 'inherit', margin: 0 }}>{d.text}</pre>
                {d.english !== d.text && <>
                  <div className="flex items-baseline justify-between gap-2 mt-3"><span className="small muted">{t('english')}</span><CopyButton text={d.english} label={t('copy')} done={t('copied')} /></div>
                  <pre className="small" style={{ whiteSpace: 'pre-wrap', fontFamily: 'inherit', margin: 0, color: 'var(--fg2)' }}>{d.english}</pre>
                </>}
                {['bn', 'hi', 'vi', 'ja'].includes(d.language) && <p className="small muted mt-2">{t('native')}</p>}
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="mt-8">
        <div className="flex flex-wrap gap-2 items-center">
          <select className="input" style={{ width: 'auto' }} value={factory} onChange={(e) => setFactory(e.target.value)}><option value="">{t('allFactories')}</option>{factories.map((f) => <option key={f}>{f}</option>)}</select>
          <select className="input" style={{ width: 'auto' }} value={kind} onChange={(e) => setKind(e.target.value as FlagKind | '')}><option value="">{t('allFlags')}</option>{(['exf_risk', 'late', 'at_risk', 'wip_out_of_date', 'unanswered', 'unclear'] as const).map((k) => <option key={k} value={k}>{t(`flag.${k}`)}</option>)}</select>
        </div>
        <div className="flex flex-wrap gap-3 mt-3 small muted">
          {(Object.keys(DOT) as DotStatus[]).map((s) => <span key={s} className="flex items-center gap-1"><Dot s={s} />{t(`dot.${s}`)}</span>)}
        </div>
        <div className="grid gap-3 mt-3">
          {cards.map((p) => (
            <article key={p.id} className="card" style={{ padding: 14, borderColor: p.exfRisk ? 'var(--crit-line)' : undefined }}>
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1"><b style={{ fontSize: 16 }}>{p.po}</b><span className="small muted">{[p.style, p.colour, p.customer, p.qty && `${p.qty} pcs`].filter(Boolean).join(' · ')}</span><span className="small ml-auto">{p.factory}</span></div>
              <div className="flex flex-wrap gap-x-3 gap-y-2 mt-3">
                {p.milestones.map((m) => (
                  <div key={m.key} className="flex flex-col items-center" style={{ width: 64 }} title={`${t(`m.${m.key}`)}: ${m.actual || m.eff || ''}${m.estimated ? ` (${t('estimated')})` : ''}${m.chat && m.eff === m.chat ? ` (${t('fromChat')})` : ''}`}>
                    <Dot s={m.status} />
                    <span className="mono" style={{ fontSize: 10.5, marginTop: 2, color: m.estimated ? 'var(--muted)' : 'var(--fg2)' }}>{(m.actual || m.eff || '—').slice(5).replace('-', '/')}</span>
                    <span style={{ fontSize: 10, color: 'var(--muted)', textAlign: 'center', lineHeight: 1.2 }}>{t(`m.${m.key}`)}</span>
                  </div>
                ))}
              </div>
              {p.flags.length ? p.flags.map((id) => { const f = flagsById.get(id); return f ? <FlagLine key={id} f={f} /> : null; }) : <p className="small muted mt-2">{t('noFlags')}</p>}
            </article>
          ))}
        </div>
      </section>

      <section className="mt-8">
        <h2 style={{ fontSize: 18 }}>{t('mappingTitle')}</h2>
        <p className="small muted mt-1">{t('mappingSub')}</p>
        {r.wip.sheets.map((m) => (
          <div key={m.sheet} className="card mt-3" style={{ overflowX: 'auto' }}>
            <div className="small font-medium mb-2">{m.sheet}</div>
            <table className="t"><tbody>
              {m.columns.filter((col) => col.header).map((col) => (
                <tr key={col.index}>
                  <td className="mono">{colName(col.index)}</td>
                  <td>{col.header}</td>
                  <td className="muted small">{t('readAs')}</td>
                  <td><select className="input" style={{ width: 'auto', padding: '3px 6px' }} disabled={busy} defaultValue={col.field} onChange={(e) => remap(m.sheet, col.index, e.target.value)}>{FIELDS.map((f) => <option key={f} value={f}>{fieldLabel(f)}</option>)}</select></td>
                  <td className="small muted">{col.source === 'person' ? '✓' : `${Math.round(col.confidence * 100)}%`}</td>
                </tr>
              ))}
            </tbody></table>
          </div>
        ))}
      </section>

      {r.chat && !!r.chat.events.length && (
        <section className="mt-8">
          <h2 style={{ fontSize: 18 }}>{t('chatTitle')}</h2>
          <div className="grid gap-2 mt-3">
            {r.chat.events.filter((e, i, all) => all.findIndex((x) => x.msg === e.msg && x.po === e.po) === i).map((e) => (
              <div key={`${e.msg}-${e.po}`} className="card small" style={{ padding: 10 }}>
                <b>{e.po}</b>{e.milestone && <span className="muted"> · {t(`m.${e.milestone}`)}</span>}{e.date && <span className="muted"> · {e.date}</span>}
                <blockquote style={{ margin: '4px 0 0', padding: '2px 10px', borderLeft: '3px solid var(--line)', color: 'var(--fg2)', whiteSpace: 'pre-wrap' }}><span className="muted">{e.sender}, {e.at.replace('T', ' ')}:</span> {e.text}</blockquote>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

const colName = (i: number): string => (i >= 26 ? colName(Math.floor(i / 26) - 1) : '') + String.fromCharCode(65 + (i % 26));

function Dot({ s }: { s: DotStatus }) {
  return <span aria-hidden style={{ display: 'inline-block', width: 14, height: 14, borderRadius: 7, background: DOT[s].bg, border: `2px ${s === 'estimated' ? 'dashed' : 'solid'} ${DOT[s].border}` }} />;
}
