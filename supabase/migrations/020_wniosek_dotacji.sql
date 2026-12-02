-- =====================================================================
-- 020: Wniosek o dofinansowanie w sprawie (CRM → karta sprawy → 📑 Wniosek)
--  1) grant_apps — dane wniosku / oferty jednej sprawy (opis, harmonogram, rezultaty, budżet
--     z przeliczeniem EUR→PLN po kursie NBP, przegląd okiem oceniającego). Odczyt: zespół sprawy
--     z dostępem do czynności; zapis tylko przez grant_app_save (zmiana czynności), z wpisem w historii.
--  2) Proces „Dotacje i granty”: punkty listy kontrolnej zaznaczane automatycznie z wniosku:
--     [kontrola] — kontrola formalna bez błędów, [przeglad] — przegląd okiem oceniającego zakończony.
--     Dotyczy nowych spraw (wzór procesu); w istniejących punkt można dopisać przez ✏️ przy etapie.
-- =====================================================================
create table if not exists public.grant_apps(
  case_id uuid primary key references public.cases(id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);
alter table public.grant_apps enable row level security;
drop policy if exists r on public.grant_apps;
create policy r on public.grant_apps for select to authenticated using (app.can_case(case_id) and app.case_flag(case_id,'actions'));
revoke all on public.grant_apps from anon;
grant select on public.grant_apps to authenticated;

create or replace function public.grant_app_save(p_case uuid, p_data jsonb, p_note text default null) returns timestamptz language plpgsql security definer set search_path='' as $$
declare n public.cases; t timestamptz := now();
begin
  select * into n from public.cases where id=p_case;
  if n.id is null or not app.can_case(p_case) or not (app.is_admin() or app.case_flag(p_case,'actions_change')) then
    raise exception 'Brak uprawnienia do zmiany wniosku w tej sprawie' using errcode='42501'; end if;
  if jsonb_typeof(coalesce(p_data,'null'))<>'object' then raise exception 'Nieprawidłowe dane wniosku'; end if;
  if octet_length(p_data::text) > 400000 then raise exception 'Wniosek jest zbyt duży (limit 400 kB)'; end if;
  insert into public.grant_apps(case_id,data,updated_at,updated_by) values (p_case,p_data,t,auth.uid())
    on conflict (case_id) do update set data=excluded.data, updated_at=t, updated_by=auth.uid();
  perform app.hist(p_case, 'Wniosek o dofinansowanie: '||coalesce(nullif(left(btrim(p_note),200),''),'zapisano zmiany'));
  return t;
end $$;
revoke all on function public.grant_app_save(uuid,jsonb,text) from public, anon;
grant execute on function public.grant_app_save(uuid,jsonb,text) to authenticated;

-- punkty automatyczne w procesie „dot” (etap 7: przygotowanie dokumentacji, etap 8: złożenie wniosku)
update public.process_template_stages
   set checklist = checklist || '[{"t":"Kontrola formalna wniosku bez błędów (karta Wniosek)","auto":"kontrola"}]'::jsonb
 where template='dot' and sort_order=7 and not checklist @> '[{"auto":"kontrola"}]'::jsonb;
update public.process_template_stages
   set checklist = jsonb_build_array(jsonb_build_object('t','Przegląd wniosku okiem oceniającego (karta Wniosek)','auto','przeglad')) || checklist
 where template='dot' and sort_order=8 and not checklist @> '[{"auto":"przeglad"}]'::jsonb;
