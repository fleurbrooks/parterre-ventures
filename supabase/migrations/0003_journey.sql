-- Guided journey: every venture moves through stages, the Project Manager keeps a short
-- note for the venture's home, and suggestions sit in "Worth exploring".

alter table public.ventures
  add column if not exists stage text not null default 'idea'
    check (stage in ('idea','pitch','validate','brand','launch','grow')),
  add column if not exists pm_note text;          -- 1–3 sentences in the PM's voice

-- Order of upcoming work ("Next, starting automatically").
alter table public.tasks add column if not exists position int not null default 0;

create table if not exists public.suggestions (
  id uuid primary key default gen_random_uuid(),
  venture_id uuid references public.ventures on delete cascade,  -- null = Studio-wide (Mentor)
  title text not null,
  detail text,
  source text not null default 'pm' check (source in ('pm','mentor')),
  status text not null default 'open' check (status in ('open','exploring','dismissed')),
  created_at timestamptz not null default now()
);
create index if not exists suggestions_venture on public.suggestions (venture_id, status);
alter table public.suggestions enable row level security;

create policy "view suggestions" on public.suggestions for select
  using (case when venture_id is null then public.is_owner() else public.can_view(venture_id, 'tasks') end);
create policy "act on suggestions" on public.suggestions for update
  using (case when venture_id is null then public.is_owner() else public.can_edit(venture_id, 'conversation') end);

-- Ventures that already wrote their pitch are at the pitch stage.
update public.ventures v set stage = 'pitch'
  where stage = 'idea' and exists (select 1 from public.deliverables d where d.venture_id = v.id and d.kind = 'pitch');

alter publication supabase_realtime add table public.suggestions;
