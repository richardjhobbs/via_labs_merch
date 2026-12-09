-- Brief to tech pack (add-on brief_tech_pack, lib/develop-job.ts): when the reading of a brief finishes, call
-- /api/jobs/develop-brief, which checks the company's add-on and writes a proposed tech pack as a new record.
-- Tech packs, specs and BOMs keep going to /api/jobs/assess-record as before.
create or replace function merch.records_assess_notify() returns trigger language plpgsql security definer set search_path = merch, extensions as $$
declare url text; secret text; route text;
begin
  if new.read_status <> 'done' or old.read_status = 'done' or new.parsed is null then return new; end if;
  if new.kind in ('tech_pack', 'spec', 'bom') then route := '/api/jobs/assess-record';
  elsif new.kind = 'brief' then route := '/api/jobs/develop-brief';
  else return new; end if;
  select value into url from merch.app_config where key = 'jobs_url';
  select value into secret from merch.app_config where key = 'jobs_secret';
  if url is null or secret is null then return new; end if;
  perform net.http_post(url := replace(url, '/api/jobs/drain', route), headers := jsonb_build_object('content-type', 'application/json', 'x-merch-jobs', secret), body := jsonb_build_object('record_id', new.id), timeout_milliseconds := 5000);
  return new;
end $$;
revoke execute on function merch.records_assess_notify() from public, anon, authenticated;
