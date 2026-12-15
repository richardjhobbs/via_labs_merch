-- 0054 Costing, Stage C (docs/costing.md): what a company learns from its own costings.
--   cost_library         one row per material the company has priced. customer_id null is the company library;
--                        a row with customer_id is that brand's library (customer scope) and may link to a
--                        company row to read its price history beside its own. A brand row never becomes a
--                        company row: it goes with its customer.
--   cost_library_prices  the price history of a row: who gave the price, where it came from, when.
--   cost_cm              CM per piece learned from the factory quotes on file, per factory, category and
--                        currency. Always PROPOSED first; an owner or manager accepts or dismisses it.
-- Read: owners, managers and merchandisers, a brand row only by a person whose customer scope includes it.
-- Written only by the server after a role check.

create or replace function merch.sees_customer(p_tenant uuid, p_customer uuid) returns boolean language sql stable security definer set search_path = merch as $$
  select exists (
    select 1 from merch.memberships m
    where m.user_id = auth.uid() and m.tenant_id = p_tenant
      and (m.role::text in ('owner', 'manager')
           or coalesce(jsonb_array_length(m.scopes->'parties'), 0) = 0
           or m.scopes->'parties' ? p_customer::text));
$$;
revoke execute on function merch.sees_customer(uuid, uuid) from public, anon;
grant execute on function merch.sees_customer(uuid, uuid) to authenticated, service_role;

create table if not exists merch.cost_library (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references merch.tenants(id) on delete cascade,
  customer_id uuid references merch.parties(id) on delete cascade,
  linked_id uuid references merch.cost_library(id) on delete set null,
  grp text not null check (grp in ('fabric', 'trim', 'packing', 'other')),
  item text not null,
  key text not null,
  description text,
  unit text,
  currency text check (currency ~ '^[A-Z]{3}$'),
  price numeric(14,4),
  price_at timestamptz,
  price_party text,
  points integer not null default 0,
  note text,
  archived_at timestamptz,
  created_by_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists cost_library_company on merch.cost_library (tenant_id, grp, key) where customer_id is null;
create unique index if not exists cost_library_brand on merch.cost_library (tenant_id, customer_id, grp, key) where customer_id is not null;
create trigger t_upd before update on merch.cost_library for each row execute function merch.touch_updated_at();

create table if not exists merch.cost_library_prices (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references merch.tenants(id) on delete cascade,
  library_id uuid not null references merch.cost_library(id) on delete cascade,
  price numeric(14,4) not null check (price >= 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  unit text,
  party_id uuid references merch.parties(id) on delete set null,
  party_name text,
  source text not null check (source in ('material', 'factory_quote', 'manual')),
  style_id uuid references merch.styles(id) on delete set null,
  sheet_id uuid references merch.cost_sheets(id) on delete set null,
  note text,
  created_by_name text,
  created_at timestamptz not null default now()
);
create index if not exists cost_library_prices_row on merch.cost_library_prices (library_id, created_at desc);
create index if not exists cost_library_prices_party on merch.cost_library_prices (party_id);

create table if not exists merch.cost_cm (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references merch.tenants(id) on delete cascade,
  party_id uuid not null references merch.parties(id) on delete cascade,
  category text not null,
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  cm numeric(14,4) not null check (cm > 0),
  low numeric(14,4),
  high numeric(14,4),
  samples integer not null,
  basis jsonb not null default '[]'::jsonb,
  status text not null default 'proposed' check (status in ('proposed', 'accepted', 'dismissed', 'replaced')),
  decided_by uuid,
  decided_by_name text,
  decided_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index if not exists cost_cm_proposed on merch.cost_cm (tenant_id, party_id, category, currency) where status = 'proposed';
create unique index if not exists cost_cm_accepted on merch.cost_cm (tenant_id, party_id, category, currency) where status = 'accepted';

alter table merch.cost_library enable row level security;
alter table merch.cost_library_prices enable row level security;
alter table merch.cost_cm enable row level security;
create policy costing_read on merch.cost_library for select using (
  (merch.my_role(tenant_id) in ('owner', 'manager', 'merchandiser') and (customer_id is null or merch.sees_customer(tenant_id, customer_id)))
  or merch.has_support_access(tenant_id));
create policy costing_read on merch.cost_library_prices for select using (
  exists (select 1 from merch.cost_library l where l.id = library_id));
create policy costing_read on merch.cost_cm for select using (merch.my_role(tenant_id) in ('owner', 'manager', 'merchandiser') or merch.has_support_access(tenant_id));
do $$
declare t text;
begin
  for t in select unnest(array['cost_library', 'cost_library_prices', 'cost_cm']) loop
    execute format('revoke all on merch.%I from anon, authenticated', t);
    execute format('grant select on merch.%I to authenticated', t);
    execute format('grant all on merch.%I to service_role', t);
  end loop;
end $$;
