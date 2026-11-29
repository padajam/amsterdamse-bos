-- Plak dit in Supabase > SQL Editor > New query > Run.
-- Anoniem gebruik: geen namen, geen IP-adressen. Elke bezoek krijgt alleen een willekeurig nummer.
create table if not exists public.gebruik (
  id bigint generated always as identity primary key,
  tijd timestamptz not null default now(),
  sessie text not null check (char_length(sessie) <= 40),
  rol text not null default 'gast' check (rol in ('gast','editor')),
  gebeurtenis text not null check (char_length(gebeurtenis) <= 40),
  detail text check (char_length(detail) <= 80),
  apparaat text check (apparaat in ('mobiel','tablet','desktop')),
  donker boolean
);
create index if not exists gebruik_tijd_idx on public.gebruik (tijd);
alter table public.gebruik enable row level security;
create policy "gebruik registreren" on public.gebruik for insert to anon, authenticated with check (true);
grant insert on public.gebruik to anon, authenticated;

-- Rapportage voor editors: telt alles op in de database, zodat het ook bij veel bezoekers snel blijft.
create or replace function public.rapport(dagen int default 7, ook_editors boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r jsonb; van timestamptz := now() - make_interval(days => greatest(1, least(dagen, 365)));
begin
  if not exists (select 1 from public.editors e where e.user_id = auth.uid()) then raise exception 'geen toegang'; end if;
  with d as (select * from public.gebruik g where g.tijd >= van and (ook_editors or g.rol = 'gast')),
  s as (select sessie, min(tijd) as a, max(tijd) as b, bool_or(donker) as donker, max(apparaat) as apparaat, count(*) as acties from d group by sessie)
  select jsonb_build_object(
    'sessies', (select count(*) from s),
    'gem_duur_sec', (select coalesce(round(avg(extract(epoch from b - a))), 0) from s where acties > 1),
    'donker', (select count(*) from s where donker),
    'per_dag', (select coalesce(jsonb_agg(jsonb_build_object('dag', dag, 'n', n) order by dag), '[]'::jsonb) from (select (a at time zone 'Europe/Amsterdam')::date as dag, count(*) as n from s group by 1) x),
    'apparaat', (select coalesce(jsonb_object_agg(coalesce(apparaat, 'onbekend'), n), '{}'::jsonb) from (select apparaat, count(*) as n from s group by 1) x),
    'gebeurtenissen', (select coalesce(jsonb_agg(jsonb_build_object('gebeurtenis', gebeurtenis, 'detail', detail, 'n', n, 'sessies', ss) order by n desc), '[]'::jsonb) from (select gebeurtenis, detail, count(*) as n, count(distinct sessie) as ss from d where gebeurtenis <> 'sessie_start' group by 1, 2 order by n desc limit 300) x)
  ) into r;
  return r;
end $$;
revoke all on function public.rapport(int, boolean) from public, anon;
grant execute on function public.rapport(int, boolean) to authenticated;

-- Optioneel: gegevens ouder dan 12 maanden opruimen (handmatig uitvoeren wanneer je wilt)
-- delete from public.gebruik where tijd < now() - interval '12 months';
