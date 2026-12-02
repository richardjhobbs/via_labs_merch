// Queued fixer runs (over the daily cap, or larger than a quick run), taken from the pgmq queue merch_agent_runs by
// the minute drain. A run waits while the day's cap is spent; after 20 hours it runs on the rules alone so the
// result still arrives within the day. When done, the visitor gets the result email (they left the address at the
// gate). Returns false when the run should stay in the queue.
import type { Profile } from '@/lib/llm';
import { executeRun } from './run';
import { capState, failRun, getRun, leadEmail } from './store';
import { mailResult } from './notify';

export async function runQueued(runId: string, budgetMs: number): Promise<boolean> {
  const run = await getRun(runId);
  if (!run || run.status !== 'queued' || !run.pending) return true;          // gone, expired or already run
  const { spent, cap } = await capState();
  const waited = Date.now() - new Date(run.created_at).getTime();
  const overCap = spent >= cap;
  if (overCap && waited < 20 * 3600_000) return false;
  const p = run.pending;
  try {
    const result = await executeRun({ runId: run.id, grid: p.grid, chat: p.chat, shots: [], today: p.today, tz: p.tz, locale: p.locale, profile: run.profile as Profile, notes: p.notes.filter((n) => n === 'shots_unread'), budgetMs, modelOff: overCap });
    const lead = await leadEmail(run.lead_id);
    if (lead?.email) await mailResult(lead.email, run.id, new Date(run.expires_at), result);
  } catch (e) {
    console.error('[fixer] queued run failed', run.id, e instanceof Error ? e.message : String(e));
    await failRun(run.id);
  }
  return true;
}
