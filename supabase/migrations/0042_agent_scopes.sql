-- Agent scopes (founder, 9 Dec 2026): what an agent is told comes from four scopes and never crosses them.
--   platform  the rules in code, the same for every company; no platform memory
--   company   agents.soul (how this company wants its agent to work), company lessons and library documents
--   customer  lessons and library documents for one of the company's customers, used only in work for that customer
--   desk      reserved
-- Nothing moves up a scope by itself: a lesson is proposed and a person confirms it; a company's lesson reaches
-- other companies only as a code change by VIA Labs.

-- 1. One field for the company part of the soul. prompt_overrides was read into the prompt and had no editor;
--    soul was shown and never read. soul is now the one that is read; prompt_overrides stays for the running
--    release and is no longer read after it.
update merch.agents set soul = prompt_overrides where soul is null and nullif(btrim(prompt_overrides), '') is not null;
comment on column merch.agents.prompt_overrides is 'Retired 9 Dec 2026: the company part of an agent''s instructions is agents.soul. Not read.';
comment on column merch.agents.soul is 'How this company wants the agent to work. Added after the platform rules, never overrides them. Changed only through server code (owner or VIA Labs) with a ledger row.';
alter table merch.agents drop constraint if exists agents_soul_len;
alter table merch.agents add constraint agents_soul_len check (soul is null or length(soul) <= 2000);

-- Members may still update their agents (name, languages, status) under RLS, but the soul only through server code.
create or replace function merch.agents_soul_guard() returns trigger language plpgsql as $$
begin
  if coalesce(auth.role(), '') in ('authenticated', 'anon') then
    if tg_op = 'INSERT' and new.soul is not null then raise exception 'agents.soul is set through the workspace';
    elsif tg_op = 'UPDATE' and new.soul is distinct from old.soul then raise exception 'agents.soul is set through the workspace';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists agents_soul_guard on merch.agents;
create trigger agents_soul_guard before insert or update on merch.agents for each row execute function merch.agents_soul_guard();

-- 2. Lessons can come from a correction a person makes in chat, not only from an edited or rejected draft.
alter table merch.agent_lessons
  add column if not exists source text not null default 'draft' check (source in ('draft', 'chat')),
  add column if not exists proposed_by uuid;

-- 3. A customer-scoped lesson or document must name a customer of the same company; a company one names nobody.
create or replace function merch.scope_guard() returns trigger language plpgsql security definer set search_path = merch, public as $$
begin
  if new.scope = 'company' then
    new.scope_id := null;
  elsif new.scope = 'customer' then
    if new.scope_id is null or not exists (select 1 from merch.parties p where p.id = new.scope_id and p.tenant_id = new.tenant_id) then
      raise exception 'a customer-scoped row needs a customer of the same company';
    end if;
  elsif new.scope = 'desk' then
    if new.scope_id is null or not exists (select 1 from merch.agents a where a.id = new.scope_id and a.tenant_id = new.tenant_id) then
      raise exception 'a desk-scoped row needs a desk of the same company';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists agent_lessons_scope_guard on merch.agent_lessons;
create trigger agent_lessons_scope_guard before insert or update of scope, scope_id, tenant_id on merch.agent_lessons for each row execute function merch.scope_guard();
drop trigger if exists knowledge_docs_scope_guard on merch.knowledge_docs;
create trigger knowledge_docs_scope_guard before insert or update of scope, scope_id, tenant_id on merch.knowledge_docs for each row execute function merch.scope_guard();
create index if not exists agent_lessons_scope on merch.agent_lessons (tenant_id, scope, scope_id) where status = 'confirmed';
create index if not exists knowledge_docs_scope on merch.knowledge_docs (tenant_id, scope, scope_id);

-- 4. Library search: company documents always; a customer's documents only when the work is for that customer.
--    The old three-argument form returned every customer's manual; with it gone, a caller that names no customer
--    gets company documents only.
drop function if exists merch.search_knowledge(uuid, text, integer);
create or replace function merch.search_knowledge(p_tenant uuid, p_query text, p_n integer default 5, p_customer uuid default null)
returns table (id uuid, title text, scope text, scope_id uuid, passage text, rank real)
language plpgsql stable security definer set search_path = merch, public as $$
declare q tsquery;
begin
  q := nullif(replace(plainto_tsquery('english', p_query)::text, '&', '|'), '')::tsquery;
  if q is null then return; end if;
  return query
    select d.id, d.title, d.scope, d.scope_id,
           ts_headline('english', d.body, q, 'MaxWords=60, MinWords=25, MaxFragments=2'),
           ts_rank(d.tsv, q)
    from merch.knowledge_docs d
    where d.tenant_id = p_tenant and d.tsv @@ q
      and (d.scope = 'company' or (d.scope = 'customer' and p_customer is not null and d.scope_id = p_customer))
    order by 6 desc limit greatest(1, least(p_n, 10));
end $$;
revoke all on function merch.search_knowledge(uuid, text, integer, uuid) from public, anon, authenticated;
grant execute on function merch.search_knowledge(uuid, text, integer, uuid) to service_role;
