-- =====================================================================
-- 022: poprawki po audycie (AUDYT-BLEDOW.md, 02.12.2026)
--  1) Hasło tymczasowe egzekwowane w bazie: konto z must_change_password nie ma ważnej sesji
--     (app.session_ok) do czasu zmiany hasła; password_changed() czyści flagę tylko wtedy,
--     gdy hasło w Supabase Auth faktycznie różni się od tymczasowego (migawka skrótu przy zakładaniu konta).
--  2) Limity zgłoszeń ze strony bez wyścigu: sprawdzenie i zapis serializowane blokadą transakcyjną.
--  3) Funkcje automatów (pg_cron) w schemacie app niedostępne dla ról klienta.
-- =====================================================================

-- 1) hasło tymczasowe
create table if not exists private.pw_snap(user_id uuid primary key, hash text not null, at timestamptz not null default now());
revoke all on private.pw_snap from public, anon, authenticated;

create or replace function app.pw_hash(uid uuid) returns text language plpgsql stable security definer set search_path='' as $$
declare h text;
begin
  execute 'select encrypted_password::text from auth.users where id=$1' into h using uid;
  return h;
exception when undefined_column or undefined_table then return null;   -- środowisko testowe bez Supabase Auth
end $$;

create or replace function app.session_ok() returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.profiles p where p.id=auth.uid() and p.active and not p.must_change_password
    and (p.role not in ('admin','att','tech') or coalesce(auth.jwt()->>'aal','aal1')='aal2' or not app.mfa_on()))
$$;

create or replace function public.account_created(p_user uuid, p_by uuid, p_name text, p_role text, p_active boolean) returns void language plpgsql security definer set search_path='' as $$
declare h text;
begin
  if p_role not in ('admin','att','app','office','tech') then raise exception 'Nieznana rola'; end if;
  if not exists(select 1 from public.profiles where id=p_by and role='admin' and active) then raise exception 'Tylko Administrator' using errcode='42501'; end if;
  update public.profiles set full_name=coalesce(nullif(p_name,''),full_name), role=p_role, active=p_active, must_change_password=true where id=p_user;
  h := app.pw_hash(p_user);
  if h is not null then insert into private.pw_snap(user_id,hash) values (p_user,h) on conflict (user_id) do update set hash=excluded.hash, at=now(); end if;
  insert into public.audit_log(user_id,action,target,details) values (p_by,'konto.utworzenie',coalesce((select email from public.profiles where id=p_user),''),'rola: '||p_role||case when p_active then ', aktywne' else ', nieaktywne' end);
end $$;
revoke all on function public.account_created(uuid,uuid,text,text,boolean) from public, anon, authenticated;
do $$ begin execute 'grant execute on function public.account_created(uuid,uuid,text,text,boolean) to service_role'; exception when others then null; end $$;

drop function if exists public.password_changed();
create function public.password_changed() returns void language plpgsql security definer set search_path='' as $$
declare s text; h text;
begin
  if auth.uid() is null then raise exception 'Brak sesji' using errcode='42501'; end if;
  select hash into s from private.pw_snap where user_id=auth.uid();
  h := app.pw_hash(auth.uid());
  if s is not null and h is not null and s=h then
    raise exception 'Najpierw ustaw nowe hasło — hasło tymczasowe nie zostało zmienione' using errcode='P0001';
  end if;
  update public.profiles set must_change_password=false where id=auth.uid();
  delete from private.pw_snap where user_id=auth.uid();
end $$;
revoke all on function public.password_changed() from public, anon;
grant execute on function public.password_changed() to authenticated;

-- 2) limity zgłoszeń: jedna blokada transakcyjna na czas sprawdzenia (zgłoszeń jest niewiele — serializacja nie spowalnia)
create or replace function app.lead_rate_limit() returns trigger language plpgsql security definer set search_path='' as $$
declare ph text := right(regexp_replace(coalesce(new.phone,''),'\D','','g'),9);
begin
  perform pg_advisory_xact_lock(hashtext('pik.leads.rate_limit'));
  if new.email is not null and btrim(new.email)<>'' and
     (select count(*) from public.leads where lower(email)=lower(new.email) and created_at>now()-interval '1 hour')>=3 then
    raise exception 'Zbyt wiele zgłoszeń z tego adresu e-mail — spróbuj ponownie za godzinę' using errcode='P0001';
  end if;
  if length(ph)>=7 and
     (select count(*) from public.leads where right(regexp_replace(coalesce(phone,''),'\D','','g'),9)=ph and created_at>now()-interval '1 hour')>=3 then
    raise exception 'Zbyt wiele zgłoszeń z tego numeru telefonu — spróbuj ponownie za godzinę' using errcode='P0001';
  end if;
  if (select count(*) from public.leads where created_at>now()-interval '10 minutes')>=40 then
    raise exception 'Chwilowo zbyt wiele zgłoszeń — spróbuj ponownie za kilka minut' using errcode='P0001';
  end if;
  return new;
end $$;

-- 3) funkcje automatów: tylko właściciel (pg_cron działa jako postgres)
revoke all on function app.calls_notify(jsonb), app.calls_fetch(), app.calls_process(), app.law_fetch(), app.law_process(), app.law_notify(jsonb) from public, anon, authenticated;
revoke all on function app.pw_hash(uuid) from public, anon, authenticated;

select app.audit('system.migracja','022_poprawki_audytu','hasło tymczasowe w bazie, limity zgłoszeń bez wyścigu, funkcje automatów bez dostępu klientów');
