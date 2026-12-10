-- Files that travel with a draft (founder, 10 Dec 2026): a pack for the factory is of little use as text alone,
-- so a person picks files from the style's records and they go out with the approved message.
--  * merch.draft_attachments: one row per file on a draft. A file from the style stays where it is (the record's
--    original in the private bucket merch-development) and the sender reads it through the record at send time.
--    The pack itself, set as a PDF in the recipient's language when the draft is written, has no record: it sits
--    in the same bucket under <tenant>/<style>/packs/ and the row holds its path.
--    Members read their company's rows; only server code writes them (no write policy).
--  * drafts.to_addr with drafts.channel_id: a draft that answers no incoming message goes out as NEW mail from
--    that connected mailbox to that address. Server code checks the address is a contact of the draft's party
--    before anything is sent.
create table merch.draft_attachments (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references merch.tenants(id) on delete cascade,
  draft_id uuid not null references merch.drafts(id) on delete cascade,
  record_id uuid references merch.records(id) on delete cascade,
  storage_path text,
  mime text,
  filename text not null,
  bytes integer not null default 0,
  created_at timestamptz not null default now(),
  unique (draft_id, record_id),
  check (record_id is not null or storage_path is not null)
);
create index on merch.draft_attachments (tenant_id, draft_id);
alter table merch.draft_attachments enable row level security;
create policy member_read on merch.draft_attachments for select using (tenant_id in (select merch.my_tenants()) or merch.is_platform_admin());
grant select on merch.draft_attachments to authenticated;
grant all on merch.draft_attachments to service_role;

alter table merch.drafts add column if not exists to_addr text;
