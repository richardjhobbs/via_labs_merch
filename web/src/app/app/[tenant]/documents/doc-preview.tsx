// A document as it prints, on screen: the same table model the PDF and the Excel file are drawn from.
import type { DocView } from '@/lib/tradedocs/format';

export function DocPreview({ v }: { v: DocView }) {
  return (
    <div className="card" style={{ overflowX: 'auto' }}>
      <div className="text-center" style={{ fontWeight: 600, fontSize: 16 }}>{v.title}</div>{v.notice && <div className="text-center small muted">{v.notice}</div>}
      <div className="flex justify-between gap-3 flex-wrap small mt-2"><b>{v.seller}</b><span><b>{v.ui.no} {v.number || '—'}</b>{v.date ? ` · ${v.date}` : ''}</span></div>
      <div className="grid gap-3 mt-3 small" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))' }}>{v.parties.map((p) => <div key={p.label}><div className="muted" style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '.06em' }}>{p.label}</div><div style={{ whiteSpace: 'pre-line' }}>{p.text}</div></div>)}</div>
      <dl className="grid mt-3 small" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', columnGap: 16, rowGap: 2 }}>{v.facts.map(([k, val]) => <div key={k} className="flex gap-2"><dt className="muted" style={{ minWidth: 110 }}>{k}</dt><dd>{val}</dd></div>)}</dl>
      {!!v.table.head.length && <table className="t mt-3"><thead><tr>{v.table.head.map((h, i) => <th key={i} style={{ textAlign: v.table.right[i] ? 'right' : 'left' }}>{h}</th>)}</tr></thead><tbody>
        {v.table.rows.map((r, k) => <tr key={k}>{r.map((c, i) => <td key={i} style={{ textAlign: v.table.right[i] ? 'right' : 'left' }}>{c}</td>)}</tr>)}
        {v.table.foot && <tr>{v.table.foot.map((c, i) => <td key={i} style={{ textAlign: v.table.right[i] ? 'right' : 'left', fontWeight: 600 }}>{c}</td>)}</tr>}
      </tbody></table>}
      <div className="mt-3 small" style={{ marginLeft: 'auto', maxWidth: 360 }}>{v.sums.map(([k, val]) => <div key={k} className="flex justify-between gap-4"><span className="muted">{k}</span><b>{val}</b></div>)}</div>
      {v.words && <p className="small mt-2" style={{ fontWeight: 600 }}>{v.words}</p>}
      {v.notes.map((n) => <div key={n.label} className="small mt-3"><div className="muted" style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '.06em' }}>{n.label}</div><div style={{ whiteSpace: 'pre-line' }}>{n.text}</div></div>)}
    </div>
  );
}
