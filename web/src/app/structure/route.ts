// /structure: the agent architecture schematic (lib/structure-doc.ts) behind one password (lib/structure-gate.ts).
// A route, not a page: the schematic is a self-contained document with its own styles. Never linked from the app.
import { getTranslations } from 'next-intl/server';
import { STRUCTURE_DOC } from '@/lib/structure-doc';
import { COOKIE, PER_IP_A_DAY, ALL_A_DAY, cookieOk, cookieValue, hitKey, passOk } from '@/lib/structure-gate';
import { hit } from '@/lib/fixer/store';

export const dynamic = 'force-dynamic';

const HEAD = { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow' };
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const cookieOf = (req: Request) => (req.headers.get('cookie') || '').split(/;\s*/).find((c) => c.startsWith(COOKIE + '='))?.slice(COOKIE.length + 1);

async function form(error?: 'wrong' | 'tooMany', status = 200) {
  const t = await getTranslations('structure');
  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex, nofollow"><title>VIA Merch</title>
<style>
:root{--bg:#f5f6f8;--card:#fff;--ink:#161a23;--muted:#596273;--line:#d3d8e2;--go:#2748c9;--bad:#a12a2a}
@media (prefers-color-scheme: dark){:root{--bg:#0f1218;--card:#171b25;--ink:#e7eaf1;--muted:#99a2b4;--line:#2d3444;--go:#93a8ff;--bad:#ff9d9d;color-scheme:dark}}
*{box-sizing:border-box}html,body{height:100%}body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.5 system-ui,-apple-system,'Segoe UI',sans-serif;display:flex;align-items:center;justify-content:center;padding:16px}
form{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:24px;width:100%;max-width:340px;display:flex;flex-direction:column;gap:12px}
h1{font-size:18px;margin:0}label{font-size:13px;color:var(--muted)}
input{font:inherit;padding:10px 12px;border:1px solid var(--line);border-radius:7px;background:var(--bg);color:var(--ink);width:100%}
button{font:inherit;font-weight:600;padding:10px 12px;border-radius:7px;border:1.5px solid var(--go);background:var(--go);color:var(--card);cursor:pointer}
button[disabled]{opacity:.6;cursor:default}input:focus-visible,button:focus-visible{outline:2px solid var(--go);outline-offset:2px}
p{margin:0;color:var(--bad);font-size:13.5px}
</style></head><body>
<form method="post" action="/structure" id="f">
<h1>${esc(t('title'))}</h1>
${error ? `<p role="alert">${esc(t(error))}</p>` : ''}
<label for="pw">${esc(t('password'))}</label>
<input id="pw" name="pw" type="password" autocomplete="current-password" required autofocus>
<button id="go">${esc(t('open'))}</button>
</form>
<script>document.getElementById('f').addEventListener('submit',function(){var b=document.getElementById('go');b.disabled=true;b.textContent='…'});</script>
</body></html>`;
  return new Response(html, { status, headers: HEAD });
}

export async function GET(req: Request) {
  if (cookieOk(cookieOf(req))) return new Response(STRUCTURE_DOC, { headers: HEAD });
  return form();
}

export async function POST(req: Request) {
  const pw = String((await req.formData().catch(() => null))?.get('pw') || '').slice(0, 64);
  const ip = (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || req.headers.get('x-real-ip') || 'unknown';
  // every attempt counts, right or wrong: per address, and over all addresses so many machines gain nothing
  // a counter that cannot be reached refuses the attempt: the gate never opens uncounted
  const allowed = await (async () => (await hit('ip', hitKey('structure:' + ip), PER_IP_A_DAY)) && (await hit('ip', hitKey('structure:all'), ALL_A_DAY)))().catch((e) => { console.error('[structure]', e); return false; });
  if (!allowed) return form('tooMany', 429);
  if (!passOk(pw)) return form('wrong', 401);
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  // a browser-session cookie, like every sign-in here
  return new Response(null, { status: 303, headers: { location: '/structure', 'cache-control': 'no-store', 'set-cookie': `${COOKIE}=${cookieValue()}; Path=/structure; HttpOnly; SameSite=Lax${secure}` } });
}
