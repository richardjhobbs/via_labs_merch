-- 0052 Costing, Stage B (docs/costing.md): factory quotes and the quote to the customer are sheets that name a
-- party. Two things the Stage A guard and index did not allow for:
--   1. a party that is deleted or purged (lib/party-lifecycle.ts) unlinks its sheets, so a fixed sheet may lose
--      its party (to null only, never to another party);
--   2. two unlinked sheets of the same style, kind and version must not collide, so version uniqueness is kept
--      for our own sheets and for sheets that still name a party.

create or replace function merch.cost_sheet_guard() returns trigger language plpgsql security definer set search_path = merch as $$
begin
  if old.status <> 'draft' then
    if (new.style_id, new.kind, new.version, new.currency, new.incoterm, new.quantity, new.sam, new.rules, new.totals, new.confirmed_at, new.confirmed_by)
       is distinct from (old.style_id, old.kind, old.version, old.currency, old.incoterm, old.quantity, old.sam, old.rules, old.totals, old.confirmed_at, old.confirmed_by)
       or (new.party_id is distinct from old.party_id and new.party_id is not null) then
      raise exception 'a confirmed cost sheet is fixed: make a new version';
    end if;
    if new.status = 'draft' then raise exception 'a confirmed cost sheet does not go back to draft'; end if;
  end if;
  if new.status = 'approved' and old.status <> 'approved' and auth.uid() is not null
     and coalesce(merch.my_role(new.tenant_id)::text, '') not in ('owner', 'manager') then
    raise exception 'only an owner or manager approves a costing';
  end if;
  return new;
end $$;
revoke execute on function merch.cost_sheet_guard() from public, anon, authenticated;

drop index if exists merch.cost_sheets_version;
create unique index if not exists cost_sheets_version_own on merch.cost_sheets (style_id, version) where kind = 'internal';
create unique index if not exists cost_sheets_version_party on merch.cost_sheets (style_id, kind, party_id, version) where kind <> 'internal' and party_id is not null;
