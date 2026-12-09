-- Project Manager messages can carry tick-box lists and quick choices, and anyone
-- in the conversation can reply in a thread under a message.
alter table public.messages
  add column if not exists parent_id uuid references public.messages on delete cascade,
  add column if not exists blocks jsonb not null default '[]'::jsonb,     -- [{id,type:'checklist'|'choice',...}]
  add column if not exists responses jsonb not null default '{}'::jsonb;  -- {blockId:{checked:[i],chose:'x',by:'name'}}
create index if not exists messages_parent on public.messages (parent_id);
