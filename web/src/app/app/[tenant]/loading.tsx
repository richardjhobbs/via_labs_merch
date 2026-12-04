// Shown inside the workspace shell the moment a link is clicked, and prefetched with every rail link,
// so moving between pages never waits on a frozen screen while the server reads the next page.
const bar = (w: number | string, h = 14) => ({ height: h, width: w, maxWidth: '100%', background: 'var(--line2)', borderRadius: 6 });

export default function Loading() {
  return (
    <div className="max-w-5xl" aria-busy="true" style={{ animation: 'sb-blink 1.6s ease-in-out infinite' }}>
      <div style={bar(260, 28)} />
      <div className="grid gap-3 mt-5 grid-cols-2 md:grid-cols-4">
        {[0, 1, 2, 3].map((i) => <div key={i} className="card" style={{ minHeight: 72 }}><div style={bar('40%', 22)} /><div className="mt-2" style={bar('70%', 10)} /></div>)}
      </div>
      <div className="card mt-4" style={{ minHeight: 280 }}>
        {[0, 1, 2, 3, 4, 5].map((i) => <div key={i} className="mt-3" style={bar(`${90 - i * 9}%`)} />)}
      </div>
    </div>
  );
}
