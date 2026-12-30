// Refreshes the Supabase session on every request and enforces the idle rule:
// a session that has not been seen for IDLE_MINUTES is signed out, and the
// person asks for a new code. Public routes pass through.
// VIA Labs platform admins (merch.platform_admins) are exempt (founder, 4 Dec 2026): no idle sign-out,
// and their auth cookies persist across browser restarts (ADMIN_COOKIE_DAYS). Everyone else keeps the rule.
// Latency note: functions and this middleware are pinned to sin1 (vercel.json) because the
// database is in ap-southeast-1; from iad1 every query cost a 230 ms round trip.
import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

const IDLE_MINUTES = 120;
const ADMIN_COOKIE_DAYS = 400;
const PUBLIC = [/^\/$/, /^\/login/, /^\/auth\//, /^\/invite\//, /^\/request-access/, /^\/api\/network-signup$/, /^\/trust/, /^\/privacy/, /^\/terms/, /^\/api\/(webhooks|jobs|mcp|health|watch)/, /^\/api\/media\/update$/, /^\/legal/, /^\/fix(\/|$)/, /^\/api\/fix\//, /^\/fix-samples\//, /^\/structure$/, /^\/how-it-works$/, /^\/149e9513-01fa-4fb0-aad4-566afd725d1b\// /* Vercel BotID challenge and proxy (botid/next/config) */];

export async function middleware(req: NextRequest) {
  const path = req.nextUrl.pathname;
  // The support desk has its own host (support.getvia.xyz) on the same project: its front door is /support.
  if (path === '/' && /^support\./i.test(req.headers.get('host') || '')) { const u = req.nextUrl.clone(); u.pathname = '/support'; return NextResponse.redirect(u); }
  if (PUBLIC.some((re) => re.test(path))) return NextResponse.next();

  // the root layout paints the workspace's night background before the workspace layout has loaded (no white flash)
  req.headers.delete('x-merch-ws');
  if (path.startsWith('/app/')) req.headers.set('x-merch-ws', 'ws'); else if (path.startsWith('/admin') || path.startsWith('/support')) req.headers.set('x-merch-ws', 'console');
  let res = NextResponse.next({ request: req });
  const sb = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    db: { schema: 'merch' },
    cookieOptions: { path: '/', sameSite: 'lax', secure: process.env.NODE_ENV === 'production', httpOnly: true },
    cookies: {
      getAll: () => req.cookies.getAll(),
      setAll: (list) => {
        list.forEach(({ name, value }) => req.cookies.set(name, value));
        res = NextResponse.next({ request: req });
        list.forEach(({ name, value, options }) => res.cookies.set(name, value, { ...options, maxAge: undefined, expires: undefined }));
      },
    },
  });

  const { data: { user } } = await sb.auth.getUser();
  if (!user) return redirectToLogin(req, path);

  // platform admins: no idle rule, persistent auth cookies (RLS lets a person read only their own admin row)
  const { data: admin } = await sb.from('platform_admins').select('user_id').eq('user_id', user.id).maybeSingle();
  if (admin) {
    const keep = { path: '/', sameSite: 'lax' as const, secure: process.env.NODE_ENV === 'production', httpOnly: true, maxAge: ADMIN_COOKIE_DAYS * 86_400 };
    for (const c of req.cookies.getAll()) if (c.name.startsWith('sb-')) res.cookies.set(c.name, c.value, keep);
    return res;
  }

  // idle check against merch.sessions (one row per Supabase session id)
  const { data: { session } } = await sb.auth.getSession();
  const sid = sessionIdOf(session?.access_token);
  if (sid) {
    const { data: row } = await sb.from('sessions').select('last_seen_at, ended_at').eq('session_id', sid).maybeSingle();
    const now = Date.now();
    if (row?.ended_at) { await sb.auth.signOut({ scope: 'local' }); return redirectToLogin(req, path, 'ended'); }
    if (row && now - new Date(row.last_seen_at).getTime() > IDLE_MINUTES * 60_000) {
      await sb.from('sessions').update({ ended_at: new Date().toISOString(), ended_reason: 'idle' }).eq('session_id', sid);
      await sb.auth.signOut({ scope: 'local' });   // this session only: the desk host and other devices have their own
      return redirectToLogin(req, path, 'idle');
    }
    // touch at most once a minute to keep writes low
    if (!row || now - new Date(row.last_seen_at).getTime() > 60_000) {
      await sb.from('sessions').upsert({ user_id: user.id, session_id: sid, last_seen_at: new Date().toISOString(), user_agent: req.headers.get('user-agent')?.slice(0, 200) }, { onConflict: 'session_id' });
    }
  }
  return res;
}

function sessionIdOf(jwt?: string) {
  if (!jwt) return null;
  try { return JSON.parse(atob(jwt.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).session_id as string; } catch { return null; }
}

function redirectToLogin(req: NextRequest, next: string, reason?: string) {
  const url = req.nextUrl.clone();
  url.pathname = '/login'; url.search = '';
  url.searchParams.set('next', next + (req.nextUrl.search || ''));
  if (reason) url.searchParams.set('reason', reason);
  return NextResponse.redirect(url);
}

// Node runtime so the middleware runs in the function region (sin1, next to the database) instead of at the edge.
export const config = { runtime: 'nodejs', matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|jpeg|webp|svg|ico|txt|xml|mp4|webm|vtt)).*)'] };
