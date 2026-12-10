-- When a draft's text was last written (founder, 10 Dec 2026): a reply drafted before a newer message on the same
-- style or PO arrived is shown as possibly overtaken in the approval queue, so a person does not approve a stale one.
alter table merch.drafts add column if not exists written_at timestamptz not null default now();
update merch.drafts set written_at = created_at where written_at <> created_at;

create or replace function merch.drafts_written_at() returns trigger language plpgsql set search_path = merch, pg_temp as $$
begin
  if new.body is distinct from old.body or new.body_en is distinct from old.body_en then new.written_at := now(); end if;
  return new;
end $$;

drop trigger if exists drafts_written_at on merch.drafts;
create trigger drafts_written_at before update on merch.drafts for each row execute function merch.drafts_written_at();
