-- A draft an owner or manager decided for the person whose decision it was (founder, 15 Dec 2026): who it was for,
-- so that person is told and sees it on My day. The reason is decision_note, which the decision requires.
alter table merch.drafts add column if not exists on_behalf_of uuid[];
create index if not exists drafts_on_behalf_idx on merch.drafts using gin (on_behalf_of) where on_behalf_of is not null;
