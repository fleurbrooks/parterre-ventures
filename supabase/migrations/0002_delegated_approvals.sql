-- Fleur can give a collaborator approval rights in a venture:
-- approvals permission "edit" means that person can approve, decline or ask.
drop policy if exists "owner decides approvals" on public.approvals;
create policy "approvers decide approvals" on public.approvals for update
  using (public.can_edit(venture_id, 'approvals'));
