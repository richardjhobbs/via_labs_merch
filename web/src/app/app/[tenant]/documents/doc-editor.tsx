'use client';
// The editor of one export document while it is a draft: the header, the invoice lines by colour and size, the
// packing list by carton run, charges and the printed texts. The totals are worked out here with the same code
// the server uses (lib/tradedocs/types.ts). Nothing is stored until Save, and it cannot be sent for approval
// with unsaved changes. "Copy the factory's figures" fills the table from the factory's file as it was read.
import { useEffect, useMemo, useRef, useState } from 'react';
import { SubmitButton } from '@/components/submit-button';
import { cartonCount, cash, dpOf, emptyCarton, emptyLine, lineAmount, r3, sumSizes, totalsOf, type Carton, type DocData, type DocLine } from '@/lib/tradedocs/types';
import { fillFromFactory } from '@/lib/tradedocs/build';
import type { ReadFactory } from '@/lib/tradedocs/read';
import { saveDoc, submitDoc } from './actions';

type Props = {
  slug: string; id: string; number: string; issueDate: string; dueDate: string; currency: string; formatId: string; data: DocData;
  formats: { id: string; name: string }[]; suggest: string; factory: ReadFactory | null; factoryFile: string | null; canSubmit: boolean; hasParty: boolean; saved: string; langs: { code: string; name: string }[]; lastNote: string; L: Record<string, string>;
};
const cell = { padding: '3px 5px', minWidth: 0 } as const;
// One box of a table. While the person types it shows exactly what they typed (so "4." can become "4.85" and a
// discount can start with a minus); the document takes the figure at every key, and the box shows the stored
// figure again once they leave it.
function Cell({ v, on, w, right, ro, max }: { v: string | number | null; on: (v: string) => void; w?: number; right?: boolean; ro?: boolean; max?: number }) {
  const [typed, setTyped] = useState<string | null>(null);
  return <input className="input" style={{ ...cell, width: w ?? '100%', textAlign: right ? 'right' : undefined, background: ro ? 'var(--paper)' : undefined }} inputMode={right ? 'decimal' : undefined} maxLength={max} value={typed ?? v ?? ''} readOnly={ro} onChange={(e) => { setTyped(e.target.value); on(e.target.value); }} onBlur={() => setTyped(null)} />;
}
const LIMIT: Partial<Record<keyof DocData, number>> = { title: 80, packing_title: 80, consignee: 600, notify: 600, po: 80, ref: 80, lc_no: 80, payment_terms: 200, incoterm: 12, incoterm_place: 80, origin: 80, vessel: 120, bl_no: 80, container: 120, pol: 80, pod: 80, destination: 80, marks: 600, declaration: 1200, bank: 1200, notes: 1200, signatory: 120 };
const fmt = (s: string, p: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(p[k] ?? ''));

