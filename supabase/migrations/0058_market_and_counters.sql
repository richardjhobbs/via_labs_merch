-- 0058 Costing Stage D (docs/costing.md): market references and negotiation.
--
-- merch.market_refs is the ONE table without tenant_id that an agent run may read (founder, 14 Dec 2026). It holds
-- public or licensed market figures only (fibre, yarn and fabric prices, wages, FX, freight, energy, duty, country
-- notes), entered by VIA Labs in the console, every row dated and sourced. It is never fed by any company's quotes,
-- sheets or library: nothing in the workspace writes to it. A new figure is a new row, so a series keeps its history.
-- No member policy: it is read by server code under the service role (lib/costing/market-db.ts) after a role check.

create table if not exists merch.market_refs (
  id uuid primary key default gen_random_uuid(),
  series text not null check (series ~ '^[a-z0-9][a-z0-9-]{1,59}$'),
  kind text not null check (kind in ('fibre','yarn','fabric','wage','fx','freight','energy','duty','note')),
  name text not null,
  region text check (region is null or region ~ '^[A-Z]{2}$'),   -- ISO country code; null is the world
  unit text,
  currency text check (currency is null or currency ~ '^[A-Z]{3}$'),
  value numeric,
  note text,
  match text[] not null default '{}',                              -- words that tie a series to a material name
  as_of date not null,
  source text not null check (length(btrim(source)) > 1),
  source_url text,
  licence text not null check (length(btrim(licence)) > 1),        -- 'public', or the licence it is held under
  status text not null default 'draft' check (status in ('draft','published','withdrawn')),
  created_by_email text,
  published_by_email text,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  check (value is not null or note is not null)
);
create unique index if not exists market_refs_series_day on merch.market_refs (series, as_of) where status <> 'withdrawn';
create index if not exists market_refs_live on merch.market_refs (status, kind, as_of desc);

-- a published figure is fixed: it can only be withdrawn, and a correction is a new row
create or replace function merch.market_ref_guard() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    if old.status = 'published' then raise exception 'a published reference is withdrawn, not deleted'; end if;
    return old;
  end if;
  if old.status <> 'draft' and (new.series, new.kind, new.name, new.region, new.unit, new.currency, new.value, new.note, new.match, new.as_of, new.source, new.source_url, new.licence)
     is distinct from (old.series, old.kind, old.name, old.region, old.unit, old.currency, old.value, old.note, old.match, old.as_of, old.source, old.source_url, old.licence) then
    raise exception 'a published reference is fixed: withdraw it and add a new row';
  end if;
  if old.status = 'withdrawn' and new.status <> 'withdrawn' then raise exception 'a withdrawn reference stays withdrawn'; end if;
  return new;
end $$;
drop trigger if exists market_ref_guard on merch.market_refs;
create trigger market_ref_guard before update or delete on merch.market_refs for each row execute function merch.market_ref_guard();

alter table merch.market_refs enable row level security;
revoke all on merch.market_refs from anon, authenticated;
grant all on merch.market_refs to service_role;

-- merch.cost_counters: one row per counter to a factory. The price we countered at (stated to the factory) and the
-- walk-away (never sent to anyone), both set by a person, with the arguments the person ticked. Read like a cost
-- sheet: owners, managers and merchandisers. Written only by the server.
create table if not exists merch.cost_counters (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references merch.tenants(id) on delete cascade,
  style_id uuid not null references merch.styles(id) on delete cascade,
  party_id uuid references merch.parties(id) on delete set null,
  sheet_id uuid references merch.cost_sheets(id) on delete set null,
  draft_id uuid references merch.drafts(id) on delete set null,
  currency text not null,
  quoted numeric,
  counter numeric not null check (counter > 0),
  walk_away numeric not null check (walk_away > 0),
  points jsonb not null default '[]'::jsonb,
  reply_by date,
  created_by uuid,
  created_by_name text,
  created_at timestamptz not null default now(),
  check (walk_away >= counter)
);
create index if not exists cost_counters_style on merch.cost_counters (tenant_id, style_id, created_at desc);
create index if not exists cost_counters_party on merch.cost_counters (party_id);

alter table merch.cost_counters enable row level security;
create policy costing_read on merch.cost_counters for select using (merch.my_role(tenant_id) in ('owner','manager','merchandiser') or merch.has_support_access(tenant_id));
revoke all on merch.cost_counters from anon, authenticated;
grant select on merch.cost_counters to authenticated;
grant all on merch.cost_counters to service_role;
