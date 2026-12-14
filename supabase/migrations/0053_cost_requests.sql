-- 0053 Costing: the target we gave a factory when we asked it to quote (docs/costing.md, request for a quote).
-- One row per factory per request, written when the draft is queued, so the review can set what we asked for
-- beside what came back. A price figure, so it is read like a cost sheet: owners, managers and merchandisers only.

create table if not exists merch.cost_requests (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references merch.tenants(id) on delete cascade,
  style_id uuid not null references merch.styles(id) on delete cascade,
  party_id uuid references merch.parties(id) on delete set null,
  draft_id uuid references merch.drafts(id) on delete set null,
  target numeric not null check (target > 0),
  currency text not null,
  incoterm text,
  quantity integer,
  delivery date,
  reply_by date,
  created_by uuid,
  created_by_name text,
  created_at timestamptz not null default now()
);
create index if not exists cost_requests_style on merch.cost_requests (tenant_id, style_id, created_at desc);
create index if not exists cost_requests_party on merch.cost_requests (party_id);

alter table merch.cost_requests enable row level security;
create policy costing_read on merch.cost_requests for select using (merch.my_role(tenant_id) in ('owner','manager','merchandiser') or merch.has_support_access(tenant_id));
revoke all on merch.cost_requests from anon, authenticated;
grant select on merch.cost_requests to authenticated;
grant all on merch.cost_requests to service_role;
