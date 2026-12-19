-- The Graphic designer: every venture can ask for logos, labels, social graphics, mockups and other imagery.
-- Each request is one row; what the designer makes is saved in the venture's Files and listed here.
-- mode 'artwork' = print-ready vector artwork (SVG, drawn by Claude, at the exact size asked for)
-- mode 'image'   = pictures and mockups from an image model (needs an OpenAI key in the app settings)
create table if not exists public.designs (
  id uuid primary key default gen_random_uuid(),
  venture_id uuid not null references public.ventures on delete cascade,
  kind text not null default 'other',              -- logo, label, social, mockup, packaging, other
  mode text not null default 'artwork' check (mode in ('artwork','image')),
  brief text not null,
  size_note text,                                  -- e.g. "70 x 30 mm wrap label" or "square post"
  count int not null default 3 check (count between 1 and 4),
  reference_file_id uuid references public.venture_files on delete set null, -- a photo or earlier design to start from
  based_on uuid references public.designs on delete set null,             -- "change this one"
  status text not null default 'working' check (status in ('working','done','failed')),
  problem text,
  file_ids jsonb not null default '[]'::jsonb,     -- [venture_files id]
  notes text,                                      -- the designer's note on what it made
  cost_usd numeric(10,4) not null default 0,
  requested_by uuid references public.profiles,
  requested_by_type text not null default 'person' check (requested_by_type in ('person','pm')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists designs_venture on public.designs (venture_id, created_at desc);

alter table public.designs enable row level security;
drop policy if exists "view designs" on public.designs;
-- Reads follow Marketing access; every change goes through the app's server, which checks access first.
create policy "view designs" on public.designs for select using (public.can_view(venture_id, 'marketing'));
grant all on public.designs to anon, authenticated, service_role;
