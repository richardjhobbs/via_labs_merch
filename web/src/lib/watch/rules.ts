// Merch Watch rules (founder, 13 Dec 2026; migration 0049). Plain code over one company's signals: counts, flags
// and durations from merch.watch_rollup(), never company content. Each rule gives at most one finding per company;
// a rule that stops firing resolves its finding. Titles and actions are written for VIA Labs, from numbers only.
export type Signals = Record<string, number | boolean | string | null>;
export type Severity = 'watch' | 'act';
export type Finding = { kind: string; severity: Severity; title: string; action: string; evidence: Record<string, unknown> };
export type Health = 'good' | 'watch' | 'act';

const n = (s: Signals, k: string) => (typeof s[k] === 'number' ? (s[k] as number) : Number(s[k]) || 0);
const has = (s: Signals, k: string) => s[k] !== null && s[k] !== undefined;
const pl = (x: number, one: string, many = `${one}s`) => `${x} ${x === 1 ? one : many}`;

type Rule = { kind: string; area: 'plumbing' | 'agent' | 'flow' | 'use' | 'setup' | 'support'; demo?: boolean; check: (s: Signals) => Omit<Finding, 'kind'> | null };

// `demo: true` marks rules that still apply to a demo company (the plumbing and the agent); usage rules do not.
export const RULES: Rule[] = [
  { kind: 'model_key', area: 'agent', demo: true, check: (s) => n(s, 'key_errors_24h') > 0
    ? { severity: 'act', title: `${pl(n(s, 'key_errors_24h'), 'agent run')} rejected on the model key in 24 hours`, action: 'Check ANTHROPIC_API_KEY in Vercel (via-labs-merch-sanj) and redeploy.', evidence: { key_errors_24h: n(s, 'key_errors_24h') } } : null },
  { kind: 'agent_errors', area: 'agent', demo: true, check: (s) => {
    const runs = n(s, 'runs_24h'), err = n(s, 'run_errors_24h') - n(s, 'key_errors_24h');
    if (runs < 5 || err / runs < 0.2) return null;
    return { severity: err / runs >= 0.5 ? 'act' : 'watch', title: `${err} of ${runs} agent runs failed in 24 hours`, action: 'Read the errors in agent_runs for this company and open a fix.', evidence: { runs_24h: runs, run_errors_24h: err } };
  } },
  { kind: 'chat_slow', area: 'agent', demo: true, check: (s) => has(s, 'chat_p95_ms_24h') && n(s, 'chat_runs_24h') >= 5 && n(s, 'chat_p95_ms_24h') > 60_000
    ? { severity: 'watch', title: `Chat answers slow: 95th percentile ${Math.round(n(s, 'chat_p95_ms_24h') / 1000)} s`, action: 'Look at the slowest chat runs and the tools they called.', evidence: { chat_p95_ms_24h: n(s, 'chat_p95_ms_24h'), chat_runs_24h: n(s, 'chat_runs_24h') } } : null },
  { kind: 'channel_broken', area: 'plumbing', demo: true, check: (s) => n(s, 'channels_broken') > 0
    ? { severity: 'act', title: `${pl(n(s, 'channels_broken'), 'connection')} needs signing in again`, action: 'Ask the member who connected it to reconnect on the Connections page.', evidence: { channels_broken: n(s, 'channels_broken') } } : null },
  { kind: 'mail_stale', area: 'plumbing', demo: true, check: (s) => n(s, 'mail_stale') > 0
    ? { severity: 'act', title: `${pl(n(s, 'mail_stale'), 'mailbox')} connected but not read for 6 hours`, action: 'Check the drain log and the channel error for this company.', evidence: { mail_stale: n(s, 'mail_stale') } } : null },
  { kind: 'inbound_stuck', area: 'plumbing', demo: true, check: (s) => n(s, 'messages_unprocessed_1h') > 0
    ? { severity: 'act', title: `${pl(n(s, 'messages_unprocessed_1h'), 'incoming message')} not processed after an hour`, action: 'Check the merch_inbound queue depth and the drain errors.', evidence: { messages_unprocessed_1h: n(s, 'messages_unprocessed_1h') } } : null },
  { kind: 'reads_failing', area: 'plumbing', demo: true, check: (s) => n(s, 'records_failed_7d') + n(s, 'records_pending_1h') > 0
    ? { severity: n(s, 'records_failed_7d') >= 3 || n(s, 'records_pending_1h') > 0 ? 'act' : 'watch', title: `Documents not read: ${n(s, 'records_failed_7d')} failed in 7 days, ${n(s, 'records_pending_1h')} waiting over an hour`, action: 'Check the read-record job and retry the reads.', evidence: { records_failed_7d: n(s, 'records_failed_7d'), records_pending_1h: n(s, 'records_pending_1h') } } : null },
  { kind: 'approved_unsent', area: 'plumbing', demo: true, check: (s) => n(s, 'drafts_approved_unsent') > 0 || n(s, 'send_failed_open') > 0
    ? { severity: n(s, 'send_failed_open') > 0 ? 'act' : 'watch', title: `${pl(n(s, 'drafts_approved_unsent'), 'approved reply', 'approved replies')} not sent after an hour${n(s, 'send_failed_open') ? `, ${pl(n(s, 'send_failed_open'), 'failed send')}` : ''}`, action: 'Usually no connected mailbox for the sender or no contact address. Check the drafts\' routes.', evidence: { drafts_approved_unsent: n(s, 'drafts_approved_unsent'), send_failed_open: n(s, 'send_failed_open') } } : null },
  { kind: 'cost_spike', area: 'agent', demo: true, check: (s) => n(s, 'cost_24h') > 2 && n(s, 'cost_24h') > 3 * n(s, 'cost_7d_avg')
    ? { severity: 'watch', title: `Model spend $${n(s, 'cost_24h').toFixed(2)} in 24 hours, ${n(s, 'cost_7d_avg') ? `${(n(s, 'cost_24h') / n(s, 'cost_7d_avg')).toFixed(1)}x` : 'well above'} the 7-day average`, action: 'Look for a run loop or a large import in agent_runs.', evidence: { cost_24h: n(s, 'cost_24h'), cost_7d_avg: n(s, 'cost_7d_avg') } } : null },
  { kind: 'queue_stale', area: 'flow', check: (s) => n(s, 'drafts_queued_48h') > 0
    ? { severity: n(s, 'drafts_queued_48h') >= 5 ? 'act' : 'watch', title: `${pl(n(s, 'drafts_queued_48h'), 'draft')} waiting for approval over 48 hours (oldest ${Math.round(n(s, 'oldest_queued_h') / 24)} days)`, action: 'Ask the owner whether the queue reaches the right people, or whether gates are set too tight.', evidence: { drafts_queued: n(s, 'drafts_queued'), drafts_queued_48h: n(s, 'drafts_queued_48h'), oldest_queued_h: n(s, 'oldest_queued_h') } } : null },
  { kind: 'drafts_rejected', area: 'flow', check: (s) => {
    const rej = n(s, 'drafts_rejected_7d'), decided = rej + n(s, 'drafts_approved_7d');
    if (decided < 5 || rej / decided < 0.4) return null;
    return { severity: 'watch', title: `${rej} of ${decided} drafts rejected in 7 days`, action: 'The agent is missing what this company wants: review the soul and lessons with the owner.', evidence: { drafts_rejected_7d: rej, drafts_decided_7d: decided } };
  } },
  { kind: 'drafts_edited', area: 'flow', check: (s) => {
    const ed = n(s, 'drafts_edited_7d'), decided = n(s, 'drafts_rejected_7d') + n(s, 'drafts_approved_7d');
    if (decided < 5 || ed / decided < 0.6) return null;
    return { severity: 'watch', title: `${ed} of ${decided} drafts edited before approval in 7 days`, action: 'Check that edits are turning into lessons the owner confirms.', evidence: { drafts_edited_7d: ed, drafts_decided_7d: decided } };
  } },
  { kind: 'alerts_escalated', area: 'flow', check: (s) => n(s, 'alerts_escalated') >= 3
    ? { severity: 'watch', title: `${n(s, 'alerts_escalated')} silence alerts escalated to managers and still open`, action: 'Nobody is chasing: ask the owner who covers these suppliers.', evidence: { alerts_open: n(s, 'alerts_open'), alerts_escalated: n(s, 'alerts_escalated') } } : null },
  { kind: 'no_owner', area: 'setup', check: (s) => n(s, 'owners') === 0
    ? { severity: 'act', title: n(s, 'people') ? 'No owner on the account' : 'Nobody has joined the account yet', action: n(s, 'invites_pending') ? 'The invite is still open: remind the person or resend it from the console.' : 'Invite an owner from the console.', evidence: { owners: 0, people: n(s, 'people'), invites_pending: n(s, 'invites_pending'), age_days: n(s, 'age_days') } } : null },
  { kind: 'no_channel', area: 'setup', check: (s) => n(s, 'age_days') >= 3 && n(s, 'people') > 0 && n(s, 'channels_connected') === 0
    ? { severity: 'watch', title: `No mailbox or channel connected after ${n(s, 'age_days')} days`, action: 'Offer the owner a set-up call: without a channel the agent sees no mail.', evidence: { channels_connected: 0, age_days: n(s, 'age_days') } } : null },
  { kind: 'invites_stale', area: 'setup', check: (s) => n(s, 'invites_stale') > 0
    ? { severity: 'watch', title: `${pl(n(s, 'invites_stale'), 'invite')} unanswered for over a week`, action: 'Ask the owner whether these people still need access.', evidence: { invites_stale: n(s, 'invites_stale'), invites_pending: n(s, 'invites_pending') } } : null },
  { kind: 'parties_no_contact', area: 'setup', check: (s) => n(s, 'parties_no_contact') >= 3
    ? { severity: 'watch', title: `${n(s, 'parties_no_contact')} customers or suppliers with no contact`, action: 'Mail from them cannot be recognised: suggest adding contacts.', evidence: { parties_no_contact: n(s, 'parties_no_contact') } } : null },
  { kind: 'owner_quiet', area: 'use', check: (s) => has(s, 'owner_last_seen_days') && n(s, 'owner_last_seen_days') >= 7
    ? { severity: n(s, 'owner_last_seen_days') >= 14 ? 'act' : 'watch', title: `Owner last signed in ${n(s, 'owner_last_seen_days')} days ago`, action: 'Check in with the owner.', evidence: { owner_last_seen_days: n(s, 'owner_last_seen_days'), active_people_7d: n(s, 'active_people_7d') } } : null },
  { kind: 'account_quiet', area: 'use', check: (s) => n(s, 'age_days') >= 7 && n(s, 'people') > 0 && n(s, 'active_people_7d') === 0
    ? { severity: 'act', title: 'Nobody signed in for 7 days', action: 'The account has gone quiet: call the owner.', evidence: { people: n(s, 'people'), active_people_7d: 0, age_days: n(s, 'age_days') } } : null },
  { kind: 'dev_unused', area: 'use', check: (s) => s.dev_track === true && n(s, 'age_days') >= 14 && n(s, 'styles_30d') === 0 && n(s, 'records_30d') === 0
    ? { severity: 'watch', title: 'Development track on, no styles or files in 30 days', action: 'Show the owner Start from a tech pack, or switch the track off.', evidence: { styles_30d: 0, records_30d: 0 } } : null },
  { kind: 'brief_unused', area: 'use', check: (s) => s.addon_brief === true && n(s, 'age_days') >= 14 && n(s, 'records_30d') === 0
    ? { severity: 'watch', title: 'Brief to tech pack paid for, no files in 30 days', action: 'Show the owner how to drop a brief on the assistant.', evidence: { records_30d: 0 } } : null },
  { kind: 'support_waiting', area: 'support', demo: true, check: (s) => n(s, 'tickets_waiting_on_via') > 0
    ? { severity: 'act', title: `${pl(n(s, 'tickets_waiting_on_via'), 'support conversation')} waiting on VIA Labs over 24 hours`, action: 'Answer in /admin/support.', evidence: { tickets_waiting_on_via: n(s, 'tickets_waiting_on_via') } } : null },
];

export function evaluate(s: Signals): Finding[] {
  const demo = s.demo === true;
  return RULES.filter((r) => !demo || r.demo).flatMap((r) => { const f = r.check(s); return f ? [{ kind: r.kind, ...f }] : []; });
}

export function healthOf(findings: { severity: Severity }[]): Health {
  return findings.some((f) => f.severity === 'act') ? 'act' : findings.length ? 'watch' : 'good';
}

export const AREA_OF = Object.fromEntries(RULES.map((r) => [r.kind, r.area])) as Record<string, Rule['area']>;
