-- Your pathway: each venture's practical map. The Project Manager proposes the parts
-- (modules) and the small steps inside each one from a short setup questionnaire; the
-- founder approves it, and can revise it any time. Also: human experts the PM suggests,
-- and printable checklists.

alter table public.ventures
  add column if not exists setup_answers jsonb,          -- the questionnaire, as {question_key: answer}
  add column if not exists pathway_status text not null default 'none'
    check (pathway_status in ('none','drafting','proposed','live')),
  add column if not exists pathway_proposal jsonb,       -- the PM's proposed plan, waiting for approval
  add column if not exists pathway_feedback text;        -- what the founder asked to change

create table if not exists public.pathway_modules (
  id uuid primary key default gen_random_uuid(),
  venture_id uuid not null references public.ventures on delete cascade,
  title text not null,
  summary text,                                  -- one plain sentence: what this part achieves
  kind text not null default 'build'
    check (kind in ('numbers','creative','admin','research','build','people')),
  expert text,                                   -- which AI expert leads it
  position int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists pathway_modules_venture on public.pathway_modules (venture_id, position);

create table if not exists public.pathway_steps (
  id uuid primary key default gen_random_uuid(),
  module_id uuid not null references public.pathway_modules on delete cascade,
  venture_id uuid not null references public.ventures on delete cascade,
  title text not null,
  why text,
  minutes int,
  owner_label text,
  done boolean not null default false,
  done_at timestamptz,
  position int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists pathway_steps_module on public.pathway_steps (module_id, position);
create index if not exists pathway_steps_venture on public.pathway_steps (venture_id);

create table if not exists public.human_experts (
  id uuid primary key default gen_random_uuid(),
  venture_id uuid not null references public.ventures on delete cascade,
  role text not null,                            -- e.g. Accountant
  when_needed text,                              -- when to bring them in
  fee_note text,                                 -- rough fee range, AUD
  brief text,                                    -- a ready-made brief to send them (markdown)
  status text not null default 'suggested' check (status in ('suggested','engaged','parked')),
  position int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists human_experts_venture on public.human_experts (venture_id, position);

create table if not exists public.checklists (
  id uuid primary key default gen_random_uuid(),
  venture_id uuid not null references public.ventures on delete cascade,
  title text not null,
  note text,
  items jsonb not null default '[]'::jsonb,      -- [{text, done}]
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists checklists_venture on public.checklists (venture_id, created_at desc);

alter table public.pathway_modules enable row level security;
alter table public.pathway_steps enable row level security;
alter table public.human_experts enable row level security;
alter table public.checklists enable row level security;

drop policy if exists "view modules" on public.pathway_modules;
drop policy if exists "view steps" on public.pathway_steps;
drop policy if exists "tick steps" on public.pathway_steps;
drop policy if exists "view human experts" on public.human_experts;
drop policy if exists "view checklists" on public.checklists;
drop policy if exists "tick checklists" on public.checklists;

create policy "view modules" on public.pathway_modules for select using (public.can_view(venture_id, 'tasks'));
create policy "view steps" on public.pathway_steps for select using (public.can_view(venture_id, 'tasks'));
create policy "tick steps" on public.pathway_steps for update using (public.can_edit(venture_id, 'tasks'));
create policy "view human experts" on public.human_experts for select using (public.is_member(venture_id));
create policy "view checklists" on public.checklists for select using (public.can_view(venture_id, 'tasks'));
create policy "tick checklists" on public.checklists for update using (public.can_edit(venture_id, 'tasks'));

grant all on public.pathway_modules, public.pathway_steps, public.human_experts, public.checklists to anon, authenticated, service_role;
