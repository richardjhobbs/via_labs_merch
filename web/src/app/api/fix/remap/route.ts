// POST /api/fix/remap: the visitor corrects how a column was read; the stored parsed table is analysed again and
// the drafts rewritten. Holder of the emailed link only; at most 5 fixes per run.
import { z } from 'zod';
import { reanalyse } from '@/lib/fixer/pipeline';
import { partiesFor, templateDraft } from '@/lib/fixer/drafts';
import { writeDrafts, type Spend } from '@/lib/fixer/model';
import { capState, getRun, recordSpend, saveResult } from '@/lib/fixer/store';
import { verify } from '@/lib/fixer/token';
import { profileReady, type Profile } from '@/lib/llm';
import { IDENTITY, MILESTONE_KEYS, type Field } from '@/lib/fixer/types';

export const runtime = 'nodejs';
export const maxDuration = 60;
const FIELDS = ['ignore', ...IDENTITY, ...MILESTONE_KEYS.flatMap((m) => [`${m}.plan`, `${m}.revised`, `${m}.actual`])];
const Body = z.object({ token: z.string().max(400), sheet: z.string().max(100), index: z.number().int().min(0).max(100), field: z.string().refine((f) => FIELDS.includes(f)) });

export async function POST(req: Request) {
  const p = Body.safeParse(await req.json().catch(() => null));
  if (!p.success) return Response.json({ error: 'form' }, { status: 400 });
  const id = verify('r', p.data.token);
  const run = id ? await getRun(id) : null;
  if (!run?.result) return Response.json({ error: 'expired' }, { status: 404 });
  const r = run.result;
  const fixes = r.notes.filter((n) => n === 'remap').length;
  if (fixes >= 5) return Response.json({ error: 'limit' }, { status: 429 });
  const a = reanalyse(r, p.data.sheet, p.data.index, p.data.field as Field);
  const parties = partiesFor(a.pos, a.flags, a.partyLang, r.locale);
  let drafts = parties.map((x) => templateDraft(x, a.pos, r.today));
  const spend: Spend = [];
  const { spent, cap } = await capState();
  const profile = r.profile as Profile;
  if (parties.length && profileReady(profile) && spent < cap) drafts = await writeDrafts(profile, parties, a.pos, r.today, spend).catch(() => drafts);
  await recordSpend(spend);
  const next = { ...r, wip: { ...r.wip, sheets: a.maps }, pos: a.pos, flags: a.flags, counts: a.counts, drafts, notes: [...r.notes, 'remap'] };
  await saveResult(run.id, next, Number(run.token_cost || 0) + spend.reduce((n, u) => n + u.cost, 0));
  return Response.json({ ok: true });
}
