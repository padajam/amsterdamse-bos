-- Tweede stap: plak dit in Supabase > SQL Editor > New query > Run (na setup.sql).
-- Bewaart teksten die editors aanpassen. Iedereen mag ze lezen, alleen editors mogen ze wijzigen.
create table if not exists public.teksten (
  sleutel text primary key check (char_length(sleutel) <= 80),
  waarde text not null check (char_length(waarde) <= 2000),
  bijgewerkt timestamptz not null default now(),
  door text
);
alter table public.teksten enable row level security;
create policy "teksten lezen" on public.teksten for select to anon, authenticated using (true);
create policy "teksten toevoegen" on public.teksten for insert to authenticated with check (exists (select 1 from public.editors e where e.user_id = auth.uid()));
create policy "teksten wijzigen" on public.teksten for update to authenticated using (exists (select 1 from public.editors e where e.user_id = auth.uid()));
create policy "teksten verwijderen" on public.teksten for delete to authenticated using (exists (select 1 from public.editors e where e.user_id = auth.uid()));

-- Rechten voor de app
grant select on public.teksten to anon, authenticated;
grant insert, update, delete on public.teksten to authenticated;
