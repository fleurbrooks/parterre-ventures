-- The Experts room: Fleur talks with each AI expert directly at Studio level, and the
-- guidance she settles on becomes that expert's playbook, applied to one, some or all
-- ventures. Project Managers and experts read the playbook notes that apply to a venture.
create table if not exists public.expert_notes (
  id uuid primary key default gen_random_uuid(),
  expert text not null,                       -- key, e.g. social, finance, pm
  body text not null,
  venture_ids uuid[],                         -- null = every venture
  created_at timestamptz not null default now()
);
create index if not exists expert_notes_expert on public.expert_notes (expert, created_at desc);

create table if not exists public.expert_messages (
  id uuid primary key default gen_random_uuid(),
  expert text not null,
  role text not null check (role in ('user','expert')),
  body text not null,
  suggestion text,                            -- a playbook note the expert suggests
  created_at timestamptz not null default now()
);
create index if not exists expert_messages_expert on public.expert_messages (expert, created_at);

alter table public.expert_notes enable row level security;
alter table public.expert_messages enable row level security;
drop policy if exists "owner expert notes" on public.expert_notes;
drop policy if exists "owner expert messages" on public.expert_messages;
create policy "owner expert notes" on public.expert_notes for all using (public.is_owner()) with check (public.is_owner());
create policy "owner expert messages" on public.expert_messages for all using (public.is_owner()) with check (public.is_owner());
grant all on public.expert_notes, public.expert_messages to anon, authenticated, service_role;
