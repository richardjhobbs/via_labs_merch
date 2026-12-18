-- 0065 The company's public profile on the VIA network (docs/public-agent.md, Stage A; CLAUDE.md "Public scope").
-- One row per company: the draft an owner or manager is editing, and the version they last published. Publishing
-- sends only `published` to the network (via-app app_manufacturers), signed with MERCH_NETWORK_SECRET, with a
-- ledger row. Nothing else in the workspace is read into it: what it holds is typed or ticked by a person, or
-- prefilled from the company's own name and its accepted ESG certificates and then checked by that person.
-- Owners and managers read it; only server code writes it, after a role check.

create table if not exists merch.network_profiles (
  tenant_id uuid primary key references merch.tenants(id) on delete cascade,
  draft jsonb not null default '{}'::jsonb,
  published jsonb,
  version integer not null default 0,
  status text not null default 'none' check (status in ('none', 'listed', 'review', 'withdrawn', 'blocked')),
  via_slug text,
  via_url text,
  via_agent_id text,
  published_at timestamptz,
  published_by uuid references auth.users(id),
  published_by_name text,
  confirmed_at timestamptz,
  last_error text,
  updated_by uuid references auth.users(id),
  updated_at timestamptz not null default now()
);

alter table merch.network_profiles enable row level security;
create policy network_profile_read on merch.network_profiles for select
  using (merch.my_role(tenant_id) in ('owner', 'manager') or merch.has_support_access(tenant_id));
revoke all on merch.network_profiles from anon, authenticated;
grant select on merch.network_profiles to authenticated;
grant all on merch.network_profiles to service_role;
