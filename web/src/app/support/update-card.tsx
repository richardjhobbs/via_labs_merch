import type { Update } from '@/lib/helpdesk/updates';
import { parseUpdate, firstSentence, type UpdateImage } from '@/lib/helpdesk/update-format';

const label = { font: '500 11px var(--mono)', letterSpacing: '.08em', textTransform: 'uppercase' as const, color: 'var(--muted)' };

function Img({ im }: { im: UpdateImage }) {
  return (
    <figure className="mt-3" style={{ margin: "12px 0 0" }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={im.url} alt={im.caption} style={{ display: 'block', width: '100%', maxWidth: 680, height: 'auto', border: '1px solid var(--line)', borderRadius: 8 }} />
      {im.caption && <figcaption className="muted small mt-1">{im.caption}</figcaption>}
    </figure>
  );
}

// One update. Short (the desk's latest three): headline, one line of summary, the lead image small, linking to the
// full text. Full: the summary, the lead image, then each section numbered under its headline, points with theirs.
export function UpdateCard({ u, locale, labels, short = false, href }: { u: Update; locale: string; labels: { isNew: string; onRequest: string; onRequestNote: string }; short?: boolean; href?: string }) {
  const p = parseUpdate(u.body);
  const head = (
    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
      <span style={label}>U{u.number}</span>
      {u.unread && <span className="pill agent">{labels.isNew}</span>}
      {u.locked && <span className="pill warn">{labels.onRequest}</span>}
      <span className="muted small ml-auto">{new Date(u.published_at).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' })}</span>
    </div>
  );
  if (short) {
    return (
      <a href={href ? `${href}#u${u.number}` : undefined} className="card" style={{ padding: '12px 14px', opacity: u.locked ? 0.85 : 1, display: 'flex', gap: 14, alignItems: 'flex-start', color: 'inherit', textDecoration: 'none' }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          {head}
          <b className="block mt-1" style={{ letterSpacing: '-.01em' }}>{u.title}</b>
          {p.summary && <p className="small mt-1" style={{ color: 'var(--fg2)' }}>{firstSentence(p.summary)}</p>}
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {p.hero && <img src={p.hero.url} alt="" style={{ width: 120, height: 72, objectFit: 'cover', borderRadius: 6, border: '1px solid var(--line)', flex: 'none' }} />}
      </a>
    );
  }
  let n = 0;
  return (
    <article id={`u${u.number}`} className="card" style={{ padding: '18px 20px', opacity: u.locked ? 0.85 : 1, scrollMarginTop: 16 }}>
      {head}
      <h2 className="mt-2" style={{ fontSize: 20, lineHeight: 1.25, letterSpacing: '-.02em', fontWeight: 600 }}>{u.title}</h2>
      {p.summary && <p className="mt-2" style={{ fontSize: 15, lineHeight: 1.55, color: 'var(--fg2)' }}>{p.summary}</p>}
      {p.hero && <Img im={p.hero} />}
      {p.sections.map((s, i) => {
        const numbered = !!(s.heading || s.items.length);
        if (numbered) n++;
        return (
          <section key={i} className="mt-5" style={numbered ? { borderTop: '1px solid var(--line)', paddingTop: 12 } : undefined}>
            {numbered && <div style={label}><span style={{ color: 'var(--accent)', fontWeight: 700 }}>{String(n).padStart(2, '0')}</span>&nbsp;&nbsp;{s.heading}</div>}
            {s.paras.map((t, j) => <p key={j} className="mt-2" style={{ fontSize: 14, lineHeight: 1.6, color: numbered ? 'var(--fg2)' : 'var(--fg)' }}>{t}</p>)}
            {!!s.items.length && (
              <ul className="mt-2 grid gap-2" style={{ listStyle: 'none', padding: 0 }}>
                {s.items.map((it, j) => (
                  <li key={j} style={{ display: 'grid', gridTemplateColumns: '14px 1fr', fontSize: 14, lineHeight: 1.55 }}>
                    <span style={{ color: 'var(--accent)', fontSize: 9, paddingTop: 5 }}>■</span>
                    <span>{it.lead && <b>{it.lead}. </b>}<span style={{ color: 'var(--fg2)' }}>{it.text}</span></span>
                  </li>
                ))}
              </ul>
            )}
            {s.images.map((im, j) => <Img key={j} im={im} />)}
          </section>
        );
      })}
      {!!p.buttons.length && (
        <div className="mt-5 flex flex-wrap gap-2" style={{ borderTop: '1px solid var(--line)', paddingTop: 14 }}>
          {p.buttons.map((b, i) => <a key={i} href={b.url} target="_blank" rel="noopener" className={i ? 'btn' : 'btn primary'}>{b.label}</a>)}
        </div>
      )}
      {u.locked && <p className="muted small mt-4">{labels.onRequestNote}</p>}
    </article>
  );
}
