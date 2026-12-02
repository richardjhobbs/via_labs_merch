// Every threshold and limit of the WIP fixer (/fix) in one place. Approved by Richard on 2 Dec 2026:
// US$20 a day for all fixer model calls, 3 runs per IP per day. The rest is from the build spec.

export const AT_RISK_DAYS = 7;            // "At risk": due within this many days, no actual, no confirmation in the chat
export const UNANSWERED_WORKING_DAYS = 2; // "Unanswered": no reply after this many working days (Mon to Fri)
export const NEAR_DAYS = 14;              // "Unclear": a blank or unreadable date on a milestone due within this many days
export const CHAT_DAYS = 90;              // the chat is read for the most recent 90 days only
export const RESULT_DAYS = 7;             // results and the email link live 7 days

export const MAX_WIP_BYTES = 4 * 1024 * 1024;
export const MAX_CHAT_BYTES = 10 * 1024 * 1024;
export const MAX_SHOTS = 10;
export const MAX_ROWS = 2000;
export const MAX_SHOT_EDGE = 1600;        // screenshots are scaled down in the browser before upload

export const RUNS_PER_IP_PER_DAY = 3;
export const RUNS_PER_EMAIL_PER_DAY = 5;
export const DAILY_CAP_USD_DEFAULT = 20;  // merch.app_config 'fixer_daily_cap_usd' overrides
export const RUN_TARGET_USD = 0.10;

// A run must finish inside the function limit (Hobby: 60 s). Past this budget the model steps are skipped
// or the run is queued and emailed.
export const RUN_BUDGET_MS = 50_000;
export const QUEUE_ROWS_OVER = 400;       // more WIP rows than this, or a long chat, goes to the queue
export const QUEUE_CHAT_MESSAGES_OVER = 1500;

export const PREVIEW_FULL_ITEMS = 3;
