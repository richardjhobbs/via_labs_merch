// Sign-up to join the VIA network without the full workspace (lib/network/join.ts). Saves the sign-up as an
// access request (source 'network'), makes sure the person has a sign-in, and sends the sign-in code; the
// company is created only after the code is verified (/join/finish). BotID, a honeypot and daily limits per
// address and per email keep it from being scripted.
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createClient } from '@supabase/supabase-js';
import { checkBotId } from 'botid/server';
import { supabaseAdmin } from '@/lib/supabase/server';
import { hit } from '@/lib/fixer/store';
import { hashKey } from '@/lib/fixer/token';
import { JOIN_KINDS, JOIN_SOURCE, SIGNUPS_PER_IP_PER_DAY, SIGNUPS_PER_EMAIL_PER_DAY } from '@/lib/join-network';

export const runtime = 'nodejs';

const Body = z.object({
  company: z.string().trim().min(2).max(120), kind: z.enum(JOIN_KINDS), name: z.string().trim().min(2).max(80),
  email: z.string().trim().toLowerCase().email().max(120), country: z.string().trim().max(60).optional(),
  url: z.string().max(200).optional().transform((v) => { const s = (v || '').trim(); return s ? (/^https?:[/][/]/i.test(s) ? s : 'https://' + s) : ''; }),
  fax: z.string().optional(),
});

export async function POST(req: Request) {
  const bot = await checkBotId();
  if (bot.isBot) return NextResponse.json({ ok: false, error: 'bot' }, { status: 403 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ ok: false, error: 'fields' }, { status: 400 });
  const d = parsed.data;
  if (d.fax) return NextResponse.json({ ok: true, id: crypto.randomUUID() });
  const ip = (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || req.headers.get('x-real-ip') || 'unknown';
  try {
    if (!(await hit('ip', hashKey(`join:${ip}`), SIGNUPS_PER_IP_PER_DAY)) || !(await hit('email', hashKey(`join:${d.email}`), SIGNUPS_PER_EMAIL_PER_DAY))) {
      return NextResponse.json({ ok: false, error: 'limit' }, { status: 429 });
    }
  } catch { return NextResponse.json({ ok: false, error: 'failed' }, { status: 503 }); }

  const admin = supabaseAdmin();
  const { data: row, error } = await admin.from('access_requests').insert({
    company: d.company, kind: d.kind, name: d.name, email: d.email, country: d.country || null, url: d.url || null,
    message: 'Join the VIA network (network only)', source: JOIN_SOURCE,
  }).select('id').single();
  if (error || !row) return NextResponse.json({ ok: false, error: 'failed' }, { status: 500 });

  // a person new to Merch gets a sign-in; someone who already has one keeps it
  const { error: uErr } = await admin.auth.admin.createUser({ email: d.email, email_confirm: true });
  if (uErr && !/already|registered|exists/i.test(uErr.message)) return NextResponse.json({ ok: false, error: 'failed' }, { status: 500 });
  const anon = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false } });
  const { error: oErr } = await anon.auth.signInWithOtp({ email: d.email, options: { shouldCreateUser: false } });
  if (oErr) return NextResponse.json({ ok: false, error: /rate|seconds/i.test(oErr.message) ? 'wait' : 'failed' }, { status: 500 });
  return NextResponse.json({ ok: true, id: row.id });
}