export function DocEditor(p: Props) {
  const { L } = p;
  const [d, setD] = useState<DocData>(p.data);
  const [head, setHead] = useState({ number: p.number, issue_date: p.issueDate, due_date: p.dueDate, currency: p.currency, format: p.formatId });
  const [sizesText, setSizesText] = useState(p.data.sizes.join(', '));
  const [extraText, setExtraText] = useState(p.data.extra.map((e) => `${e.label}: ${e.value}`).join('\n'));
  const [dirty, setDirty] = useState(false);
  const [filled, setFilled] = useState<{ n: number; unmatched: string[]; sizes: string[] } | null>(null);
  const [lost, setLost] = useState<{ list: string; n: number } | null>(null);
  // after Save the page comes back with what the server stored: show that, and nothing is unsaved
  const mark = useRef(p.saved);
  useEffect(() => {
    if (p.saved === mark.current) return;
    mark.current = p.saved;
    setD(p.data); setHead({ number: p.number, issue_date: p.issueDate, due_date: p.dueDate, currency: p.currency, format: p.formatId });
    setSizesText(p.data.sizes.join(', ')); setExtraText(p.data.extra.map((e) => `${e.label}: ${e.value}`).join('\n')); setDirty(false); setFilled(null); setLost(null);
  }, [p.saved, p.data, p.number, p.issueDate, p.dueDate, p.currency, p.formatId]);
  const dp = dpOf(head.currency), $ = (v: number) => cash(v, head.currency);
  const t = useMemo(() => totalsOf(d, dp), [d, dp]);
  const set = (patch: Partial<DocData>) => { setD((x) => ({ ...x, ...patch })); setDirty(true); };
  const setH = (patch: Partial<typeof head>) => { setHead((x) => ({ ...x, ...patch })); setDirty(true); };
  const num = (v: string) => { const n = Number(v.replace(/,/g, '')); return Number.isFinite(n) ? n : 0; };
  const orNull = (v: string) => (v.trim() === '' ? null : num(v));
  const line = (i: number, patch: Partial<DocLine>) => set({ lines: d.lines.map((l, k) => { if (k !== i) return l; const n = { ...l, ...patch }; const s = sumSizes(n.sizes); return s ? { ...n, qty: s } : n; }) });
  const carton = (i: number, patch: Partial<Carton>) => set({ cartons: d.cartons.map((c, k) => { if (k !== i) return c; const n = { ...c, ...patch }; const s = sumSizes(n.sizes); return s ? { ...n, pcs: s } : n; }) });
  const sizeOf = (m: Record<string, number>, s: string, v: string) => { const n = Math.max(0, Math.round(num(v))); const out = { ...m }; if (n) out[s] = n; else delete out[s]; return out; };
  // The sizes are taken when the person leaves the box. A size renamed in place keeps its pieces; a size taken
  // out takes its pieces with it, and the person is told how many.
  const applySizes = (text: string) => {
    const next = [...new Set(text.split(/[,;\n]+/).map((x) => x.trim().slice(0, 20)).filter(Boolean))].slice(0, 30), old = d.sizes;
    if (next.join('|') === old.join('|')) return;
    const to: Record<string, string> = {};
    if (next.length === old.length) old.forEach((s, i) => { to[s] = next[i]; }); else for (const s of old) if (next.includes(s)) to[s] = s;
    const move = (m: Record<string, number>) => Object.fromEntries(Object.entries(m).filter(([s]) => to[s]).map(([s, n]) => [to[s], n]));
    let gone = 0;
    const lines = d.lines.map((l) => { const sz = move(l.sizes), had = sumSizes(l.sizes), now = sumSizes(sz); gone += now ? had - now : 0; return { ...l, sizes: sz, qty: now || l.qty }; });
    const cartons = d.cartons.map((c) => { const sz = move(c.sizes), now = sumSizes(sz); return { ...c, sizes: sz, pcs: now || c.pcs }; });
    setLost(gone > 0 ? { list: old.filter((s) => !to[s]).join(', '), n: gone } : null);
    set({ sizes: next, lines, cartons });
  };
  const applyExtra = (text: string) => { setExtraText(text); set({ extra: text.split('\n').map((l) => { const i = l.indexOf(':'); return i > 0 ? { label: l.slice(0, i).trim(), value: l.slice(i + 1).trim() } : null; }).filter((x): x is { label: string; value: string } => !!x && !!x.label && !!x.value) }); };
  const copyFactory = () => { if (!p.factory) return; const r = fillFromFactory(d, p.factory); setD(r.data); setSizesText(r.data.sizes.join(', ')); setFilled({ n: r.filled, unmatched: r.unmatched, sizes: r.newSizes }); setDirty(true); };
  const F = (k: keyof DocData, label: string, o: { area?: boolean; type?: string; span?: boolean } = {}) => (
    <label className="f" style={{ margin: 0, gridColumn: o.span ? '1 / -1' : undefined }}><span>{label}</span>
      {o.area ? <textarea className="input" rows={3} maxLength={LIMIT[k]} value={String(d[k] ?? '')} onChange={(e) => set({ [k]: e.target.value } as Partial<DocData>)} /> : <input className="input" type={o.type || 'text'} maxLength={LIMIT[k]} value={String(d[k] ?? '')} onChange={(e) => set({ [k]: e.target.value } as Partial<DocData>)} />}
    </label>);
  const grid = { display: 'grid', gap: 10, gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))' } as const;
  const In = (v: string | number | null, on: (v: string) => void, o: { w?: number; right?: boolean; ro?: boolean; max?: number } = {}) => <Cell v={v} on={on} w={o.w} right={o.right} ro={o.ro} max={o.max} />;

  return (
    <div className="grid gap-4">
      <div className="card"><h2 style={{ fontSize: 15 }}>{L.head}</h2>
        <div className="mt-3" style={grid}>
          <label className="f" style={{ margin: 0 }}><span>{L.number}</span><div className="flex gap-1"><input className="input" maxLength={40} value={head.number} placeholder={p.suggest} onChange={(e) => setH({ number: e.target.value })} />{!head.number && <button type="button" className="btn sm nowrap" onClick={() => setH({ number: p.suggest })}>{fmt(L.useNumber, { number: p.suggest })}</button>}</div></label>
          <label className="f" style={{ margin: 0 }}><span>{L.issueDate}</span><input className="input" type="date" value={head.issue_date} onChange={(e) => setH({ issue_date: e.target.value })} /></label>
          <label className="f" style={{ margin: 0 }}><span>{L.dueDate}</span><input className="input" type="date" value={head.due_date} onChange={(e) => setH({ due_date: e.target.value })} /></label>
          <label className="f" style={{ margin: 0 }}><span>{L.currency}</span><input className="input" maxLength={3} value={head.currency} onChange={(e) => setH({ currency: e.target.value.toUpperCase() })} /></label>
          <label className="f" style={{ margin: 0 }}><span>{L.format}</span><select className="input" value={head.format} onChange={(e) => setH({ format: e.target.value })}><option value="">{L.formatAuto}</option>{p.formats.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</select></label>
          {F('title', L.title)}{F('packing_title', L.packingTitle)}
          <label className="f" style={{ margin: 0 }}><span>{L.secondLang}</span><select className="input" value={d.second_lang} onChange={(e) => set({ second_lang: e.target.value })}><option value="">{L.secondNone}</option>{p.langs.map((x) => <option key={x.code} value={x.code}>{x.name}</option>)}</select></label>
        </div>
        <p className="small muted mt-2">{L.secondHelp}</p>
      </div>

      <div className="card"><h2 style={{ fontSize: 15 }}>{L.parties}</h2>
        <div className="mt-3" style={grid}>
          <label className="f" style={{ margin: 0 }}><span>{L.sellerName}</span><input className="input" value={d.seller.name} onChange={(e) => set({ seller: { ...d.seller, name: e.target.value } })} /></label>
          <label className="f" style={{ margin: 0 }}><span>{L.sellerTax}</span><input className="input" value={d.seller.tax_id} onChange={(e) => set({ seller: { ...d.seller, tax_id: e.target.value } })} /></label>
          <label className="f" style={{ margin: 0 }}><span>{L.buyerName}</span><input className="input" maxLength={200} value={d.buyer.name} onChange={(e) => set({ buyer: { ...d.buyer, name: e.target.value } })} /></label>
          <label className="f" style={{ margin: 0 }}><span>{L.buyerTax}</span><input className="input" maxLength={80} value={d.buyer.tax_id} onChange={(e) => set({ buyer: { ...d.buyer, tax_id: e.target.value } })} /></label>
          <label className="f" style={{ margin: 0 }}><span>{L.sellerAddress}</span><textarea className="input" rows={3} value={d.seller.address} onChange={(e) => set({ seller: { ...d.seller, address: e.target.value } })} /></label>
          <label className="f" style={{ margin: 0 }}><span>{L.buyerAddress}</span><textarea className="input" rows={3} value={d.buyer.address} onChange={(e) => set({ buyer: { ...d.buyer, address: e.target.value } })} /></label>
          {F('consignee', L.consignee, { area: true })}{F('notify', L.notify, { area: true })}
        </div>
      </div>

      <div className="card"><h2 style={{ fontSize: 15 }}>{L.shipment}</h2>
        <div className="mt-3" style={grid}>
          {F('po', L.po)}{F('ref', L.ref)}{F('lc_no', L.lc)}{F('payment_terms', L.terms)}{F('incoterm', L.incoterm)}{F('incoterm_place', L.incotermPlace)}{F('origin', L.origin)}
          {F('vessel', L.vessel)}{F('bl_no', L.bl)}{F('container', L.container)}{F('pol', L.pol)}{F('pod', L.pod)}{F('destination', L.destination)}{F('etd', L.etd, { type: 'date' })}{F('eta', L.eta, { type: 'date' })}
          {F('marks', L.marks, { area: true })}
        </div>
      </div>

      {p.factory && <div id="factory" className="card" style={{ borderColor: 'var(--agent-line)' }}>
        <h2 style={{ fontSize: 15 }}>{L.factoryTitle}</h2>
        <p className="small muted mt-1">{fmt(L.factoryRead, { file: p.factoryFile || '', cartons: p.factory.cartons.reduce((a, c) => a + Math.max(0, c.to - c.from + 1), 0), pcs: p.factory.cartons.reduce((a, c) => a + Math.max(0, c.to - c.from + 1) * c.pcs, 0) || p.factory.lines.reduce((a, l) => a + l.qty, 0) })}</p>
        <button type="button" className="btn primary sm mt-2" onClick={copyFactory}>{L.factoryCopy}</button>
        {filled && <div className="small mt-2"><p>{fmt(L.factoryFilled, { n: filled.n })}</p>{!!filled.sizes.length && <p>{fmt(L.factorySizes, { list: filled.sizes.join(', ') })}</p>}{!!filled.unmatched.length && <p style={{ color: 'var(--crit)' }}>{fmt(L.factoryUnmatched, { list: filled.unmatched.join('; ') })}</p>}<p className="muted">{L.factoryCheck}</p></div>}
      </div>}

      <div className="card"><h2 style={{ fontSize: 15 }}>{L.lines}</h2>
        <label className="f mt-3" style={{ maxWidth: 520 }}><span>{L.sizes}</span><input className="input" value={sizesText} placeholder="S, M, L, XL" onChange={(e) => setSizesText(e.target.value)} onBlur={(e) => applySizes(e.target.value)} /></label>
        {lost && <p className="small mt-1" style={{ color: 'var(--crit)' }}>{fmt(L.sizesLost, lost)}</p>}
        <div className="tw" style={{ overflowX: 'auto' }}><table className="t" style={{ minWidth: 760 + d.sizes.length * 56 }}><thead><tr><th>{L.cPo}</th><th>{L.cStyle}</th><th style={{ minWidth: 170 }}>{L.cDescription}</th><th>{L.cColour}</th><th>{L.cComposition}</th><th>{L.cHs}</th>{d.sizes.map((s) => <th key={s} style={{ textAlign: 'right' }}>{s}</th>)}<th style={{ textAlign: 'right' }}>{L.cQty}</th><th>{L.cUnit}</th><th style={{ textAlign: 'right' }}>{L.cPrice}</th><th style={{ textAlign: 'right' }}>{L.cAmount}</th><th /></tr></thead><tbody>
          {d.lines.map((l, i) => <tr key={i}>
            <td style={cell}>{In(l.po, (v) => line(i, { po: v }), { w: 80 })}</td><td style={cell}>{In(l.style, (v) => line(i, { style: v }), { w: 90 })}</td><td style={cell}>{In(l.description, (v) => line(i, { description: v }))}</td><td style={cell}>{In(l.colour, (v) => line(i, { colour: v }), { w: 100 })}</td><td style={cell}>{In(l.composition, (v) => line(i, { composition: v }), { w: 120 })}</td><td style={cell}>{In(l.hs, (v) => line(i, { hs: v }), { w: 84 })}</td>
            {d.sizes.map((s) => <td key={s} style={cell}>{In(l.sizes[s] || '', (v) => line(i, { sizes: sizeOf(l.sizes, s, v) }), { w: 52, right: true })}</td>)}
            <td style={cell}>{In(l.qty || '', (v) => line(i, { qty: Math.max(0, r3(num(v))) }), { w: 70, right: true, ro: sumSizes(l.sizes) > 0 })}</td><td style={cell}>{In(l.unit, (v) => line(i, { unit: v }), { w: 50 })}</td><td style={cell}>{In(l.price || '', (v) => line(i, { price: Math.max(0, num(v)) }), { w: 74, right: true })}</td>
            <td style={{ ...cell, textAlign: 'right', whiteSpace: 'nowrap', paddingTop: 9 }}>{$(lineAmount(l, dp))}</td><td style={cell}><button type="button" className="btn sm" aria-label={L.remove} title={L.remove} onClick={() => set({ lines: d.lines.filter((_, k) => k !== i) })}>×</button></td>
          </tr>)}
          {!d.lines.length && <tr><td colSpan={11 + d.sizes.length} className="muted">{L.noLines}</td></tr>}
        </tbody></table></div>
        <button type="button" className="btn sm mt-2" onClick={() => set({ lines: [...d.lines, { ...emptyLine(), po: d.po, style: d.lines[d.lines.length - 1]?.style || '', description: d.lines[d.lines.length - 1]?.description || '', composition: d.lines[d.lines.length - 1]?.composition || '', hs: d.lines[d.lines.length - 1]?.hs || '', price: d.lines[d.lines.length - 1]?.price || 0 }] })}>{L.addLine}</button>
      </div>

      <div className="card"><h2 style={{ fontSize: 15 }}>{L.cartons}</h2><p className="small muted mt-1">{L.cartonsHelp}</p>
        <div className="tw mt-2" style={{ overflowX: 'auto' }}><table className="t" style={{ minWidth: 800 + d.sizes.length * 56 }}><thead><tr><th>{L.kFrom}</th><th>{L.kTo}</th><th>{L.cStyle}</th><th>{L.cColour}</th>{d.sizes.map((s) => <th key={s} style={{ textAlign: 'right' }}>{s}</th>)}<th style={{ textAlign: 'right' }}>{L.kPcs}</th><th style={{ textAlign: 'right' }}>{L.kTotal}</th><th style={{ textAlign: 'right' }}>{L.kNw}</th><th style={{ textAlign: 'right' }}>{L.kGw}</th><th>{L.kDims}</th><th /></tr></thead><tbody>
          {d.cartons.map((c, i) => <tr key={i}>
            <td style={cell}>{In(c.from || '', (v) => carton(i, { from: Math.max(0, Math.round(num(v))) }), { w: 62, right: true })}</td><td style={cell}>{In(c.to || '', (v) => carton(i, { to: Math.max(0, Math.round(num(v))) }), { w: 62, right: true })}</td><td style={cell}>{In(c.style, (v) => carton(i, { style: v }), { w: 90, max: 80 })}</td><td style={cell}>{In(c.colour, (v) => carton(i, { colour: v }), { w: 110, max: 80 })}</td>
            {d.sizes.map((s) => <td key={s} style={cell}>{In(c.sizes[s] || '', (v) => carton(i, { sizes: sizeOf(c.sizes, s, v) }), { w: 52, right: true })}</td>)}
            <td style={cell}>{In(c.pcs || '', (v) => carton(i, { pcs: Math.max(0, Math.round(num(v))) }), { w: 62, right: true, ro: sumSizes(c.sizes) > 0 })}</td><td style={{ ...cell, textAlign: 'right', paddingTop: 9 }}>{(cartonCount(c) * c.pcs).toLocaleString('en-US')}</td>
            <td style={cell}>{In(c.nw ?? '', (v) => carton(i, { nw: orNull(v) }), { w: 62, right: true })}</td><td style={cell}>{In(c.gw ?? '', (v) => carton(i, { gw: orNull(v) }), { w: 62, right: true })}</td>
            <td style={{ ...cell, whiteSpace: 'nowrap' }}>{In(c.l ?? '', (v) => carton(i, { l: orNull(v) }), { w: 48, right: true })} × {In(c.w ?? '', (v) => carton(i, { w: orNull(v) }), { w: 48, right: true })} × {In(c.h ?? '', (v) => carton(i, { h: orNull(v) }), { w: 48, right: true })}</td>
            <td style={cell}><button type="button" className="btn sm" aria-label={L.remove} title={L.remove} onClick={() => set({ cartons: d.cartons.filter((_, k) => k !== i) })}>×</button></td>
          </tr>)}
          {!d.cartons.length && <tr><td colSpan={11 + d.sizes.length} className="muted">{L.noCartons}</td></tr>}
        </tbody></table></div>
        <button type="button" className="btn sm mt-2" onClick={() => { const last = d.cartons[d.cartons.length - 1]; set({ cartons: [...d.cartons, last ? { ...last, from: last.to + 1, to: last.to + 1 + (last.to - last.from) } : emptyCarton(1)] }); }}>{L.addCarton}</button>
      </div>

      <div className="card"><h2 style={{ fontSize: 15 }}>{L.other}</h2>
        <div className="mt-3 grid gap-2" style={{ maxWidth: 520 }}>
          <span className="small" style={{ fontWeight: 500, color: 'var(--fg2)' }}>{L.charges}</span>
          {d.charges.map((c, i) => <div key={i} className="flex gap-1">{In(c.label, (v) => set({ charges: d.charges.map((x, k) => (k === i ? { ...x, label: v } : x)) }))}{In(c.amount || '', (v) => set({ charges: d.charges.map((x, k) => (k === i ? { ...x, amount: num(v) } : x)) }), { w: 110, right: true })}<button type="button" className="btn sm" aria-label={L.remove} title={L.remove} onClick={() => set({ charges: d.charges.filter((_, k) => k !== i) })}>×</button></div>)}
          <div><button type="button" className="btn sm" onClick={() => set({ charges: [...d.charges, { label: '', amount: 0 }] })}>{L.addCharge}</button></div>
        </div>
        <div className="mt-3" style={{ ...grid, gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))' }}>
          <label className="f" style={{ margin: 0 }}><span>{L.extra}</span><textarea className="input" rows={3} value={extraText} placeholder={L.extraHint} onChange={(e) => applyExtra(e.target.value)} /></label>
          {F('bank', L.bank, { area: true })}{F('declaration', L.declaration, { area: true })}{F('notes', L.notes, { area: true })}{F('signatory', L.signatory)}
        </div>
      </div>

      <div className="card" style={{ position: 'sticky', bottom: 8, zIndex: 5, boxShadow: '0 -2px 12px rgba(0,0,0,.08)' }}>
        <div className="flex gap-4 flex-wrap items-center small">
          <span><b>{t.qty.toLocaleString('en-US')}</b> {L.tPieces}</span><span><b>{head.currency} {$(t.total)}</b></span>
          {!!d.cartons.length && <><span><b>{t.cartons.toLocaleString('en-US')}</b> {L.tCartons}</span><span style={{ color: t.packed !== t.qty ? 'var(--crit)' : undefined }}><b>{t.packed.toLocaleString('en-US')}</b> {L.tPacked}</span><span>{t.nw} / {t.gw} kg</span><span>{t.cbm} CBM</span></>}
          <div className="flex gap-2 items-center flex-wrap" style={{ marginLeft: 'auto' }}>
            {dirty && <span className="pill warn">{L.unsaved}</span>}
            <form action={saveDoc}><input type="hidden" name="tenant" value={p.slug} /><input type="hidden" name="id" value={p.id} /><input type="hidden" name="data" value={JSON.stringify(d)} /><input type="hidden" name="number" value={head.number} /><input type="hidden" name="issue_date" value={head.issue_date} /><input type="hidden" name="due_date" value={head.due_date} /><input type="hidden" name="currency" value={head.currency} /><input type="hidden" name="format" value={head.format} /><SubmitButton className="btn primary">{L.save}</SubmitButton></form>
          </div>
        </div>
        <form action={submitDoc} className="flex gap-3 items-center flex-wrap small mt-3 pt-3" style={{ borderTop: '1px solid var(--line2)' }}><input type="hidden" name="tenant" value={p.slug} /><input type="hidden" name="id" value={p.id} />
          <label className="f" style={{ margin: 0, flex: '1 1 100%' }}><span>{L.noteLabel}</span><textarea className="input" name="note" rows={2} required maxLength={500} defaultValue={p.lastNote} placeholder={L.notePlaceholder} /></label>
          <label className="flex gap-2 items-center"><input type="checkbox" name="send" defaultChecked={p.hasParty} disabled={!p.hasParty} />{L.sendToo}</label>
          <SubmitButton className="btn" disabled={dirty || !p.canSubmit}>{L.submit}</SubmitButton>
          <span className="muted">{dirty ? L.saveFirst : !p.canSubmit ? L.fixFirst : L.submitHelp}</span>
        </form>
      </div>
    </div>
  );
}
