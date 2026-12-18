-- Ventures the Studio owner keeps off their own Studio screens (home, site menu, Inbox),
-- for example while showing someone their screen. Owner-only, like the rest of studio_settings:
-- collaborators and the ventures' work are unaffected.
alter table public.studio_settings
  add column if not exists hidden_venture_ids uuid[] not null default '{}';
