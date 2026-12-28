// The model key is the one dependency every agent shares, and a dead key fails quietly (an expired Anthropic
// key ran for five days in Nov 2026 before a demo found it). Hourly, the drain looks at the last hour of
// agent_runs: if Claude calls are failing on the key, or because the account has no credit left (18 Dec 2026),
// and none succeeded, VIA Labs gets one email a day.
import { supabaseAdmin } from '@/lib/supabase/server';
import { sendMail, brandedHtml } from '@/lib/mail';

const KEY = 'model_key_alert_at';

export async function checkModelKey(): Promise<boolean> {
  const sb = supabaseAdmin();
  const since = new Date(Date.now() - 70 * 60_000).toISOString();
  // counts over the whole window, not a sample, so a busy hour cannot hide a failure or a recovery
  const runs = () => sb.from('agent_runs').select('id', { count: 'exact', head: true }).like('model', 'claude%').gte('created_at', since);
  const [{ count: key }, { count: credit }, { count: ok }] = await Promise.all([runs().ilike('error', '%invalid x-api-key%'), runs().ilike('error', '%credit balance is too low%'), runs().is('error', null)]);
  const bad = (key || 0) + (credit || 0);
  if (!bad || ok) return false;
  const { data: last } = await sb.from('app_config').select('value').eq('key', KEY).maybeSingle();
  if (last?.value && Date.now() - new Date(last.value as string).getTime() < 24 * 3600_000) return false;
  const to = process.env.ADMIN_NOTIFY_EMAIL;
  if (!to) return false;
  const subject = credit ? 'VIA Merch: the Anthropic account is out of credit' : 'VIA Merch: the Anthropic key is being rejected';
  const paragraphs = [
    `${bad} Claude call${bad === 1 ? '' : 's'} in the last hour failed with "${credit ? 'Your credit balance is too low' : 'invalid x-api-key'}" and none succeeded, so the agents (chat, briefs, summaries, scheduled runs) are not answering.`,
    credit
      ? 'Add credit in the Anthropic Console (Billing) and switch on auto-reload. This email repeats once a day until calls succeed.'
      : 'Create a key in the Anthropic Console, set ANTHROPIC_API_KEY in the Vercel project via-labs-merch-sanj (Production), and redeploy. This email repeats once a day until the key works.',
  ];
  const url = `${process.env.NEXT_PUBLIC_APP_URL || 'https://merch.getvia.xyz'}/admin`;
  const r = await sendMail({ to, subject, text: `${paragraphs.join('\n\n')}\n\n${url}`, html: brandedHtml({ title: subject, paragraphs, cta: { label: 'Open the console', url } }) });
  if ((r as { skipped?: boolean })?.skipped) return false;
  // stamped only after the mail went, so a failed send is tried again next hour
  const at = new Date().toISOString();
  await sb.from('app_config').upsert({ key: KEY, value: at, updated_at: at });
  return true;
}
