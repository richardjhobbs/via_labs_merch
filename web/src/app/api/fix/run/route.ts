// POST /api/fix/run: one WIP fixer run, streamed as server-sent events (start, step, done, error).
// The body is the parsed WIP grid, the parsed chat and scaled screenshots; the visitor's files never reach the
// server. Order of checks: BotID (before anything else, and before any model call), shape and size, the header,
// 3 runs per IP per day, then the daily cap and size: over the cap or too large, the run is queued and emailed.
import { checkBotId } from 'botid/server';
import { profileForCountry } from '@/lib/llm';
import { checkGrid } from '@/lib/fixer/grid';
import { mapGrid } from '@/lib/fixer/pipeline';
import { executeRun } from '@/lib/fixer/run';
import { capState, createRun, enqueue, failRun, hit } from '@/lib/fixer/store';
import { hashKey, sign } from '@/lib/fixer/token';
import { previewOf } from '@/lib/fixer/preview';
import { isFixLocale } from '@/lib/fixer/locale-names';
import { CHAT_DAYS, MAX_SHOTS, QUEUE_CHAT_MESSAGES_OVER, QUEUE_ROWS_OVER, RUNS_PER_IP_PER_DAY } from '@/lib/fixer/constants';
import { addDays, diffDays } from '@/lib/fixer/dates';
import type { Chat } from '@/lib/fixer/types';

export const runtime = 'nodejs';
export const maxDuration = 60;

const json = (body: unknown, status = 200) => Response.json(body, { status });

function checkChat(c: unknown, today: string): Chat | null {
  if (!c || typeof c !== 'object') return null;
  const x = c as Chat;
  if (!Array.isArray(x.messages) || x.messages.length > 20000) return null;
  const since = addDays(today, -CHAT_DAYS);
  const messages = x.messages.filter((m) => m && typeof m.text === 'string' && typeof m.sender === 'string' && typeof m.at === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(m.at))
    .map((m) => ({ i: 0, at: m.at, day: m.at.slice(0, 10), sender: m.sender.slice(0, 80), text: m.text.slice(0, 4000) }))
    .filter((m) => m.day >= since && m.day <= addDays(today, 1)).map((m, i) => ({ ...m, i }));
  if (!messages.length) return null;
  const platform = ['whatsapp', 'wechat', 'screenshot', 'text'].includes(x.platform) ? x.platform : 'text';
  return { platform, messages, people: [...new Set(messages.map((m) => m.sender))], dateOrder: x.dateOrder === 'md' ? 'md' : 'dm', dropped: 0 };
}

export async function POST(req: Request) {
  const bot = await checkBotId();
  if (bot.isBot) return json({ error: 'bot' }, 403);
  let body: { grid?: unknown; chat?: unknown; shots?: unknown; today?: string; tz?: string; locale?: string };
  try { body = await req.json(); } catch { return json({ error: 'generic' }, 400); }
  const grid = checkGrid(body.grid);
  if (!grid) return json({ error: 'type' }, 400);
  const serverDay = new Date().toISOString().slice(0, 10);
  // today is the visitor's own date (their time zone), within a day of the server's
  const today = typeof body.today === 'string' && /^\d{4}-\d\d-\d\d$/.test(body.today) && Math.abs(diffDays(body.today, serverDay)) <= 1 ? body.today : serverDay;
  const tz = typeof body.tz === 'string' ? body.tz.slice(0, 60) : 'UTC';
  const locale: string = isFixLocale(body.locale) ? body.locale : 'en';
  const chat = checkChat(body.chat, today);
  const shots = Array.isArray(body.shots) ? body.shots.filter((s): s is string => typeof s === 'string' && /^data:image\/(jpeg|png|webp);base64,/.test(s) && s.length < 1_500_000) : [];
  if (shots.length > MAX_SHOTS) return json({ error: 'shots' }, 400);
  const maps = mapGrid(grid);
  if (!maps.length) return json({ error: 'header' }, 400);

  const ip = (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || req.headers.get('x-real-ip') || 'unknown';
  if (!(await hit('ip', hashKey(ip), RUNS_PER_IP_PER_DAY))) return json({ error: 'limit' }, 429);

  const country = req.headers.get('x-vercel-ip-country');
  const profile = profileForCountry(country);
  const rows = maps.reduce((n, m) => n + (grid.sheets.find((s) => s.name === m.sheet)?.rows.length || 0) - m.dataStart, 0);
  const { spent, cap } = await capState();
  if (spent >= cap || rows > QUEUE_ROWS_OVER || (chat?.messages.length || 0) > QUEUE_CHAT_MESSAGES_OVER) {
    // the parsed input waits in the run row (never the files); screenshots cannot wait, so they are dropped
    const notes = [...(spent >= cap ? ['capped'] : ['large']), ...(shots.length ? ['shots_unread'] : [])];
    const run = await createRun({ locale, tz, country, profile, status: 'queued', pending: { grid, chat, today, tz, locale, notes } });
    await enqueue(run.id);
    return json({ queued: true, runId: run.id, key: sign('p', run.id, run.expiresAt) });
  }

  const run = await createRun({ locale, tz, country, profile, status: 'running' });
  const key = sign('p', run.id, run.expiresAt);
  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: string, data: unknown) => controller.enqueue(enc.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      send('start', { runId: run.id });
      try {
        const result = await executeRun({ runId: run.id, grid, chat, shots, today, tz, locale, profile }, (s) => send('step', s));
        send('done', { runId: run.id, key, preview: previewOf(result) });
      } catch (e) {
        // never log the inputs; the message only
        console.error('[fixer] run failed', run.id, e instanceof Error ? e.message : String(e));
        await failRun(run.id);
        send('error', { error: 'generic' });
      } finally { controller.close(); }
    },
  });
  return new Response(stream, { headers: { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-cache, no-transform', 'x-accel-buffering': 'no' } });
}
