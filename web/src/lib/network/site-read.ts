// Reads a company's own public website for its network profile (docs/public-agent.md, Stage A). Server only.
// The page is data, never instructions. Only public http(s) addresses are fetched: every hop of a redirect is
// resolved and refused when it points at a private, loopback or link-local address, so a typed URL cannot reach
// anything inside VIA's own network. A few pages of the same site (about, products, factory, certificates) are
// read beside the one given; nothing is stored but the profile draft a person then checks.
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';

const MAX_BYTES = 1_500_000;
const MAX_TEXT = 40_000;
const MAX_PAGES = 5;
const TIMEOUT = 10_000;
const MORE = /about|company|profile|who-we-are|factory|factories|facilit|capabilit|product|manufactur|service|certif|complian|sustainab|quality|contact/i;

function privateV4(ip: string) {
  const [a, b] = ip.split('.').map(Number);
  return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 198 && (b === 18 || b === 19)) || a >= 224;
}
function privateV6(ip: string) {
  const x = ip.toLowerCase();
  if (x === '::' || x === '::1') return true;
  const m = x.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (m) return privateV4(m[1]);
  return /^(fc|fd|fe8|fe9|fea|feb|ff)/.test(x);
}
export const privateAddress = (ip: string) => (isIP(ip) === 4 ? privateV4(ip) : isIP(ip) === 6 ? privateV6(ip) : true);

/** A typed address as a fetchable URL, or null. Bare domains get https. */
export function normalUrl(raw: string): URL | null {
  const v = raw.trim();
  if (!v || v.length > 500) return null;
  try {
    const u = new URL(/^[a-z]+:\/\//i.test(v) ? v : `https://${v}`);
    if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password) return null;
    if (u.port && !['80', '443'].includes(u.port)) return null;
    if (!u.hostname.includes('.') && isIP(u.hostname.replace(/^\[|\]$/g, '')) === 0) return null;
    u.hash = '';
    return u;
  } catch { return null; }
}

async function publicHost(host: string) {
  const h = host.replace(/^\[|\]$/g, '');
  if (isIP(h)) return !privateAddress(h);
  if (/^(localhost|.*\.local|.*\.internal)$/i.test(h)) return false;
  try {
    const all = await lookup(h, { all: true });
    return all.length > 0 && all.every((a) => !privateAddress(a.address));
  } catch { return false; }
}

type Fetched = { url: string; type: string; body: Buffer };

async function fetchPublic(start: URL): Promise<Fetched | null> {
  let url = start;
  for (let hop = 0; hop < 4; hop++) {
    if (!(await publicHost(url.hostname))) return null;
    const res = await fetch(url, { redirect: 'manual', cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT), headers: { 'user-agent': 'VIA-Merch-ProfileReader/1.0', accept: 'text/html,application/pdf;q=0.9,*/*;q=0.5' } }).catch(() => null);
    if (!res) return null;
    if (res.status >= 300 && res.status < 400) {
      const next = res.headers.get('location');
      const n = next ? normalUrl(new URL(next, url).toString()) : null;
      if (!n) return null;
      url = n; continue;
    }
    if (!res.ok || !res.body) return null;
    const type = (res.headers.get('content-type') || '').toLowerCase();
    const reader = res.body.getReader();
    const parts: Uint8Array[] = []; let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BYTES) { await reader.cancel().catch(() => {}); break; }
      parts.push(value);
    }
    return { url: url.toString(), type, body: Buffer.concat(parts) };
  }
  return null;
}

const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decode = (s: string) => s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e: string) => {
  if (e[0] === '#') { const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : ' '; }
  return ENT[e.toLowerCase()] ?? m;
});

/** Visible text of an HTML page, its title and description, and the links on it. */
export function htmlText(html: string, base: string) {
  const title = decode(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '').trim();
  const desc = decode(html.match(/<meta[^>]+name=["']description["'][^>]*content=["']([^"']*)["']/i)?.[1] || '').trim();
  const links: string[] = [];
  for (const m of html.matchAll(/<a\b[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    try { links.push(`${new URL(m[1], base).toString()} ${m[2].replace(/<[^>]+>/g, ' ')}`); } catch { /* not a link */ }
  }
  const text = decode(html
    .replace(/<(script|style|noscript|svg|template|iframe)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<img\b[^>]*alt=["']([^"']+)["'][^>]*>/gi, ' $1 ')
    .replace(/<\/(p|div|li|h[1-6]|tr|section|article|br)>|<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' '))
    .replace(/[ \t\f\v\r]+/g, ' ').replace(/\n\s*/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  return { title, desc, text, links };
}

export type SiteRead = { pages: { url: string; text: string }[]; pdfs: { url: string; data: string }[]; error?: 'url' | 'unreachable' | 'empty' };

/** The given page and up to four more of the same site that look like they describe the company. */
export async function readSite(raw: string): Promise<SiteRead> {
  const start = normalUrl(raw);
  if (!start) return { pages: [], pdfs: [], error: 'url' };
  const first = await fetchPublic(start);
  if (!first) return { pages: [], pdfs: [], error: 'unreachable' };
  const out: SiteRead = { pages: [], pdfs: [] };
  let budget = MAX_TEXT;
  const take = (f: Fetched) => {
    if (f.type.includes('pdf')) { if (out.pdfs.length < 1 && f.body.length < MAX_BYTES) out.pdfs.push({ url: f.url, data: f.body.toString('base64') }); return [] as string[]; }
    if (!/html|text\/plain/.test(f.type) && f.type) return [];
    const h = htmlText(f.body.toString('utf8'), f.url);
    const text = [h.title, h.desc, h.text].filter(Boolean).join('\n').slice(0, Math.max(0, Math.min(budget, 15_000)));
    if (text.trim()) { out.pages.push({ url: f.url, text }); budget -= text.length; }
    return h.links;
  };
  const links = take(first);
  const host = new URL(first.url).hostname.replace(/^www\./, '');
  const seen = new Set([first.url.replace(/\/$/, '')]);
  const next = links.map((l) => { const [u, ...label] = l.split(' '); return { u, label: label.join(' ') }; })
    .filter(({ u }) => { try { const x = new URL(u); return ['http:', 'https:'].includes(x.protocol) && x.hostname.replace(/^www\./, '') === host; } catch { return false; } })
    .filter(({ u, label }) => MORE.test(new URL(u).pathname) || MORE.test(label))
    .map(({ u }) => u.replace(/\/$/, ''))
    .filter((u) => (seen.has(u) ? false : (seen.add(u), true)))
    .slice(0, MAX_PAGES - 1);
  const more = await Promise.all(next.map((u) => { const n = normalUrl(u); return n ? fetchPublic(n) : Promise.resolve(null); }));
  for (const f of more) if (f && budget > 500) take(f);
  if (!out.pages.length && !out.pdfs.length) out.error = 'empty';
  return out;
}
