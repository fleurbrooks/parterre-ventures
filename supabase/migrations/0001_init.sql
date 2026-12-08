-- Parterre Ventures: initial schema.
-- One Studio owner (Fleur) sees and approves everything.
-- Collaborators see only the ventures they are added to, and only the modules
-- their per-venture permissions allow. The database enforces this (RLS), so a
-- bug in a screen cannot leak another venture's data.

create extension if not exists pgcrypto;

-- Studio-wide settings (single row).
create table public.studio_settings (
  id int primary key default 1 check (id = 1),
  owner_email text not null,
  monthly_ai_cap_usd numeric(10,2) not null default 300,
  model_pm text not null default 'anthropic:claude-opus-5-5',
  model_specialist text not null default 'anthropic:claude-sonnet-5-5',
  model_quick text not null default 'anthropic:claude-haiku-5-5',
  updated_at timestamptz not null default now()
);

-- Replace with the owner's sign-in email before running.
insert into public.studio_settings (id, owner_email) values (1, 'OWNER_EMAIL_HERE');

create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  email text not null,
  full_name text,
  is_owner boolean not null default false,
  created_at timestamptz not null default now()
);

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, is_owner)
  values (
    new.id,
    new.email,
    lower(new.email) = lower((select owner_email from public.studio_settings where id = 1))
  );
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create table public.ventures (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  one_liner text,
  original_idea text not null,
  status text not null default 'pitching'
    check (status in ('idea','pitching','active','paused','archived')),
  headline text,                       -- "what matters now", set by the Project Manager
  brand_color text,                    -- each venture can carry its own accent
  monthly_ai_cap_usd numeric(10,2) not null default 30,
  pm_busy boolean not null default false,
  created_by uuid references public.profiles,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Modules a permission can name: conversation, tasks, deliverables, approvals, costs.
-- Levels: none < view < propose < edit. Only the owner can ever approve.
create table public.venture_members (
  venture_id uuid not null references public.ventures on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  permissions jsonb not null default
    '{"conversation":"edit","tasks":"edit","deliverables":"view","approvals":"propose","costs":"none"}'::jsonb,
  added_at timestamptz not null default now(),
  primary key (venture_id, user_id)
);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  venture_id uuid not null references public.ventures on delete cascade,
  author_type text not null check (author_type in ('user','pm','specialist','system')),
  author_id uuid references public.profiles,
  agent_name text,
  body text not null,
  created_at timestamptz not null default now()
);
create index on public.messages (venture_id, created_at);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  venture_id uuid not null references public.ventures on delete cascade,
  title text not null,
  detail text,
  owner_label text,                    -- e.g. Project Manager, Research specialist, Fleur, Adam
  status text not null default 'todo' check (status in ('todo','doing','waiting','done')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.tasks (venture_id, status);

create table public.deliverables (
  id uuid primary key default gen_random_uuid(),
  venture_id uuid not null references public.ventures on delete cascade,
  title text not null,
  kind text not null default 'document',
  body text not null,                  -- markdown
  version int not null default 1,
  supersedes uuid references public.deliverables,
  created_at timestamptz not null default now()
);
create index on public.deliverables (venture_id, created_at desc);

create table public.approvals (
  id uuid primary key default gen_random_uuid(),
  venture_id uuid not null references public.ventures on delete cascade,
  title text not null,
  detail text,
  est_cost_aud numeric(12,2),
  consequences text,
  proposed_by_type text not null check (proposed_by_type in ('pm','user')),
  proposed_by uuid references public.profiles,
  status text not null default 'pending'
    check (status in ('pending','approved','declined','question')),
  decided_by uuid references public.profiles,
  decided_at timestamptz,
  decision_note text,
  created_at timestamptz not null default now()
);
create index on public.approvals (status, created_at desc);

create table public.ai_usage (
  id uuid primary key default gen_random_uuid(),
  venture_id uuid references public.ventures on delete set null,
  provider text not null,
  model text not null,
  purpose text not null,
  input_tokens int not null default 0,
  output_tokens int not null default 0,
  cache_read_tokens int not null default 0,
  cache_write_tokens int not null default 0,
  cost_usd numeric(12,5) not null default 0,
  created_at timestamptz not null default now()
);
create index on public.ai_usage (venture_id, created_at);

-- Shared Studio library: de-identified lessons only. Owner-only.
create table public.library_items (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text not null,
  source_note text,                    -- which kind of venture it came from, never private detail
  approved boolean not null default false,
  created_at timestamptz not null default now()
);

-- Activity log of who did what.
create table public.activity (
  id uuid primary key default gen_random_uuid(),
  venture_id uuid references public.ventures on delete cascade,
  actor_label text not null,
  action text not null,
  created_at timestamptz not null default now()
);

-- ---------- Permission helpers ----------
create or replace function public.is_owner() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select is_owner from public.profiles where id = auth.uid()), false)
$$;

