-- WIP fixer (merch.getvia.xyz/fix), approved by Richard on 2 Dec 2026. Additive only: three new tables, two
-- functions, four columns on access_requests and one app_config value. Nothing existing changes shape.
--
-- fixer_runs: the parsed result of one run (never the visitor's files), 7 days. A queued run keeps its parsed input
-- in `pending` until it has run. The result page reads it through a server route after checking the signed link,
-- so RLS is on with no policy at all: only the service role reads or writes.
create table merch.fixer_runs (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  locale text not null default 'en',
  timezone text not null default 'UTC',
  country text,
  profile text not null default 'standard' check (profile in ('standard', 'hk_cn')),
  status text not null default 'running' check (status in ('running', 'queued', 'done', 'failed')),
  counts jsonb,
  result jsonb,
  pending jsonb,
  token_cost numeric(10,5) not null default 0,
  lead_id uuid references merch.access_requests(id) on delete set null,
  expires_at timestamptz not null default now() + interval '7 days'
);
create index on merch.fixer_runs (expires_at);
alter table merch.fixer_runs enable row level security;

-- Model spend of the fixer by day, provider and model: the daily cap reads it, and it shows that hk_cn runs never
-- reach Anthropic. (usage_daily is keyed by tenant and has no provider, and the fixer has no tenant.)
create table merch.fixer_usage_daily (
  day date not null default (now() at time zone 'utc')::date,
  provider text not null,
  model text not null,
  calls integer not null default 0,
  tokens_in bigint not null default 0,
  tokens_out bigint not null default 0,
  cost_usd numeric(12,5) not null default 0,
  primary key (day, provider, model)
);
alter table merch.fixer_usage_daily enable row level security;
create policy admin_read on merch.fixer_usage_daily for select using (merch.is_platform_admin());

create or replace function merch.fixer_usage_add(p_provider text, p_model text, p_tokens_in bigint, p_tokens_out bigint, p_cost numeric)
returns void language sql security definer set search_path = merch as $$
  insert into merch.fixer_usage_daily (day, provider, model, calls, tokens_in, tokens_out, cost_usd)
  values ((now() at time zone 'utc')::date, p_provider, p_model, 1, p_tokens_in, p_tokens_out, p_cost)
  on conflict (day, provider, model) do update set
    calls = merch.fixer_usage_daily.calls + 1,
    tokens_in = merch.fixer_usage_daily.tokens_in + excluded.tokens_in,
    tokens_out = merch.fixer_usage_daily.tokens_out + excluded.tokens_out,
    cost_usd = merch.fixer_usage_daily.cost_usd + excluded.cost_usd;
$$;

-- Rate limits: 3 runs per IP and 5 per email per day. Keys are salted one-way hashes made by the app; rows older
-- than two days are cleared by the same call.
create table merch.fixer_hits (
  day date not null,
  kind text not null check (kind in ('ip', 'email')),
  key_hash text not null,
  n integer not null default 0,
  primary key (day, kind, key_hash)
);
alter table merch.fixer_hits enable row level security;

create or replace function merch.fixer_hit(p_kind text, p_key text, p_limit int) returns boolean
language plpgsql security definer set search_path = merch as $$
declare v int; d date := (now() at time zone 'utc')::date;
begin
  insert into merch.fixer_hits (day, kind, key_hash, n) values (d, p_kind, p_key, 0) on conflict do nothing;
  update merch.fixer_hits set n = n + 1 where day = d and kind = p_kind and key_hash = p_key and n < p_limit returning n into v;
  delete from merch.fixer_hits where day < d - 1;
  return v is not null;
end $$;

revoke execute on function merch.fixer_usage_add(text, text, bigint, bigint, numeric) from public, anon, authenticated;
revoke execute on function merch.fixer_hit(text, text, int) from public, anon, authenticated;
grant execute on function merch.fixer_usage_add(text, text, bigint, bigint, numeric) to service_role;
grant execute on function merch.fixer_hit(text, text, int) to service_role;
grant select, insert, update, delete on merch.fixer_runs, merch.fixer_usage_daily, merch.fixer_hits to service_role;

-- Leads from the fixer land in the existing access requests (console: Access requests), marked by source.
alter table merch.access_requests
  add column if not exists source text not null default 'site',
  add column if not exists fixer_run_id uuid references merch.fixer_runs(id) on delete set null,
  add column if not exists fixer_stats jsonb,
  add column if not exists role text,
  add column if not exists marketing_consent boolean not null default false;

-- The fixer's daily model spend cap in US dollars (approved at 20); change it here or in the console's SQL.
insert into merch.app_config (key, value) values ('fixer_daily_cap_usd', '20') on conflict (key) do nothing;
