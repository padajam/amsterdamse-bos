-- Plak dit hele bestand in Supabase: SQL Editor > New query > Run.

create table if not exists public.editors (
  user_id uuid primary key references auth.users(id) on delete cascade,
  naam text
);

create table if not exists public.feedback (
  id uuid primary key default gen_random_uuid(),
  aangemaakt timestamptz not null default now(),
  naam text not null check (char_length(naam) between 1 and 80),
  titel text not null check (char_length(titel) between 1 and 120),
  context text not null check (char_length(context) between 1 and 4000),
  aangewezen jsonb,
  omgeving jsonb,
  bijlage_pad text,
  doorgezonden_op timestamptz,
  status text not null default 'nieuw' check (status in ('nieuw','doorgezonden','gearchiveerd','weggegooid'))
);

alter table public.editors enable row level security;
alter table public.feedback enable row level security;

-- iedereen mag feedback sturen, alleen editors mogen lezen en bijwerken
create policy "feedback sturen" on public.feedback for insert to anon, authenticated with check (status = 'nieuw');
create policy "feedback lezen" on public.feedback for select to authenticated using (exists (select 1 from public.editors e where e.user_id = auth.uid()));
create policy "feedback bijwerken" on public.feedback for update to authenticated using (exists (select 1 from public.editors e where e.user_id = auth.uid()));
create policy "eigen editorrij lezen" on public.editors for select to authenticated using (user_id = auth.uid());

-- opslag voor bijlagen (privé, max 5 MB, alleen afbeeldingen en pdf)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('feedback-bijlagen', 'feedback-bijlagen', false, 5242880, array['image/png','image/jpeg','image/webp','image/gif','application/pdf'])
on conflict (id) do nothing;
create policy "bijlage uploaden" on storage.objects for insert to anon, authenticated with check (bucket_id = 'feedback-bijlagen');
create policy "bijlage lezen" on storage.objects for select to authenticated using (bucket_id = 'feedback-bijlagen' and exists (select 1 from public.editors e where e.user_id = auth.uid()));

-- Rechten voor de app (nieuwere Supabase-projecten stellen tabellen niet meer automatisch open).
-- De beveiligingsregels hierboven blijven gewoon gelden.
grant usage on schema public to anon, authenticated;
grant select on public.editors to authenticated;
grant insert on public.feedback to anon, authenticated;
grant select, update on public.feedback to authenticated;

-- Nadat je jezelf als gebruiker hebt aangemaakt (Authentication > Users > Add user), maak je jezelf editor:
-- insert into public.editors (user_id, naam) select id, 'Jamie' from auth.users where email = 'JOUW-EMAIL';
