-- Who is copied and why (founder, 15 Dec 2026): the agent and the drafting code preload the copy list from the
-- message being answered, our last email to that company on the same PO or style, and the people who handle the
-- subject; a person changes it before approval. Keyed by address: { why, name }.
alter table merch.drafts add column if not exists cc_why jsonb not null default '{}'::jsonb;
