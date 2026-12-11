// Pieces per colour and size on an order, as handed over from the style (orders.meta.breakdown).
import { sizeTotals, totalOf, type Split } from '@/lib/split';

export function SplitTable({ split, colour, total }: { split: { sizes: string[]; grid: Split['grid']; ratio: string | null }; colour: string; total: string }) {
  const bySize = sizeTotals(split.sizes, split.grid), n = (x: number) => x.toLocaleString('en-GB');
  return (
    <div className="mt-2" style={{ overflowX: 'auto' }}>
      <table className="small" style={{ borderCollapse: 'collapse' }}>
        <thead><tr><th className="text-left pr-3">{colour}</th>{split.sizes.map((s) => <th key={s} className="text-left pr-3">{s}</th>)}<th className="text-left">{total}</th></tr></thead>
        <tbody>
          {Object.entries(split.grid).map(([c, row]) => <tr key={c}><td className="pr-3">{c}</td>{split.sizes.map((s) => <td key={s} className="pr-3">{n(row[s] || 0)}</td>)}<td><b>{n(Object.values(row).reduce((a, b) => a + b, 0))}</b></td></tr>)}
          <tr><td className="pr-3 muted">{total}</td>{split.sizes.map((s) => <td key={s} className="pr-3 muted">{n(bySize[s])}</td>)}<td><b>{n(totalOf(split.grid))}</b></td></tr>
        </tbody>
      </table>
      {split.ratio && <p className="muted small mt-1" style={{ margin: 0 }}>{split.ratio}</p>}
    </div>
  );
}
