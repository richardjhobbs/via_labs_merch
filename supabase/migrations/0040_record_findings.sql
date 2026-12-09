-- 0040: assessment of a tech pack reading, and model usage by feature.
-- A tech pack that has been read is assessed: rules in code (lib/assess.ts) and one model pass over the document
-- list what a factory would have to ask before making the first sample. Each finding is a question a person
-- sends to the customer (one gated draft, stream "Tech packs and specs"), answers or dismisses. Findings never
-- change the customer's tech pack; an answer is kept beside it. Members read; only server code writes.
set search_path = merch, public, extensions;

create table if not exists merch.record_findings (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references merch.tenants(id) on delete cascade,
  record_id uuid not null references merch.records(id) on delete cascade,
  style_id uuid references merch.styles(id) on delete cascade,
  source text not null check (source in ('rule', 'model')),
  code text not null,                           -- rule id from lib/assess.ts, or 'model'
  area text not null check (area in ('header', 'bom', 'pom', 'colour', 'artwork', 'construction', 'other')),
  severity text not null check (severity in ('blocker', 'query', 'note')),
  ref text,                                     -- the BOM items or points of measure it is about
  detail text not null,                         -- what is missing, unclear or inconsistent
  question text not null,                       -- the question for the customer, in English
  status text not null default 'open' check (status in ('open', 'asked', 'answered', 'dismissed')),
  draft_id uuid references merch.drafts(id) on delete set null,
  answer text,
  decided_by uuid references auth.users(id),
  decided_by_name text,
  decided_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists record_findings_record on merch.record_findings (tenant_id, record_id);
create index if not exists record_findings_style on merch.record_findings (tenant_id, style_id, status);

alter table merch.record_findings enable row level security;
-- my_tenants() leaves partners out, so findings never reach the shared portal
create policy member_read on merch.record_findings for select using (tenant_id in (select merch.my_tenants()) or merch.has_support_access(tenant_id));
revoke all on merch.record_findings from anon;
revoke insert, update, delete, truncate on merch.record_findings from authenticated;

-- when the assessment last ran on a record, and how (counts, model, error)
alter table merch.records add column if not exists assessment jsonb;

-- A tech pack, spec or BOM that has just been read is assessed by /api/jobs/assess-record (same secret as the
-- minute tick), in its own request so the reading and the assessment each have their own time limit.
create or replace function merch.records_assess_notify() returns trigger language plpgsql security definer set search_path = merch, extensions as $$
declare url text; secret text;
begin
  if new.read_status <> 'done' or old.read_status = 'done' or new.kind not in ('tech_pack', 'spec', 'bom') or new.parsed is null then return new; end if;
  select value into url from merch.app_config where key = 'jobs_url';
  select value into secret from merch.app_config where key = 'jobs_secret';
  if url is null or secret is null then return new; end if;
  perform net.http_post(url := replace(url, '/api/jobs/drain', '/api/jobs/assess-record'), headers := jsonb_build_object('content-type', 'application/json', 'x-merch-jobs', secret), body := jsonb_build_object('record_id', new.id), timeout_milliseconds := 5000);
  return new;
end $$;
drop trigger if exists records_assess_notify on merch.records;
create trigger records_assess_notify after update of read_status on merch.records for each row execute function merch.records_assess_notify();
revoke execute on function merch.records_assess_notify() from public, anon, authenticated;

-- Model usage by feature (reading, assessment, query sheets, later the brief-to-tech-pack add-on), so a feature
-- that costs more to run can be priced on what it uses. usage_daily stays the company total.
create table if not exists merch.usage_feature_daily (
  tenant_id uuid not null references merch.tenants(id) on delete cascade,
  day date not null default current_date,
  feature text not null,
  calls integer not null default 0,
  tokens_in bigint not null default 0,
  tokens_out bigint not null default 0,
  cost_usd numeric(12,6) not null default 0,
  primary key (tenant_id, day, feature)
);
alter table merch.usage_feature_daily enable row level security;
create policy admin_read on merch.usage_feature_daily for select using (merch.is_platform_admin());
revoke all on merch.usage_feature_daily from anon;
revoke insert, update, delete, truncate on merch.usage_feature_daily from authenticated;

create or replace function merch.usage_feature_add(p_tenant uuid, p_feature text, p_tokens_in bigint, p_tokens_out bigint, p_cost numeric)
returns void language sql security definer set search_path = merch as $$
  insert into merch.usage_feature_daily (tenant_id, day, feature, calls, tokens_in, tokens_out, cost_usd)
  values (p_tenant, current_date, p_feature, 1, p_tokens_in, p_tokens_out, p_cost)
  on conflict (tenant_id, day, feature) do update set
    calls = merch.usage_feature_daily.calls + 1,
    tokens_in = merch.usage_feature_daily.tokens_in + excluded.tokens_in,
    tokens_out = merch.usage_feature_daily.tokens_out + excluded.tokens_out,
    cost_usd = merch.usage_feature_daily.cost_usd + excluded.cost_usd;
$$;
revoke execute on function merch.usage_feature_add(uuid, text, bigint, bigint, numeric) from public, anon, authenticated;
grant execute on function merch.usage_feature_add(uuid, text, bigint, bigint, numeric) to service_role;
