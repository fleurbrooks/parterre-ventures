-- Google Drive: Fleur connects her Google account once, then links a Drive folder to
-- each venture. The Project Manager reads, adds and edits files only inside that folder.
-- The sign-in token is stored encrypted, in a table nobody can read through the API
-- (row-level security on, no policies): only the server's service role reaches it.
create table if not exists public.google_connection (
  id int primary key default 1 check (id = 1),
  email text not null,
  refresh_token_enc text not null,
  scope text,
  connected_at timestamptz not null default now()
);
alter table public.google_connection enable row level security;
revoke all on public.google_connection from anon, authenticated;
grant all on public.google_connection to service_role;

alter table public.ventures add column if not exists drive_folder_id text;
alter table public.ventures add column if not exists drive_folder_name text;
