-- Export documents: the note to the approver (founder, 15 Dec 2026). Whoever sends a document for approval says
-- why it needs approval and what it is for; the approver reads it beside the figures, and it stays with the
-- document. An approved or void document keeps the note it was approved on.
alter table merch.trade_docs add column if not exists submit_note text;

create or replace function merch.trade_doc_guard() returns trigger language plpgsql set search_path = merch, public as $$
begin
  if old.status = 'void' and new.status <> 'void' then raise exception 'a voided document stays voided'; end if;
  if old.status in ('approved', 'void') and (
    new.status not in ('approved', 'void') or new.data is distinct from old.data or new.totals is distinct from old.totals
    or new.number is distinct from old.number or new.currency is distinct from old.currency or new.issue_date is distinct from old.issue_date
    or new.due_date is distinct from old.due_date or new.kind is distinct from old.kind or new.direction is distinct from old.direction
    or new.approved_by is distinct from old.approved_by or new.approved_at is distinct from old.approved_at
    or new.submit_note is distinct from old.submit_note
    or (new.party_id is distinct from old.party_id and new.party_id is not null)
    or (new.order_id is distinct from old.order_id and new.order_id is not null)
    or (new.style_id is distinct from old.style_id and new.style_id is not null)
    or (new.sample_id is distinct from old.sample_id and new.sample_id is not null)
    or (new.format_id is distinct from old.format_id and new.format_id is not null)
  ) then raise exception 'an approved document is fixed: void it and raise a new one'; end if;
  return new;
end $$;
