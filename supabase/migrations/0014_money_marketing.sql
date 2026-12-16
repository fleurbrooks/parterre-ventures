-- Money and Marketing: two spaces in every venture.
-- Money: every cost (one-off or monthly), income, and a simple projection with scenarios.
-- Marketing: the venture's brand kit, its marketing plan, a calendar of posts and a log.
-- Two new permission modules, "money" and "marketing", set per collaborator in Settings.

-- ── Money ───────────────────────────────────────────────
create table if not exists public.finance_items (
  id uuid primary key default gen_random_uuid(),
  venture_id uuid not null references public.ventures on delete cascade,
  title text not null,
  kind text not null default 'one_off' check (kind in ('one_off','monthly','income')),
  category text,                                   -- e.g. Stock, Packaging, Software, Marketing
  amount_aud numeric(12,2) not null default 0,
  status text not null default 'planned' check (status in ('planned','approved','paid','declined')),
  spent_on date,
  note text,
  approval_id uuid references public.approvals on delete set null,
  file_id uuid references public.venture_files on delete set null,  -- receipt or quote
  added_by uuid references public.profiles,
  added_by_type text not null default 'person' check (added_by_type in ('person','pm')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists finance_items_venture on public.finance_items (venture_id, created_at);
create index if not exists finance_items_approval on public.finance_items (approval_id);

-- One projection per venture. drivers: {price, unit_cost, units, growth_pct, other_monthly, start_month}
create table if not exists public.finance_models (
  venture_id uuid primary key references public.ventures on delete cascade,
  template text not null default 'product' check (template in ('product','digital','service','project','spend')),
  drivers jsonb not null default '{}'::jsonb,
  budget_aud numeric(12,2),
  note text,
  updated_at timestamptz not null default now()
);

-- ── Marketing ───────────────────────────────────────────
create table if not exists public.brand_kits (
  venture_id uuid primary key references public.ventures on delete cascade,
  tagline text,
  colours jsonb not null default '[]'::jsonb,      -- [{hex, name}]
  heading_font text,
  body_font text,
  voice text,
  audience text,
  avoid text,
  logo_file_id uuid references public.venture_files on delete set null,
  canva_url text,
  updated_at timestamptz not null default now()
);

create table if not exists public.marketing_plans (
  venture_id uuid primary key references public.ventures on delete cascade,
  goal text,
  audiences text,
  channels jsonb not null default '[]'::jsonb,     -- ["Instagram", "Email", ...]
  messages text,
  campaigns jsonb not null default '[]'::jsonb,    -- [{name, starts, ends, goal}]
  updated_at timestamptz not null default now()
);

create table if not exists public.posts (
  id uuid primary key default gen_random_uuid(),
  venture_id uuid not null references public.ventures on delete cascade,
  title text not null,
  channel text not null default 'Instagram',
  caption text,
  visual_note text,                                -- what the image or video should show
  media jsonb not null default '[]'::jsonb,        -- [venture_files id]
  scheduled_for timestamptz,                       -- null = an idea with no date yet
  status text not null default 'draft' check (status in ('idea','draft','ready','posted')),
  posted_url text,
  added_by_type text not null default 'person' check (added_by_type in ('person','pm')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists posts_venture_when on public.posts (venture_id, scheduled_for);

create table if not exists public.marketing_log (
  id uuid primary key default gen_random_uuid(),
  venture_id uuid not null references public.ventures on delete cascade,
  happened_on date not null default current_date,
  title text not null,
  channel text,
  result text,                                     -- reach, saves, clicks, sales, replies
  post_id uuid references public.posts on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists marketing_log_venture on public.marketing_log (venture_id, happened_on desc);

-- ── Access ──────────────────────────────────────────────
alter table public.finance_items enable row level security;
alter table public.finance_models enable row level security;
alter table public.brand_kits enable row level security;
alter table public.marketing_plans enable row level security;
alter table public.posts enable row level security;
alter table public.marketing_log enable row level security;

drop policy if exists "view money" on public.finance_items;
drop policy if exists "view money model" on public.finance_models;
drop policy if exists "view brand" on public.brand_kits;
drop policy if exists "view plan" on public.marketing_plans;
drop policy if exists "view posts" on public.posts;
drop policy if exists "view log" on public.marketing_log;

-- Reads go through these policies; every change goes through the app's server, which checks access first.
create policy "view money" on public.finance_items for select using (public.can_view(venture_id, 'money'));
create policy "view money model" on public.finance_models for select using (public.can_view(venture_id, 'money'));
create policy "view brand" on public.brand_kits for select using (public.can_view(venture_id, 'marketing'));
create policy "view plan" on public.marketing_plans for select using (public.can_view(venture_id, 'marketing'));
create policy "view posts" on public.posts for select using (public.can_view(venture_id, 'marketing'));
create policy "view log" on public.marketing_log for select using (public.can_view(venture_id, 'marketing'));

grant all on public.finance_items, public.finance_models, public.brand_kits, public.marketing_plans, public.posts, public.marketing_log
  to anon, authenticated, service_role;

-- Existing collaborators: Marketing follows what they can do with the work today.
-- Money stays off until Fleur turns it on for them in Settings.
update public.venture_members
  set permissions = permissions
    || jsonb_build_object('marketing', coalesce(permissions ->> 'tasks', 'none'))
    || jsonb_build_object('money', 'none')
  where not (permissions ? 'marketing');
