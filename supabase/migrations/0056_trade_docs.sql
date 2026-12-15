-- Export documents (founder, 14 Dec 2026): the invoice and packing list at the end of production, and any other
-- invoice a merchandiser has to raise (a charged sample, a charge to a supplier). A merchandiser prepares it from
-- the PO and what the factory reports, the figures are cross-checked in code, and an owner, a manager or a person
-- named as an approver (an accountant) approves it before anything leaves. Off until VIA Labs switches the
-- feature on for a company (tenants.settings.features.export_docs).
--  * merch.trade_docs: one row per document set (invoice with its packing list). `data` is the document as the
--    person wrote it, `totals` and `checks` are worked out by the server at every save. draft -> submitted ->
--    approved, or back to draft with a note; an approved document is fixed (trade_doc_guard) and can only be voided.
--    Members read their company's rows; only server code writes them, after a role check.
--  * merch.doc_formats: how a customer wants the documents set out: titles, column headings and order, extra
--    header lines, the declaration, which files travel (PDF, Excel, JSON) and the accounting system the company
--    books it in. party_id null is the company's own default.
--  * merch.trade_settings: the company's own details as they print on a document (legal name, address, tax
--    number, payment instructions) and the invoice number series. Owners and managers only, through server code.
--  * memberships.approves_documents: a person other than an owner or manager who may approve (the accountant).
--  * a production gate "Invoices and shipping documents", capped at L1 like price and order confirmation.
alter table merch.memberships add column if not exists approves_documents boolean not null default false;

