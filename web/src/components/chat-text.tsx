// The agent's chat replies, shown as a person would write them: **bold** as bold, a "## heading" as a bold line and
// a markdown table as a table. Everything else stays the plain text it is (the bubble keeps line breaks). No HTML
// from the text is ever rendered: every piece goes in as a React text node.
import { Fragment, type ReactNode } from 'react';

const bold = (s: string, k: string): ReactNode[] => s.split(/(\*\*[^*\n]+\*\*)/g).filter(Boolean).map((p, i) => /^\*\*[^*\n]+\*\*$/.test(p) ? <b key={`${k}-${i}`}>{p.slice(2, -2)}</b> : <Fragment key={`${k}-${i}`}>{p.replace(/`([^`\n]+)`/g, '$1')}</Fragment>);
const cells = (l: string) => l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
const isRow = (l: string) => /^\s*\|.*\|\s*$/.test(l);
const isRule = (l: string) => /^\s*\|?[\s:|-]+\|?\s*$/.test(l) && l.includes('-');

export function ChatText({ text }: { text: string }) {
  const lines = text.split('\n'), out: ReactNode[] = [];
  let buf: string[] = [];
  const flush = (k: number) => { if (buf.length) { out.push(<Fragment key={`t${k}`}>{bold(buf.join('\n').replace(/^#{1,4}\s+(.+)$/gm, '**$1**').replace(/\*\*\*\*/g, ''), `t${k}`)}{'\n'}</Fragment>); buf = []; } };
  for (let i = 0; i < lines.length; i++) {
    if (isRow(lines[i]) && lines[i + 1] !== undefined && isRule(lines[i + 1])) {
      flush(i);
      const head = cells(lines[i]); const rows: string[][] = []; let j = i + 2;
      for (; j < lines.length && isRow(lines[j]); j++) rows.push(cells(lines[j]));
      out.push(<div key={`tb${i}`} style={{ overflowX: 'auto', whiteSpace: 'normal', margin: '4px 0' }}><table className="chat-table"><thead><tr>{head.map((h, c) => <th key={c}>{bold(h, `h${i}-${c}`)}</th>)}</tr></thead><tbody>{rows.map((r, n) => <tr key={n}>{head.map((_, c) => <td key={c}>{bold(r[c] || '', `c${i}-${n}-${c}`)}</td>)}</tr>)}</tbody></table></div>);
      i = j - 1; continue;
    }
    buf.push(lines[i]);
  }
  flush(lines.length);
  return <>{out}</>;
}
