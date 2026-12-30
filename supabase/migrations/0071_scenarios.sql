-- Scenario tests (founder, 30 Dec 2026): the core behaviours of the agent, run through the real inbound pipeline on
-- VIA's own test company and judged in code. One row per scenario per run. Service role only: no policy, like
-- fixer_runs; the console page reads it after requireAdmin().
create table merch.scenario_runs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references merch.tenants(id) on delete cascade,
  batch uuid not null,
  key text not null,
  order_id uuid references merch.orders(id) on delete set null,
  po text not null,
  step smallint not null default 0,
  status text not null default 'running' check (status in ('running', 'pass', 'fail')),
  message_ids uuid[] not null default '{}',
  checks jsonb not null default '[]',
  drafts jsonb not null default '[]',
  started_at timestamptz not null default now(),
  step_at timestamptz not null default now(),
  finished_at timestamptz
);
create index on merch.scenario_runs (started_at desc);
alter table merch.scenario_runs enable row level security;
