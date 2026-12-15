-- Quality approval on the materials library (docs/costing.md, Stage C; founder, 15 Dec 2026). A library row is a
-- quality: the fabric, trim or packing item itself. When a tech pack is read, its bill of materials is set against
-- the library, and a quality is approved (or refused) once, by a person, with who decided: us or the customer.
-- The decision is on the row; every change is a ledger row written by the server. Members still only read.
alter table merch.cost_library
  add column if not exists quality text not null default 'unapproved' check (quality in ('unapproved', 'approved', 'rejected')),
  add column if not exists quality_source text check (quality_source in ('us', 'customer')),
  add column if not exists quality_by_name text,
  add column if not exists quality_at timestamptz,
  add column if not exists quality_note text,
  add column if not exists ref text,                              -- the mill's or supplier's article number
  add column if not exists aliases text[] not null default '{}';  -- other names a person said are this quality
