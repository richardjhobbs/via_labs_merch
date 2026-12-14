-- 0051 Costing, Stage A (docs/costing.md): the company's own cost sheet on a style, built from the materials.
--   cost_rules    how the company costs: minute cost and efficiency (CM), wastage, overhead, finance, commission,
--                 margin, export allowance, volume breaks, exchange rates. One row for the company, and one per
--                 customer where that customer differs. Set by owners and managers.
--   cost_sheets   one row per version of a sheet on a style: our internal estimate now; a factory's quote and the
--                 quote to the customer use the same table from Stage B. A draft is worked on, a confirmed sheet is
--                 fixed (a change is a new version), approval is an owner's or manager's.
--   cost_lines    the lines of a sheet, per piece. Fixed once the sheet is no longer a draft.
-- Margins are not for every member: owners, managers and merchandisers read and write; viewers, QC, compliance,
-- logistics and partners never see a sheet. Every figure is worked out in code (web/src/lib/costing/calc.ts); the
-- totals stored on a confirmed sheet are that code's result at the moment a person confirmed.

set search_path = merch, public, extensions;

create table if not exists merch.cost_rules (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references merch.tenants(id) on delete cascade,
  customer_id uuid references merch.parties(id) on delete cascade,   -- null: the company's own rules
  rules jsonb not null default '{}'::jsonb,
  updated_by uuid references auth.users(id),
  updated_by_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists cost_rules_company on merch.cost_rules (tenant_id) where customer_id is null;
create unique index if not exists cost_rules_customer on merch.cost_rules (tenant_id, customer_id) where customer_id is not null;
create trigger t_upd before update on merch.cost_rules for each row execute function merch.touch_updated_at();

create table if not exists merch.cost_sheets (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references merch.tenants(id) on delete cascade,
  style_id uuid not null references merch.styles(id) on delete cascade,
  order_id uuid references merch.orders(id) on delete set null,       -- the PO it was carried to at handover (Stage E)
  kind text not null default 'internal' check (kind in ('internal', 'factory_quote', 'customer_quote')),
  party_id uuid references merch.parties(id) on delete set null,      -- the factory that quoted, or the customer quoted to
  version integer not null default 1 check (version > 0),
  label text,
  status text not null default 'draft' check (status in ('draft', 'confirmed', 'approved', 'superseded')),
  currency text not null default 'USD' check (currency ~ '^[A-Z]{3}$'),
  incoterm text,
  quantity integer check (quantity is null or quantity > 0),
  sam numeric(8,2) check (sam is null or sam > 0),                    -- standard minutes for the garment
  rules jsonb not null default '{}'::jsonb,                           -- the rules this sheet was worked out with
  totals jsonb,                                                       -- the build-up as confirmed
  source text not null default 'manual' check (source in ('manual', 'bom', 'record', 'plm')),
  record_id uuid references merch.records(id) on delete set null,     -- the costing file a quote sheet came from
  basis_sheet_id uuid references merch.cost_sheets(id) on delete set null,
  note text,
  created_by uuid references auth.users(id),
  created_by_name text,
  confirmed_at timestamptz, confirmed_by uuid references auth.users(id), confirmed_by_name text,
  approved_at timestamptz, approved_by uuid references auth.users(id), approved_by_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists cost_sheets_version on merch.cost_sheets (style_id, kind, coalesce(party_id, '00000000-0000-0000-0000-000000000000'::uuid), version);
create index if not exists cost_sheets_style on merch.cost_sheets (tenant_id, style_id, created_at desc);
create index if not exists cost_sheets_order on merch.cost_sheets (tenant_id, order_id) where order_id is not null;
create trigger t_upd before update on merch.cost_sheets for each row execute function merch.touch_updated_at();

create table if not exists merch.cost_lines (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references merch.tenants(id) on delete cascade,
  sheet_id uuid not null references merch.cost_sheets(id) on delete cascade,
  pos smallint not null default 0,
  grp text not null check (grp in ('fabric', 'trim', 'labour', 'packing', 'testing', 'freight', 'garment', 'overhead', 'finance', 'commission', 'profit', 'other')),
  item text not null,
  consumption numeric(12,4),
  unit text,
  wastage_pct numeric(6,2),
  unit_price numeric(14,4),
  amount numeric(14,4),                                               -- per piece
  source text not null default 'manual' check (source in ('bom', 'rule', 'quote', 'library', 'manual')),
  material_id uuid references merch.materials(id) on delete set null,
  note text,
  created_at timestamptz not null default now()
);
create index if not exists cost_lines_sheet on merch.cost_lines (sheet_id, pos);

-- A sheet that is no longer a draft is fixed: only its status may move on, and approval is an owner's or manager's.
create or replace function merch.cost_sheet_guard() returns trigger language plpgsql security definer set search_path = merch as $$
begin
  if old.status <> 'draft' then
    if (new.style_id, new.kind, new.party_id, new.version, new.currency, new.incoterm, new.quantity, new.sam, new.rules, new.totals, new.confirmed_at, new.confirmed_by)
       is distinct from (old.style_id, old.kind, old.party_id, old.version, old.currency, old.incoterm, old.quantity, old.sam, old.rules, old.totals, old.confirmed_at, old.confirmed_by) then
      raise exception 'a confirmed cost sheet is fixed: make a new version';
    end if;
    if new.status = 'draft' then raise exception 'a confirmed cost sheet does not go back to draft'; end if;
  end if;
  if new.status = 'approved' and old.status <> 'approved' and auth.uid() is not null
     and coalesce(merch.my_role(new.tenant_id)::text, '') not in ('owner', 'manager') then
    raise exception 'only an owner or manager approves a costing';
  end if;
  return new;
end $$;
create trigger cost_sheet_guard before update on merch.cost_sheets for each row execute function merch.cost_sheet_guard();

create or replace function merch.cost_line_guard() returns trigger language plpgsql security definer set search_path = merch as $$
declare s record; r record;
begin
  if tg_op = 'DELETE' then r := old; else r := new; end if;
  select status, tenant_id into s from merch.cost_sheets where id = r.sheet_id;
  if not found then return r; end if;   -- the sheet itself is going (cascade)
  if s.status <> 'draft' then raise exception 'the lines of a confirmed cost sheet are fixed: make a new version'; end if;
  if tg_op <> 'DELETE' and new.tenant_id <> s.tenant_id then raise exception 'cost line and sheet belong to different companies'; end if;
  return r;
end $$;
create trigger cost_line_guard before insert or update or delete on merch.cost_lines for each row execute function merch.cost_line_guard();
revoke execute on function merch.cost_sheet_guard() from public, anon, authenticated;
revoke execute on function merch.cost_line_guard() from public, anon, authenticated;

-- RLS. Read and write: owners, managers and merchandisers of the company (and VIA Labs under a support grant, read
-- only). Rules are written by owners and managers. Sheets are never deleted from the browser.
alter table merch.cost_rules enable row level security;
alter table merch.cost_sheets enable row level security;
alter table merch.cost_lines enable row level security;
do $$
declare t text;
begin
  for t in select unnest(array['cost_rules', 'cost_sheets', 'cost_lines']) loop
    execute format('create policy costing_read on merch.%I for select using (merch.my_role(tenant_id) in (''owner'',''manager'',''merchandiser'') or merch.has_support_access(tenant_id))', t);
    execute format('revoke all on merch.%I from anon', t);
    execute format('revoke delete, truncate on merch.%I from authenticated', t);
    execute format('grant select, insert, update on merch.%I to authenticated', t);
    execute format('grant all on merch.%I to service_role', t);
  end loop;
end $$;
create policy costing_write on merch.cost_rules for insert with check (merch.my_role(tenant_id) in ('owner', 'manager'));
create policy costing_update on merch.cost_rules for update using (merch.my_role(tenant_id) in ('owner', 'manager'));
create policy costing_write on merch.cost_sheets for insert with check (merch.my_role(tenant_id) in ('owner', 'manager', 'merchandiser'));
create policy costing_update on merch.cost_sheets for update using (merch.my_role(tenant_id) in ('owner', 'manager', 'merchandiser'));
create policy costing_write on merch.cost_lines for insert with check (merch.my_role(tenant_id) in ('owner', 'manager', 'merchandiser'));
create policy costing_update on merch.cost_lines for update using (merch.my_role(tenant_id) in ('owner', 'manager', 'merchandiser'));
-- the lines of a draft are replaced as a set when it is saved
grant delete on merch.cost_lines to authenticated;
create policy costing_delete on merch.cost_lines for delete using (merch.my_role(tenant_id) in ('owner', 'manager', 'merchandiser'));
