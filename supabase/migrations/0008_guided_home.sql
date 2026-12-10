-- A guided home for first-time founders: each step says why it matters and roughly how
-- long it takes, and each journey stage has milestones that show what finishing it means.

alter table public.tasks
  add column if not exists why text,       -- one plain sentence on why this step matters
  add column if not exists minutes int;    -- rough time it takes the person doing it

create table if not exists public.milestones (
  id uuid primary key default gen_random_uuid(),
  venture_id uuid not null references public.ventures on delete cascade,
  stage text not null check (stage in ('idea','pitch','validate','brand','launch','grow')),
  title text not null,
  done boolean not null default false,
  position int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists milestones_venture on public.milestones (venture_id, stage, position);
alter table public.milestones enable row level security;

drop policy if exists "view milestones" on public.milestones;
drop policy if exists "tick milestones" on public.milestones;
create policy "view milestones" on public.milestones for select
  using (public.can_view(venture_id, 'tasks'));
create policy "tick milestones" on public.milestones for update
  using (public.can_edit(venture_id, 'tasks'));

grant all on public.milestones to anon, authenticated, service_role;
