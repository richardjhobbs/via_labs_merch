-- A tech pack, spec, BOM or brief that arrives by mail or message is reviewed and answered with nobody in chat
-- (lib/draft-record-job.ts). When the reading or the assessment of a record that came with a message moves on,
-- call /api/jobs/draft-record; the job decides whether every file of that message is ready and claims the
-- message through messages.auto_draft_at, so one message gets one drafted reply.
alter table merch.messages add column if not exists auto_draft_at timestamptz;

create or replace function merch.records_draft_notify() returns trigger language plpgsql security definer set search_path = merch, extensions as $$
declare url text; secret text;
begin
  if new.source_message_id is null then return new; end if;
  if new.read_status is not distinct from old.read_status and new.assessment is not distinct from old.assessment then return new; end if;
  if new.read_status = 'pending' then return new; end if;
  select value into url from merch.app_config where key = 'jobs_url';
  select value into secret from merch.app_config where key = 'jobs_secret';
  if url is null or secret is null then return new; end if;
  perform net.http_post(url := replace(url, '/api/jobs/drain', '/api/jobs/draft-record'), headers := jsonb_build_object('content-type', 'application/json', 'x-merch-jobs', secret), body := jsonb_build_object('record_id', new.id), timeout_milliseconds := 5000);
  return new;
end $$;
revoke execute on function merch.records_draft_notify() from public, anon, authenticated;
drop trigger if exists records_draft_notify on merch.records;
create trigger records_draft_notify after update of read_status, assessment on merch.records for each row execute function merch.records_draft_notify();
