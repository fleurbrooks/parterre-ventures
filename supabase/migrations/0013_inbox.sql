-- The Studio Inbox: every venture's updates, the decisions only Fleur can make, the daily
-- morning update and build news, in one place in the app. Posts come from the app's own
-- Project Managers and from outside work sessions through a private, key-protected link.
create table if not exists public.studio_posts (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('update','decision','morning','build')),
  venture_id uuid references public.ventures on delete cascade,  -- null = Studio-wide
  source text not null default 'studio' check (source in ('pm','thread','studio')),
  source_ref text,                     -- which work session posted it (so its answers go back there)
  external_key text unique,            -- lets a session update or withdraw what it posted
  title text not null,
  body text,                           -- markdown
  options jsonb,                       -- decision: ["Yes","No"] or other short options
  recommended int,                     -- decision: index of the recommended option
  why text,                            -- decision: why that option is recommended
  cost_aud numeric(12,2),
  status text not null default 'open' check (status in ('open','answered','withdrawn')),
  answer text,
  answer_note text,
  answered_by uuid references public.profiles,
  answered_at timestamptz,
  picked_up_at timestamptz,            -- when the session that asked collected the answer
  created_at timestamptz not null default now()
);
create index if not exists studio_posts_feed on public.studio_posts (kind, created_at desc);
create index if not exists studio_posts_open on public.studio_posts (status, kind) where kind = 'decision';
create index if not exists studio_posts_venture on public.studio_posts (venture_id, created_at desc);

-- The key that outside work sessions use to post. Only its hash is kept.
alter table public.studio_settings add column if not exists inbox_key_hash text;
alter table public.studio_settings add column if not exists inbox_key_hint text;

alter table public.studio_posts enable row level security;
drop policy if exists "owner inbox" on public.studio_posts;
drop policy if exists "members see venture updates" on public.studio_posts;
create policy "owner inbox" on public.studio_posts for all using (public.is_owner()) with check (public.is_owner());
-- Collaborators see the progress updates of their own ventures, nothing else.
create policy "members see venture updates" on public.studio_posts for select
  using (kind = 'update' and venture_id is not null and public.is_member(venture_id));
grant all on public.studio_posts to anon, authenticated, service_role;
