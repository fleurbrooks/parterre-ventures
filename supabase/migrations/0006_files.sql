-- Files, images and reference links per venture. Files live in a private storage
-- bucket under <venture_id>/...; the Project Manager reads each one and keeps a summary.
create table if not exists public.venture_files (
  id uuid primary key default gen_random_uuid(),
  venture_id uuid not null references public.ventures on delete cascade,
  kind text not null check (kind in ('file','link')),
  name text not null,
  url text,                 -- links only
  storage_path text,        -- files only
  mime text,
  size_bytes bigint,
  note text,                -- what it is / why it matters, from the person adding it
  summary text,             -- what the Project Manager took from it
  added_by uuid references public.profiles,
  created_at timestamptz not null default now()
);
create index if not exists venture_files_venture on public.venture_files (venture_id, created_at desc);
alter table public.venture_files enable row level security;

create policy "view venture files" on public.venture_files for select
  using (public.can_view(venture_id, 'deliverables'));
create policy "add venture files" on public.venture_files for insert
  with check (public.can_edit(venture_id, 'conversation') and added_by = auth.uid());
create policy "remove venture files" on public.venture_files for delete
  using (public.is_owner() or added_by = auth.uid());

grant all on public.venture_files to anon, authenticated, service_role;

insert into storage.buckets (id, name, public, file_size_limit)
values ('venture-files', 'venture-files', false, 52428800)
on conflict (id) do nothing;

create policy "read venture files" on storage.objects for select to authenticated
  using (bucket_id = 'venture-files' and public.can_view(((storage.foldername(name))[1])::uuid, 'deliverables'));
create policy "upload venture files" on storage.objects for insert to authenticated
  with check (bucket_id = 'venture-files' and public.can_edit(((storage.foldername(name))[1])::uuid, 'conversation'));
create policy "delete venture files" on storage.objects for delete to authenticated
  using (bucket_id = 'venture-files' and (public.is_owner() or owner_id = auth.uid()::text));
