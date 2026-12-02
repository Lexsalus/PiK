-- =====================================================================
-- 021: Nabory i fundatorzy (CRM → 💶 Dotacje → Nabory / Fundatorzy)
--  1) grant_calls — decyzje kancelarii o naborach pobranych automatycznie (prawo/nabory.json:
--     Komisja Europejska — Funding & Tenders, NIW-CRSO): „dodany” do katalogu albo „odrzucony”.
--     Widzą i zmieniają: Administrator i osoby z uprawnieniem „Nowe sprawy” (jak panel Dotacji).
--  2) Powiadomienie pod dzwonkiem o nowych naborach i zmianach terminów — raz dziennie, jedno
--     zbiorcze na osobę (plik prawo/nabory-nowe.json), reguła „grant.calls” w Ustawieniach powiadomień.
-- =====================================================================
create table if not exists public.grant_calls(
  id text primary key check (length(id) between 3 and 200),
  status text not null check (status in ('dodany','odrzucony')),
  note text check (length(note) <= 500),
  title text check (length(title) <= 500),
  by uuid references auth.users(id) on delete set null default auth.uid(),
  at timestamptz not null default now()
);
create or replace function app.grants_access() returns boolean language sql stable security definer set search_path='' as $$
  select app.session_ok() and (app.is_admin() or app.perm('new_cases')>0)
$$;
revoke all on function app.grants_access() from public, anon;
grant execute on function app.grants_access() to authenticated;
alter table public.grant_calls enable row level security;
drop policy if exists r on public.grant_calls;
create policy r on public.grant_calls for select to authenticated using (app.grants_access());
revoke all on public.grant_calls from anon;
grant select on public.grant_calls to authenticated;

create or replace function public.grant_call_set(p_id text, p_status text, p_title text default null, p_note text default null) returns void language plpgsql security definer set search_path='' as $$
begin
  if not app.grants_access() then raise exception 'Brak uprawnienia do naborów' using errcode='42501'; end if;
  if p_status is null then
    delete from public.grant_calls where id=p_id;
    perform app.audit('dotacje.nabor',left(coalesce(p_title,p_id),200),'przywrócono do przeglądu');
    return;
  end if;
  if p_status not in ('dodany','odrzucony') then raise exception 'Nieznany status naboru'; end if;
  insert into public.grant_calls(id,status,title,note,by,at) values (p_id,p_status,left(p_title,500),left(p_note,500),auth.uid(),now())
    on conflict (id) do update set status=excluded.status, title=excluded.title, note=excluded.note, by=excluded.by, at=excluded.at;
  perform app.audit('dotacje.nabor',left(coalesce(p_title,p_id),200),case p_status when 'dodany' then 'dodano do katalogu' else 'odrzucono' end);
end $$;
revoke all on function public.grant_call_set(text,text,text,text) from public, anon;
grant execute on function public.grant_call_set(text,text,text,text) to authenticated;

insert into public.notification_rules(event_type,label,default_recipients,extra_groups,locked,enabled) values
 ('grant.calls','Nowe nabory i zmiany terminów (Dotacje)','Administratorzy i osoby z uprawnieniem „Nowe sprawy”','{}',false,true)
on conflict (event_type) do nothing;

/* p: prawo/nabory-nowe.json ({"data":"RRRR-MM-DD","nowe":[{id,zr,t,termin}],"zmiany":[{id,zr,t,termin,bylo}]}).
   Jedno powiadomienie na osobę i dzień; plik starszy niż 3 dni jest pomijany. */
create or replace function app.calls_notify(p jsonb) returns int language plpgsql security definer set search_path='' as $$
declare u record; n int := 0; nn int; nz int; d date; body text; r public.notification_rules;
begin
  select * into r from public.notification_rules where event_type='grant.calls';
  if r.event_type is not null and not r.enabled and not r.locked then return 0; end if;
  d := coalesce(nullif(p->>'data',''),'1900-01-01')::date;
  if d < current_date-3 then return 0; end if;
  nn := coalesce(jsonb_array_length(p->'nowe'),0); nz := coalesce(jsonb_array_length(p->'zmiany'),0);
  if nn+nz=0 then return 0; end if;
  body := concat_ws(' · ',
    case when nn>0 then nn||' now'||case when nn=1 then 'y nabór' when nn%10 between 2 and 4 and nn%100 not between 12 and 14 then 'e nabory' else 'ych naborów' end end,
    case when nz>0 then nz||' zmian'||case when nz=1 then 'a terminu' when nz%10 between 2 and 4 and nz%100 not between 12 and 14 then 'y terminów' else ' terminów' end end);
  body := body||coalesce(' — np. '||(select string_agg(left(x->>'t',90),'; ') from (select x from jsonb_array_elements(coalesce(p->'nowe','[]'::jsonb)||coalesce(p->'zmiany','[]'::jsonb)) x limit 3) s),'');
  for u in select id from public.profiles where active and (role='admin' or app.user_perm(id,'new_cases')>0) loop
    insert into public.notifications(recipient_id,event_type,title,body,priority,dedupe_key,link)
    values (u.id,'grant.calls','Nabory: '||case when nn>0 then 'nowe ogłoszenia' else 'zmiany terminów' end,left(body,1000),'normalne','calls:'||d||':'||u.id,'#/dotacje/nabory')
    on conflict (dedupe_key) do nothing;
    n := n+1;
  end loop;
  return n;
end $$;
create table if not exists private.calls_fetch(id bigint primary key, at timestamptz not null default now());
create or replace function app.calls_fetch() returns void language plpgsql security definer set search_path='' as $$
declare rid bigint;
begin
  execute $q$select net.http_get('https://lexsalus.github.io/PiK/prawo/nabory-nowe.json?t='||extract(epoch from now())::bigint)$q$ into rid;
  insert into private.calls_fetch(id) values (rid) on conflict do nothing;
end $$;
create or replace function app.calls_process() returns int language plpgsql security definer set search_path='' as $$
declare rid bigint; body text; st int; n int := 0; j jsonb;
begin
  select id into rid from private.calls_fetch order by at desc limit 1;
  if rid is null then return 0; end if;
  execute $q$select status_code, content from net._http_response where id=$1$q$ into st, body using rid;
  if st=200 and body is not null then
    begin j := body::jsonb; exception when others then j := null; perform app.audit('dotacje.blad','nabory-nowe.json','odpowiedź nie jest JSON — pominięto'); end;
    if j is not null then n := app.calls_notify(j); end if;
  elsif st is not null then
    perform app.audit('dotacje.blad','nabory-nowe.json','HTTP '||st||' — pominięto');
  end if;
  delete from private.calls_fetch where at < now()-interval '7 days';
  return n;
end $$;
do $$ begin
  if exists(select 1 from pg_extension where extname='pg_cron') and exists(select 1 from pg_extension where extname='pg_net') then
    execute $q$select cron.schedule('nabory-pobierz','20 6 * * *','select app.calls_fetch()')$q$;
    execute $q$select cron.schedule('nabory-powiadom','30 6 * * *','select app.calls_process()')$q$;
  end if;
exception when others then raise notice 'harmonogram naborów: %', sqlerrm; end $$;
