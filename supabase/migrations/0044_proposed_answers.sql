-- 0044: the customer's reply becomes a proposed answer a person confirms (lib/answers-job.ts).
-- When a development message from a customer has been processed, /api/jobs/answer-findings reads it against the
-- open and asked findings of that customer's styles and proposes, per finding, what the customer answered, with
-- the customer's own words beside it. Nothing is an answer until a person confirms it on the record page; the
-- customer's tech pack is never rewritten. Only server code writes these columns.
alter table merch.record_findings
  add column if not exists proposed_answer text,
  add column if not exists proposed_quote text,
  add column if not exists proposed_from text check (proposed_from in ('message', 'attachment')),
  add column if not exists proposed_message_id uuid references merch.messages(id) on delete set null,
  add column if not exists proposed_at timestamptz,
  add column if not exists answer_message_id uuid references merch.messages(id) on delete set null;
create index if not exists record_findings_proposed on merch.record_findings (tenant_id, proposed_message_id) where proposed_message_id is not null;

alter table merch.messages add column if not exists answers_at timestamptz;

create or replace function merch.messages_answers_notify() returns trigger language plpgsql security definer set search_path = merch, extensions as $$
declare url text; secret text;
begin
  if new.processed_at is null or old.processed_at is not null then return new; end if;
  if new.direction <> 'in' or new.track is distinct from 'development' or new.party_id is null then return new; end if;
  if not exists (select 1 from merch.record_findings f join merch.styles s on s.id = f.style_id where f.tenant_id = new.tenant_id and f.status in ('open', 'asked') and s.customer_id = new.party_id) then return new; end if;
  select value into url from merch.app_config where key = 'jobs_url';
  select value into secret from merch.app_config where key = 'jobs_secret';
  if url is null or secret is null then return new; end if;
  perform net.http_post(url := replace(url, '/api/jobs/drain', '/api/jobs/answer-findings'), headers := jsonb_build_object('content-type', 'application/json', 'x-merch-jobs', secret), body := jsonb_build_object('message_id', new.id), timeout_milliseconds := 5000);
  return new;
end $$;
revoke execute on function merch.messages_answers_notify() from public, anon, authenticated;
drop trigger if exists messages_answers_notify on merch.messages;
create trigger messages_answers_notify after update of processed_at on merch.messages for each row execute function merch.messages_answers_notify();
