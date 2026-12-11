'use client';
// The colour and size table in the handover form: colours, sizes, ratio and pieces per colour fill the table;
// any cell can be changed; the PO quantity is the table's total. Sent as one hidden JSON field, checked on the server.
import { useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { list, parseRatio, fill, totalOf, sizeTotals, type Split } from '@/lib/split';

export function HandoverSplit({ colours: c0, sizes: s0 }: { colours: string[]; sizes: string[] }) {
  const t = useTranslations('handover');
  const [colourText, setColourText] = useState(c0.join(', '));
  const [sizeText, setSizeText] = useState(s0.join(', '));
  const [ratioText, setRatioText] = useState('');
  const [per, setPer] = useState('');
  const [edits, setEdits] = useState<Record<string, number>>({});
  const colours = useMemo(() => [...new Set(list(colourText))], [colourText]);
  const sizes = useMemo(() => [...new Set(list(sizeText))], [sizeText]);
  const ratio = parseRatio(ratioText);
  const ratioOff = !!ratioText.trim() && ratio.length !== sizes.length;
  const base = fill(colours, sizes, ratio, Number(per.replace(/[, ]/g, '')) || 0);
  const grid: Split['grid'] = Object.fromEntries(colours.map((c) => [c, Object.fromEntries(sizes.map((s) => [s, edits[`${c}\u0000${s}`] ?? base[c][s]]))]));
  const total = totalOf(grid), bySize = sizeTotals(sizes, grid);
  const reset = () => setEdits({});
  const value = total ? JSON.stringify({ colours, sizes, ratio: ratio.length === sizes.length ? ratio : [], grid }) : '';
  return (
    <div style={{ gridColumn: '1 / -1' }} className="grid gap-3">
      <div><b className="small">{t('splitTitle')}</b><p className="muted small mt-1" style={{ margin: 0 }}>{t('splitNote')}</p></div>
      <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))' }}>
        <label className="f"><span>{t('fColours')}</span><input className="input" value={colourText} onChange={(e) => { setColourText(e.target.value); reset(); }} placeholder="Washed black, Sage" /></label>
        <label className="f"><span>{t('fSizes')}</span><input className="input" value={sizeText} onChange={(e) => { setSizeText(e.target.value); reset(); }} placeholder="S, M, L, XL" /></label>
        <label className="f"><span>{t('fRatio')}</span><input className="input" value={ratioText} onChange={(e) => { setRatioText(e.target.value); reset(); }} placeholder="1:2:2:1" /></label>
        <label className="f"><span>{t('fPerColour')}</span><input className="input" inputMode="numeric" value={per} onChange={(e) => { setPer(e.target.value); reset(); }} placeholder="300" /></label>
      </div>
      {ratioOff && <p className="small" style={{ margin: 0, color: 'var(--warn, #b45309)' }}>{t('ratioMismatch', { r: ratio.length, s: sizes.length })}</p>}
      {colours.length > 0 && sizes.length > 0 && (
        <div style={{ overflowX: 'auto' }}>
          <table className="small" style={{ borderCollapse: 'collapse' }}>
            <thead><tr><th className="text-left pr-3">{t('colColour')}</th>{sizes.map((s) => <th key={s} className="pr-2 text-left">{s}</th>)}<th className="text-left">{t('colTotal')}</th></tr></thead>
            <tbody>
              {colours.map((c) => (
                <tr key={c}><td className="pr-3">{c}</td>
                  {sizes.map((s) => <td key={s} className="pr-2 py-1"><input className="input" inputMode="numeric" style={{ width: 76, padding: '2px 6px' }} aria-label={`${c} ${s}`} value={grid[c][s] || ''} onChange={(e) => { const n = Math.max(0, Math.round(Number(e.target.value.replace(/[, ]/g, '')) || 0)); setEdits((x) => ({ ...x, [`${c}\u0000${s}`]: n })); }} /></td>)}
                  <td><b>{Object.values(grid[c]).reduce((a, b) => a + b, 0).toLocaleString('en-GB')}</b></td></tr>
              ))}
              <tr><td className="pr-3 muted">{t('colTotal')}</td>{sizes.map((s) => <td key={s} className="pr-2 muted">{bySize[s].toLocaleString('en-GB')}</td>)}<td><b>{total.toLocaleString('en-GB')}</b></td></tr>
            </tbody>
          </table>
        </div>)}
      <input type="hidden" name="split" value={value} />
      {total > 0
        ? <><input type="hidden" name="qty" value={total} /><p className="small" style={{ margin: 0 }}>{t('splitTotal', { n: total.toLocaleString('en-GB') })}</p></>
        : <label className="f" style={{ maxWidth: 220 }}><span>{t('fQtyOnly')}</span><input className="input" name="qty" inputMode="numeric" /></label>}
    </div>
  );
}
