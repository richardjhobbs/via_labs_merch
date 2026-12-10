-- One inbox across tracks (founder, 10 Dec 2026): when inbound cannot tell development from production the
-- thread is flagged for a person to choose, never silently filed as production.
alter table merch.threads add column if not exists track_unsure boolean not null default false;
