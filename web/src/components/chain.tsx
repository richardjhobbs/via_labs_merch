// A chain of messages, newest first (founder, 30 Dec 2026: the latest message is at the top, where a person reads
// and acts): theirs on the left, ours on the right, original text with the English rendering, and the files that
// came with each message under it.
export type ChainMsg = { id: string; direction: 'in' | 'out'; sender_name: string | null; role?: string | null; lang: string | null; text: string; text_en: string | null; stream: string | null; received_at: string; sent_at: string | null; files?: { id: string; filename: string }[] };

export function Chain({ messages, tz, labels }: { messages: ChainMsg[]; tz: string; labels: { original: string; awaiting: string; us: string } }) {
  return (
    <div className="grid gap-2">
      {messages.map((m) => {
        const out = m.direction === 'out', en = m.text_en && m.text_en !== m.text;
        return (
          <div key={m.id} className={out ? 'ml-auto' : ''} style={{ maxWidth: '88%' }}>
            <div className="small muted mb-1" style={{ textAlign: out ? 'right' : 'left' }}>{out ? `${labels.us} · ${m.sender_name || ''}` : `${m.sender_name || ''}${m.role ? ` · ${m.role}` : ''}`} · {new Date(m.received_at).toLocaleString('en-GB', { timeZone: tz, day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}{m.stream ? ` · ${m.stream}` : ''}{out && m.sent_at === null && <> <span className="pill warn">{labels.awaiting}</span></>}</div>
            <div className="p-3 small" style={{ background: out ? 'var(--surface)' : 'var(--accent)', color: out ? 'inherit' : 'var(--on-accent)', border: out ? '1px solid var(--line)' : 0, borderRadius: 10, whiteSpace: 'pre-wrap' }}>
              {en ? m.text_en : m.text}
              {en && <details className="mt-2" style={{ opacity: .85 }}><summary style={{ cursor: 'pointer', fontSize: 11 }}>{labels.original} ({m.lang})</summary><div className="mt-1" style={{ whiteSpace: 'pre-wrap' }}>{m.text}</div></details>}
            </div>
            {!!m.files?.length && <div className="flex gap-2 flex-wrap mt-1" style={{ justifyContent: out ? 'flex-end' : 'flex-start' }}>{m.files.map((f) => <a key={f.id} className="btn sm" href={`/api/attachments/file?id=${f.id}`} target="_blank" rel="noopener">{f.filename}</a>)}</div>}
          </div>
        );
      })}
    </div>
  );
}
