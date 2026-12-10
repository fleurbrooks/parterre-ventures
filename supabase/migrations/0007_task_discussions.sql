-- Each step of work opens into its own page with a discussion: comments and
-- feedback from people, and the Project Manager's replies, kept with the step.
alter table public.messages
  add column if not exists task_id uuid references public.tasks on delete cascade;
create index if not exists messages_task on public.messages (task_id, created_at);
