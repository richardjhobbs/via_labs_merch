-- VIA approval for companies that join the network directly (founder, 19 Dec 2026): a network-only company
-- drafts and edits its profile, sends it to VIA, and may publish only once VIA Labs has approved it in the
-- console. Written only by server code under the service role (the table grants members select only).
alter table merch.network_profiles
  add column if not exists approval text not null default 'none' check (approval in ('none', 'requested', 'approved', 'declined')),
  add column if not exists approval_requested_at timestamptz,
  add column if not exists approval_requested_by_name text,
  add column if not exists approval_decided_at timestamptz,
  add column if not exists approval_decided_by text,
  add column if not exists approval_note text;
create index if not exists network_profiles_approval_requested on merch.network_profiles (approval_requested_at) where approval = 'requested';