create table if not exists merch.doc_formats (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references merch.tenants(id) on delete cascade,
  party_id uuid references merch.parties(id) on delete cascade,
  name text not null,
  spec jsonb not null default '{}'::jsonb,
  checked boolean not null default true,        -- false while a format read from a file waits for a person
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists doc_formats_tenant on merch.doc_formats (tenant_id, party_id);
create trigger t_upd before update on merch.doc_formats for each row execute function merch.touch_updated_at();
alter table merch.doc_formats enable row level security;
create policy member_read on merch.doc_formats for select using (tenant_id in (select merch.my_tenants()) or merch.is_platform_admin());
grant select on merch.doc_formats to authenticated;
grant all on merch.doc_formats to service_role;

create table if not exists merch.trade_settings (
  tenant_id uuid primary key references merch.tenants(id) on delete cascade,
  seller jsonb not null default '{}'::jsonb,    -- name, address, tax_id
  bank text,                                    -- payment instructions as printed
  signatory text,
  number_prefix text not null default 'INV-',
  next_number integer not null default 1 check (next_number > 0),
  updated_by uuid references auth.users(id),
  updated_at timestamptz not null default now()
);
alter table merch.trade_settings enable row level security;
create policy member_read on merch.trade_settings for select using (tenant_id in (select merch.my_tenants()) or merch.is_platform_admin());
grant select on merch.trade_settings to authenticated;
grant all on merch.trade_settings to service_role;

create table if not exists merch.trade_docs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references merch.tenants(id) on delete cascade,
  seq bigint generated always as identity,
  kind text not null default 'export' check (kind in ('export', 'sample', 'other')),
  direction text not null default 'customer' check (direction in ('customer', 'supplier')),
  party_id uuid references merch.parties(id) on delete set null,      -- who it is addressed to
  order_id uuid references merch.orders(id) on delete set null,
  style_id uuid references merch.styles(id) on delete set null,
  sample_id uuid references merch.samples(id) on delete set null,
  format_id uuid references merch.doc_formats(id) on delete set null,
  number text,
  issue_date date,
  due_date date,
  currency text not null default 'USD',
  data jsonb not null default '{}'::jsonb,
  totals jsonb not null default '{}'::jsonb,
  checks jsonb not null default '[]'::jsonb,
  source jsonb not null default '{}'::jsonb,    -- the factory's file as read: name and figures, never the file
  status text not null default 'draft' check (status in ('draft', 'submitted', 'approved', 'void')),
  draft_id uuid references merch.drafts(id) on delete set null,       -- the message that carries it, when one was asked for
  created_by uuid references auth.users(id),
  submitted_by uuid references auth.users(id),
  submitted_at timestamptz,
  approved_by uuid references auth.users(id),
  approved_at timestamptz,
  decision_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists trade_docs_tenant on merch.trade_docs (tenant_id, status, created_at desc);
create index if not exists trade_docs_order on merch.trade_docs (tenant_id, order_id);
create unique index if not exists trade_docs_number on merch.trade_docs (tenant_id, lower(number)) where number is not null and status <> 'void';
create trigger t_upd before update on merch.trade_docs for each row execute function merch.touch_updated_at();
alter table merch.trade_docs enable row level security;
create policy member_read on merch.trade_docs for select using (tenant_id in (select merch.my_tenants()) or merch.is_platform_admin());
grant select on merch.trade_docs to authenticated;
grant all on merch.trade_docs to service_role;

-- An approved document is fixed: its figures, number and addressee never change again, and it can only be voided.
create or replace function merch.trade_doc_guard() returns trigger language plpgsql set search_path = merch, public as $$
begin
  if old.status = 'void' and new.status <> 'void' then raise exception 'a voided document stays voided'; end if;
  if old.status in ('approved', 'void') and (
    new.status not in ('approved', 'void') or new.data is distinct from old.data or new.totals is distinct from old.totals
    or new.number is distinct from old.number or new.currency is distinct from old.currency or new.issue_date is distinct from old.issue_date
    or new.due_date is distinct from old.due_date or new.kind is distinct from old.kind or new.direction is distinct from old.direction
    or new.approved_by is distinct from old.approved_by or new.approved_at is distinct from old.approved_at
    or (new.party_id is distinct from old.party_id and new.party_id is not null)
  ) then raise exception 'an approved document is fixed: void it and raise a new one'; end if;
  return new;
end $$;
create trigger trade_doc_guard before update on merch.trade_docs for each row execute function merch.trade_doc_guard();

-- The gate for the message that carries a document: a person always sends it.
insert into merch.gates (tenant_id, track, stream, level, locked)
  select id, 'production', 'Invoices and shipping documents', 1, 1 from merch.tenants
  on conflict do nothing;

-- The tab's flag: documents sent for approval since the person last opened the tab, their own left out.
create or replace function merch.nav_flags(p_tenant uuid) returns jsonb
language plpgsql security invoker set search_path = merch, public as $$
declare
  me uuid := auth.uid();
  t timestamptz;
  res jsonb := '{}'::jsonb;
  k text;
  n bigint;
begin
  if me is null then return res; end if;
  insert into merch.nav_seen (tenant_id, user_id, section)
    select p_tenant, me, x from unnest(array['day','queue','threads','orders','styles','samples','materials','parties','ledger','esg','agents','connections','settings','documents']) x
    on conflict do nothing;
  for k, t in select section, seen_at from merch.nav_seen where tenant_id = p_tenant and user_id = me loop
    n := case k
      when 'day' then (select count(*) from merch.alerts where tenant_id = p_tenant and status = 'open' and created_at > t)
      when 'queue' then (select count(*) from merch.drafts where tenant_id = p_tenant and status::text in ('queued', 'escalated') and created_at > t)
      when 'threads' then (select count(distinct thread_id) from merch.messages where tenant_id = p_tenant and direction::text = 'in' and created_at > t)
      when 'orders' then (select count(*) from merch.orders where tenant_id = p_tenant and created_at > t)
      when 'styles' then (select count(*) from merch.styles where tenant_id = p_tenant and status::text <> 'dropped' and created_at > t)
      when 'samples' then (select count(*) from merch.samples where tenant_id = p_tenant and created_at > t)
      when 'materials' then (select count(*) from merch.materials where tenant_id = p_tenant and created_at > t)
      when 'parties' then (select count(*) from merch.parties where tenant_id = p_tenant and archived_at is null and created_at > t)
      when 'ledger' then (select count(*) from merch.ledger where tenant_id = p_tenant and at > t and actor_user_id is distinct from me)
      when 'esg' then (select count(*) from merch.esg_tasks where tenant_id = p_tenant and status = 'open' and created_at > t)
      when 'agents' then (select count(*) from merch.agent_lessons where tenant_id = p_tenant and status = 'proposed' and created_at > t)
      when 'connections' then (select count(*) from merch.channels where tenant_id = p_tenant and created_at > t)
      when 'settings' then (select count(*) from merch.memberships where tenant_id = p_tenant and user_id is distinct from me and created_at > t)
      when 'documents' then (select count(*) from merch.trade_docs where tenant_id = p_tenant and status = 'submitted' and submitted_at > t and submitted_by is distinct from me)
      else 0 end;
    if n > 0 then res := res || jsonb_build_object(k, n); end if;
  end loop;
  return res;
end $$;
grant execute on function merch.nav_flags(uuid) to authenticated;
