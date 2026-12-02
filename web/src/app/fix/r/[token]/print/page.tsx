// One-page summary for the merchandiser's boss, printed to PDF by the browser (Save as PDF). The browser shapes
// Bangla, Devanagari and Chinese text correctly with the page's fonts, which a server PDF library does not.
import { fixLocale, fixT } from '@/lib/fixer/locale';
import { verify } from '@/lib/fixer/token';
import { getRun } from '@/lib/fixer/store';
import { flagText } from '@/lib/fixer/xlsx';
import { PrintNow } from './print-now';

export const dynamic = 'force-dynamic';

export default async function PrintPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const t = await fixT(await fixLocale());
  const id = verify('r', token);
  const run = id ? await getRun(id) : null;
  if (!run?.result) return <main className="p-8">{t('expired')}</main>;
  const r = run.result, c = r.counts;
  const top = r.flags.filter((f) => f.kind === 'exf_risk' || f.kind === 'late').slice(0, 10);
  return (
    <main style={{ maxWidth: 760, margin: '0 auto', padding: 24, background: '#fff', color: '#111', fontSize: 12 }}>
      <style>{'@page { size: A4; margin: 14mm } @media print { .print\\:hidden { display: none } body { background: #fff } }'}</style>
      <PrintNow label={t('pdf')} />
      <h1 style={{ fontSize: 20 }}>{t('printTitle')}: {r.wip.file}</h1>
      <p style={{ color: '#555' }}>{t('checkedOn', { date: r.today, tz: r.tz })}</p>
      <table style={{ width: '100%', marginTop: 12, borderCollapse: 'collapse' }}><tbody><tr>
        {([[t('c.pos'), c.pos], [t('c.late'), c.late], [t('c.atRisk'), c.atRisk], [t('c.exf'), c.exfRisk], [t('c.chat'), c.chatNotInWip]] as const).map(([l, n]) => (
          <td key={l} style={{ border: '1px solid #ddd', padding: 8, textAlign: 'center' }}><div style={{ fontSize: 20, fontWeight: 600 }}>{n}</div><div style={{ color: '#555' }}>{l}</div></td>
        ))}
      </tr></tbody></table>
      <h2 style={{ fontSize: 14, marginTop: 16 }}>{t('worst')}</h2>
      <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 6 }}><tbody>
        {top.map((f) => { const p = r.pos.find((x) => x.id === f.poId); return (
          <tr key={f.id}><td style={{ borderBottom: '1px solid #eee', padding: '4px 6px', fontWeight: 600 }}>{f.po}</td><td style={{ borderBottom: '1px solid #eee', padding: '4px 6px' }}>{p?.factory}</td><td style={{ borderBottom: '1px solid #eee', padding: '4px 6px', color: f.severity === 'red' ? '#b42318' : '#8a6420' }}>{flagText(f)}</td></tr>
        ); })}
      </tbody></table>
      <h2 style={{ fontSize: 14, marginTop: 16 }}>{t('draftsTitle')}</h2>
      {r.drafts.slice(0, 2).map((d) => <div key={d.party} style={{ marginTop: 6 }}><b>{d.party}</b><pre style={{ whiteSpace: 'pre-wrap', fontFamily: 'inherit', margin: '2px 0 0' }}>{d.text}</pre></div>)}
      <p style={{ color: '#777', marginTop: 16 }}>VIA Merch · merch.getvia.xyz/fix</p>
    </main>
  );
}
