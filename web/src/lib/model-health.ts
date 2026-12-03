// The model key is the one dependency every agent shares, and a dead key fails quietly (an expired Anthropic
// key ran for five days in Nov 2026 before a demo found it). Hourly, the drain looks at the last hour of
// agent_runs: if Claude calls are failing on the key and none succeeded, VIA Labs gets one email a day.
import { supabaseAdmin } from '@/lib/supabase/server';
import { notifyVia } from '@/lib/helpdesk/desk';
import { isKeyError } from '@/lib/llm';

const KEY = 'model_key_alert_at';

export async function checkModelKey(): Promise<boolean> {
  const sb = supabaseAdmin();
  const since = new Date(Date.now() - 70 * 60_000).toISOString();
  const { data: runs } = await sb.from('agent_runs').select('model, error').like('model', 'claude%').gte('created_at', since).limit(200);
  const bad = (runs || []).filter((r) => isKeyError(r.error as string | null)).length;
  const ok = (runs || []).filter((r) => !r.error).length;
  if (!bad || ok) return false;
  const { data: last } = await sb.from('app_config').select('value').eq('key', KEY).maybeSingle();
  if (last?.value && Date.now() - new Date(last.value as string).getTime() < 24 * 3600_000) return false;
  const at = new Date().toISOString();
  await sb.from('app_config').upsert({ key: KEY, value: at, updated_at: at });
  await notifyVia('VIA Merch: the Anthropic key is being rejected', [
    `${bad} Claude call${bad === 1 ? '' : 's'} in the last hour failed with "invalid x-api-key" and none succeeded, so the agents (Mira chat, briefs, summaries, scheduled runs) are not answering.`,
    'Create a key in the Anthropic Console, set ANTHROPIC_API_KEY in the Vercel project via-labs-merch-sanj (Production), and redeploy. This email repeats once a day until the key works.',
  ], '/admin');
  return true;
}
