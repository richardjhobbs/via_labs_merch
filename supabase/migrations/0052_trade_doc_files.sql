-- Other export papers (founder, 15 Dec 2026): the papers that travel with an invoice and packing list but are
-- issued by someone else: certificate of origin, bill of lading or air waybill, inspection certificate, test
-- report, insurance, fumigation, export licence. A person uploads the file onto the document; it is stored as it
-- is in the private bucket merch-development under <tenant>/docs/<document>/papers/ and is never read by a model.
-- Papers go with the message that carries the document, or later on a message of their own (a bill of lading
-- arrives after the invoice is approved). Members read their company's rows; only server code writes them.
-- draft_id is the last message the paper was attached to.
create table if not exists merch.trade_doc_files (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references merch.tenants(id) on delete cascade,
  doc_id uuid not null references merch.trade_docs(id) on delete cascade,
  kind text not null default 'other',
  filename text not null,
  storage_path text not null,
  mime text not null,
  bytes integer not null check (bytes > 0),
  draft_id uuid references merch.drafts(id) on delete set null,
  uploaded_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);
create index if not exists trade_doc_files_doc on merch.trade_doc_files (tenant_id, doc_id, created_at);
alter table merch.trade_doc_files enable row level security;
create policy member_read on merch.trade_doc_files for select using (tenant_id in (select merch.my_tenants()) or merch.is_platform_admin());
grant select on merch.trade_doc_files to authenticated;
grant all on merch.trade_doc_files to service_role;
