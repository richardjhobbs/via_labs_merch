-- Several people at one company, each for their own subjects (founder, 15 Dec 2026).
-- contacts.streams: the subjects this person handles; a new message on one of them goes to them, else to the main contact.
-- drafts.cc_addrs: contacts of the same party copied on the message, set by a person before approval.
alter table merch.contacts add column if not exists streams text[] not null default '{}';
alter table merch.drafts add column if not exists cc_addrs text[] not null default '{}';
