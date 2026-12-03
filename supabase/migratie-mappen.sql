-- Plak dit in Supabase > SQL Editor > New query > Run.
-- Je kunt dit veilig vaker uitvoeren.
-- Zet de feedback-statussen om naar mappen: nieuw (inbox), doorgezonden, gearchiveerd, weggegooid (prullenbak).
alter table public.feedback drop constraint if exists feedback_status_check;
update public.feedback set status = case status
  when 'in behandeling' then 'doorgezonden'
  when 'klaar' then 'gearchiveerd'
  when 'afgewezen' then 'weggegooid'
  else status end;
alter table public.feedback add constraint feedback_status_check check (status in ('nieuw','doorgezonden','gearchiveerd','weggegooid'));
alter table public.feedback alter column status set default 'nieuw';
alter table public.feedback add column if not exists doorgezonden_op timestamptz;

-- Definitief verwijderen uit de prullenbak (alleen editors)
drop policy if exists "feedback verwijderen" on public.feedback;
create policy "feedback verwijderen" on public.feedback for delete to authenticated using (exists (select 1 from public.editors e where e.user_id = auth.uid()));
grant delete on public.feedback to authenticated;