create or replace function public.module_level(v uuid, module text) returns text
language sql stable security definer set search_path = public as $$
  select case
    when public.is_owner() then 'edit'
    else coalesce(
      (select permissions ->> module from public.venture_members
        where venture_id = v and user_id = auth.uid()),
      'none')
  end
$$;

create or replace function public.can_view(v uuid, module text) returns boolean
language sql stable as $$ select public.module_level(v, module) in ('view','propose','edit') $$;

create or replace function public.can_propose(v uuid, module text) returns boolean
language sql stable as $$ select public.module_level(v, module) in ('propose','edit') $$;

create or replace function public.can_edit(v uuid, module text) returns boolean
language sql stable as $$ select public.module_level(v, module) = 'edit' $$;

create or replace function public.is_member(v uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_owner() or exists (
    select 1 from public.venture_members where venture_id = v and user_id = auth.uid())
$$;

-- ---------- Row-level security ----------
alter table public.studio_settings enable row level security;
alter table public.profiles enable row level security;
alter table public.ventures enable row level security;
alter table public.venture_members enable row level security;
alter table public.messages enable row level security;
alter table public.tasks enable row level security;
alter table public.deliverables enable row level security;
alter table public.approvals enable row level security;
alter table public.ai_usage enable row level security;
alter table public.library_items enable row level security;
alter table public.activity enable row level security;

create policy "owner reads settings" on public.studio_settings for select using (public.is_owner());
create policy "owner updates settings" on public.studio_settings for update using (public.is_owner());

create policy "see self or owner sees all" on public.profiles for select
  using (id = auth.uid() or public.is_owner());

create policy "members see their ventures" on public.ventures for select using (public.is_member(id));
create policy "owner creates ventures" on public.ventures for insert with check (public.is_owner());
create policy "owner updates ventures" on public.ventures for update using (public.is_owner());
create policy "owner deletes ventures" on public.ventures for delete using (public.is_owner());

create policy "see own membership" on public.venture_members for select
  using (user_id = auth.uid() or public.is_owner());
create policy "owner manages members" on public.venture_members for all
  using (public.is_owner()) with check (public.is_owner());

create policy "view conversation" on public.messages for select
  using (public.can_view(venture_id, 'conversation'));
create policy "post to conversation" on public.messages for insert
  with check (public.can_edit(venture_id, 'conversation')
              and author_type = 'user' and author_id = auth.uid());

create policy "view tasks" on public.tasks for select using (public.can_view(venture_id, 'tasks'));
create policy "add tasks" on public.tasks for insert with check (public.can_edit(venture_id, 'tasks'));
create policy "update tasks" on public.tasks for update using (public.can_edit(venture_id, 'tasks'));

create policy "view deliverables" on public.deliverables for select
  using (public.can_view(venture_id, 'deliverables'));

create policy "view approvals" on public.approvals for select
  using (public.can_view(venture_id, 'approvals'));
create policy "propose approvals" on public.approvals for insert
  with check (public.can_propose(venture_id, 'approvals')
              and proposed_by_type = 'user' and proposed_by = auth.uid() and status = 'pending');
-- Only the owner can decide. Collaborators can propose, never approve.
create policy "owner decides approvals" on public.approvals for update using (public.is_owner());

create policy "view costs" on public.ai_usage for select
  using (public.is_owner() or (venture_id is not null and public.can_view(venture_id, 'costs')));

create policy "owner library" on public.library_items for all
  using (public.is_owner()) with check (public.is_owner());

create policy "view activity" on public.activity for select
  using (public.is_owner() or (venture_id is not null and public.is_member(venture_id)));

-- Live updates for the conversation and approvals screens.
alter publication supabase_realtime add table public.messages, public.approvals, public.tasks;
