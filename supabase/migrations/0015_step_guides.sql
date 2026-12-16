-- Who has taken each pathway step on, and each step's own step-by-step guide.
alter table public.pathway_steps add column if not exists owner_user_id uuid references public.profiles (id) on delete set null;
alter table public.pathway_steps add column if not exists guide jsonb;
alter table public.pathway_steps add column if not exists guide_at timestamptz;
alter table public.pathway_steps add column if not exists guide_checked int[] not null default '{}';
create index if not exists pathway_steps_owner_user on public.pathway_steps (owner_user_id) where not done;

-- When the Project Manager last checked that the venture's site matches where things are up to.
alter table public.ventures add column if not exists aligned_at timestamptz;
