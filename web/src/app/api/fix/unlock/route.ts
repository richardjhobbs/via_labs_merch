// POST /api/fix/unlock: the email gate after the preview. Checks the browser's run key, 5 runs per email per day,
// records the lead (merch.access_requests, source 'fixer'), emails the visitor the signed result link (or, for a
// queued run, the drain emails it when the run is done) and tells Richard. The tick box is the only marketing consent.
import { z } from 'zod';
import { RUNS_PER_EMAIL_PER_DAY } from '@/lib/fixer/constants';
import { mailResult, notifyLead } from '@/lib/fixer/notify';
import { createLead, getRun, hit } from '@/lib/fixer/store';
import { hashKey, verify } from '@/lib/fixer/token';

export const runtime = 'nodejs';
const Body = z.object({
  runId: z.string().uuid(), key: z.string().max(400), email: z.string().email().max(120), name: z.string().trim().min(1).max(80), company: z.string().trim().min(1).max(120),
  role: z.enum(['merchandiser', 'senior', 'manager', 'owner', 'other']), consent: z.boolean(), fax: z.string().max(200).optional(),
});

export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: 'form' }, { status: 400 });
  const b = parsed.data;
  if (b.fax) return Response.json({ ok: true });                       // honeypot
  if (verify('p', b.key) !== b.runId) return Response.json({ error: 'form' }, { status: 403 });
  const run = await getRun(b.runId);
  if (!run || run.status === 'failed') return Response.json({ error: 'generic' }, { status: 404 });
  if (run.lead_id) return Response.json({ ok: true });                 // one lead per run; the link went out already
  if (!(await hit('email', hashKey(b.email), RUNS_PER_EMAIL_PER_DAY))) return Response.json({ error: 'email' }, { status: 429 });
  const r = run.result;
  const stats = { pos: run.counts?.pos ?? 0, factories: run.counts?.factories ?? 0, flags: run.counts?.flags ?? 0, languages: r?.languages ?? [], late: run.counts?.late ?? 0, exfRisk: run.counts?.exfRisk ?? 0, rows: r?.wip.rows ?? 0, status: run.status };
  await createLead({ email: b.email, name: b.name, company: b.company, role: b.role, consent: b.consent, runId: run.id, stats, country: run.country });
  if (run.status === 'done' && r) await mailResult(b.email, run.id, new Date(run.expires_at), r);
  await notifyLead({ company: b.company, name: b.name, email: b.email, role: b.role, consent: b.consent, stats, country: run.country });
  return Response.json({ ok: true });
}
