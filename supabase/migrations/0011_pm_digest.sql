-- A short summary of each venture's conversation with its Project Manager, with the main
-- topics linked to where they were discussed. Refreshed (cheaply) after each PM reply.
alter table public.ventures
  add column if not exists pm_digest jsonb,          -- {summary, topics:[{title, line, message_id, open}]}
  add column if not exists pm_digest_at timestamptz;
