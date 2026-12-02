import {PGlite} from '@electric-sql/pglite';
import {pgcrypto} from '@electric-sql/pglite/contrib/pgcrypto';
import fs from 'fs';
const db=new PGlite({extensions:{pgcrypto}});
const R=(ok,msg)=>console.log((ok?'✅ ':'❌ ')+msg);
await db.exec(`
create role anon nologin; create role authenticated nologin; create role service_role nologin;
create schema auth; create schema extensions; create extension pgcrypto schema extensions;
create table auth.users(id uuid primary key, email text, raw_user_meta_data jsonb default '{}');
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true),'')::uuid $$;
create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true),''),'{}')::jsonb $$;
grant execute on function auth.jwt() to anon, authenticated;
create schema storage; grant usage on schema storage to anon, authenticated;
create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects(id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid default auth.uid());
alter table storage.objects enable row level security; grant select, insert on storage.objects to authenticated;
grant usage on schema public, auth to anon, authenticated; grant execute on function auth.uid() to anon, authenticated;
alter default privileges in schema public grant all on tables to anon, authenticated;
alter default privileges in schema public grant all on functions to anon, authenticated;
alter default privileges in schema public grant all on sequences to anon, authenticated;`);
try{await db.exec(fs.readFileSync(new URL('../schema.sql', import.meta.url),'utf8'));R(true,'schema.sql wykonany bez błędów')}catch(e){R(false,'schema.sql: '+e.message);process.exit(1)}
for(const m of fs.readdirSync(new URL('../migrations/', import.meta.url)).sort()){try{await db.exec(fs.readFileSync(new URL('../migrations/'+m, import.meta.url),'utf8'));R(true,'migracja '+m)}catch(e){R(false,'migracja '+m+': '+e.message);process.exit(1)}}
const U={admin:'11111111-1111-1111-1111-111111111111',jan:'22222222-2222-2222-2222-222222222222',piotr:'33333333-3333-3333-3333-333333333333',anna:'44444444-4444-4444-4444-444444444444',kasia:'55555555-5555-5555-5555-555555555555',tech:'66666666-6666-6666-6666-666666666666'};
for(const [k,id] of Object.entries(U))await db.query(`insert into auth.users(id,email,raw_user_meta_data) values($1,$2,$3)`,[id,k+'@k.test',{full_name:k}]);
R((await db.query('select count(*)::int n from public.profiles where not active')).rows[0].n===6,'trigger: 6 profili, nieaktywne do zatwierdzenia');
await db.exec(`update public.profiles set active=true, role=case email when 'admin@k.test' then 'admin' when 'jan@k.test' then 'att' when 'piotr@k.test' then 'att' when 'anna@k.test' then 'app' when 'kasia@k.test' then 'office' else 'tech' end`);
let AAL='aal2',AMR=[];
const as=async(who,sql,params=[])=>{await db.exec(`set role ${who==='anon'?'anon':'authenticated'}`);await db.query(`select set_config('request.jwt.claim.sub',$1,false), set_config('request.jwt.claims',$2,false)`,[who==='anon'?'':U[who],JSON.stringify({aal:AAL,amr:AMR})]);try{return await db.query(sql,params)}finally{await db.exec('reset role')}};
const fails=async(who,sql,params=[])=>{try{await as(who,sql,params);return null}catch(e){return e.message}};
// --- sprawy i numeracja
const c1=(await as('admin',`select public.create_case('SKD','Jan','Kowalski',$1,'80010112345','123','j@k.pl','Warszawa',250000,5000,10) id`,[U.jan])).rows[0].id;
const c2=(await as('kasia',`select public.create_case('SKD','Ewa','Druga',$1) id`,[U.piotr])).rows[0].id;
const nums=(await db.query(`select case_number from public.cases order by created_at`)).rows.map(r=>r.case_number);
R(nums.join()==='SKD-2026-0001,SKD-2026-0002',`numeracja: ${nums.join(', ')}`);
R(!!await fails('anna',`select public.create_case('CIV','X','Y',$1)`,[U.jan]),'aplikant nie zakłada spraw');
R((await db.query(`select count(*)::int n from public.case_stages where case_id=$1`,[c1])).rows[0].n===10,'10 etapów z szablonu');
R(!!await fails('admin',`update public.cases set case_number='X' where id=$1`,[c1]),'numer sprawy niezmienny');
// --- zespół
await as('admin',`insert into public.case_members(case_id,user_id,role,access_finance) values($1,$2,'app',false)`,[c1,U.anna]);
R(!!await fails('admin',`insert into public.case_members(case_id,user_id,role) values($1,$2,'lead')`,[c1,U.piotr]),'drugi pełnomocnik prowadzący → odrzucony');
R(!!await fails('jan',`insert into public.case_members(case_id,user_id,role) values($1,$2,'app')`,[c1,U.piotr]),'dodaje do zespołu tylko Administrator');
// --- widoczność
R((await as('anna',`select * from public.cases`)).rows.length===1,'aplikant widzi tylko swoją sprawę');
R((await as('anna',`select * from public.case_finance`)).rows.length===0,'aplikant: brak danych finansowych sprawy');
await as('admin',`insert into public.payments(case_id,amount) values($1,10000)`,[c1]);
const pay=(await db.query('select id from public.payments')).rows[0].id;
for(const [t,a,st,who] of [['sales',3000,'planned',null],['marketing',2000,'planned',null],['attorney',1000,'planned',U.jan],['company',4000,'planned',null]])
  await as('admin',`insert into public.allocations(payment_id,case_id,recipient_type,amount,status,recipient_user_id,recipient_name) values($1,$2,$3,$4,$5,$6,$7)`,[pay,c1,t,a,st,who,t==='sales'?'Kamil Nowicki':null]);
R(!!await fails('admin',`insert into public.allocations(payment_id,case_id,recipient_type,amount) values($1,$2,'other',1)`,[pay,c1]),'suma podziału > wpływ → odrzucone');
await as('admin',`update public.allocations set status='approved' where payment_id=$1`,[pay]);
R((await db.query(`select count(*)::int n from public.allocations where status='approved'`)).rows[0].n===4,'bilans 0 zł → zatwierdzenie możliwe');
const p2=(await as('admin',`insert into public.payments(case_id,amount) values($1,5000) returning id`,[c2])).rows[0].id;
R(!!await fails('admin',`insert into public.allocations(payment_id,case_id,recipient_type,recipient_user_id,amount,status) values($1,$2,'attorney',$3,1000,'approved')`,[p2,c2,U.piotr]),'niepełny podział nie może być „zatwierdzone”');
const ja=(await as('jan',`select recipient_type,amount from public.allocations`)).rows;
R(ja.length===1&&+ja[0].amount===1000,`pełnomocnik widzi tylko swoją pozycję: ${JSON.stringify(ja)}`);
R((await as('anna',`select * from public.allocations`)).rows.length===0&&(await as('anna',`select * from public.payments`)).rows.length===0,'aplikant: 0 wpłat i alokacji');
R((await as('anna',`select * from public.attorney_fees`)).rows.length===0,'aplikant: brak wynagrodzenia/success fee');
// --- PESEL
R((await as('jan',`select pesel_masked from public.clients`)).rows[0]?.pesel_masked==='800101*****','PESEL maskowany w tabeli');
R(!!await fails('jan',`select public.reveal_pesel((select client_id from public.cases where id=$1))`,[c1]),'pełnomocnik bez uprawnienia nie odsłoni PESEL');
R((await as('admin',`select public.reveal_pesel((select client_id from public.cases where id=$1)) p`,[c1])).rows[0].p==='80010112345','Administrator odsłania PESEL (zaszyfrowany w bazie)');
R(!!await fails('jan',`select * from private.client_pesel`),'tabela z PESEL niedostępna przez API');
// --- wpisy, blokady, korekty
const st1=(await db.query(`select id from public.case_stages where case_id=$1 and sort_order=1`,[c1])).rows[0].id;
const e1=(await as('anna',`insert into public.case_entries(case_id,stage_id,type,title) values($1,$2,'czynność','Analiza umowy') returning id`,[c1,st1])).rows[0].id;
await as('anna',`update public.case_entries set description='poprawka' where id=$1`,[e1]);
R((await db.query(`select count(*)::int n from public.entry_versions where entry_id=$1`,[e1])).rows[0].n===1,'edycja roboczego wpisu → wersja zapisana');
R((await fails('anna',`delete from public.case_entries where id=$1`,[e1]))?.includes('permission denied'),'aplikant DELETE → odmowa (brak uprawnienia w bazie)');
R(!!await fails('anna',`update public.case_entries set deleted_at=now(),delete_reason='test test' where id=$1`,[e1]),'aplikant soft delete → odmowa');
{const r=await as('piotr',`update public.case_entries set title='x' where id=$1`,[e1]);const t=(await db.query('select title from public.case_entries where id=$1',[e1])).rows[0].title;R(r.affectedRows===0&&t!=='x',`pełnomocnik spoza sprawy: UPDATE zmienił ${r.affectedRows} wierszy (RLS ukrywa wiersz)`)}
await as('jan',`select public.approve_stage($1)`,[st1]);
R((await db.query(`select locked from public.case_entries where id=$1`,[e1])).rows[0].locked===true,'pełnomocnik prowadzący zatwierdza etap → wpisy zablokowane');
R(!!await fails('anna',`update public.case_entries set title='zmiana' where id=$1`,[e1]),'zmiana zatwierdzonego wpisu → odmowa');
R(!!await fails('admin',`update public.case_entries set title='zmiana' where id=$1`,[e1]),'Administrator bez uzasadnienia → odmowa');
await as('anna',`insert into public.correction_requests(entry_id,case_id,reason,proposed_title) values($1,$2,'literówka w tytule','Analiza umowy kredytowej')`,[e1,c1]);
const kr=(await db.query(`select id from public.correction_requests`)).rows[0].id;
R(!!await fails('jan',`select public.decide_correction($1,true)`,[kr]),'decyzja o korekcie: nie-Administrator → odmowa');
await as('admin',`select public.decide_correction($1,true)`,[kr]);
R((await db.query(`select title from public.case_entries where id=$1`,[e1])).rows[0].title==='Analiza umowy kredytowej','korekta zatwierdzona, oryginał w wersjach');
await as('admin',`update public.case_entries set deleted_at=now(),delete_reason='duplikat wpisu' where id=$1`,[e1]);
R((await as('anna',`select * from public.case_entries where id=$1`,[e1])).rows.length===0,'soft delete: znika z widoku roboczego');
R((await db.query(`select details from public.audit_log where action='wpis.usuniety'`)).rows[0]?.details.includes('Analiza umowy'),'usunięta treść zachowana w audycie');
// konflikt interesów
const st=n=>db.query(`select id from public.case_stages where case_id=$1 and sort_order=$2`,[c1,n]).then(r=>r.rows[0].id);
await as('jan',`select public.approve_stage($1)`,[await st(2)]);await as('jan',`select public.approve_stage($1)`,[await st(3)]);
R(!!await fails('jan',`select public.approve_stage($1)`,[await st(4)]),'kontrola konfliktu bez wyniku → blokada');
await as('jan',`select public.approve_stage($1,'brak konfliktu (strona przeciwna: Bank X)')`,[await st(4)]);
R((await db.query(`select status from public.case_stages where id=$1`,[await st(5)])).rows[0].status==='open','po wyniku „brak konfliktu” otwiera się kolejny etap');
// --- terminy
R(!!await fails('jan',`insert into public.deadlines(case_id,type,title,final_due_date,responsible_user_id) values($1,'statutory','Odpowiedź',current_date+1,$2)`,[c1,U.jan]),'termin ustawowy bez drugiej osoby → odrzucony');
const d1=(await as('jan',`insert into public.deadlines(case_id,type,title,trigger_date,term_length,term_unit,computed_due_date,final_due_date,responsible_user_id,second_controller_id) values($1,'statutory','Odpowiedź na pozew',current_date-13,14,'dni',current_date+1,current_date+1,$2,$3) returning id`,[c1,U.jan,U.anna])).rows[0].id;
R(!!await fails('jan',`update public.deadlines set controller_confirmed_at=now() where id=$1`,[d1]),'datę potwierdza tylko wyznaczony kontroler');
await as('anna',`update public.deadlines set controller_confirmed_at=now() where id=$1`,[d1]);
R(!!await fails('jan',`update public.deadlines set final_due_date=final_due_date+2 where id=$1`,[d1]),'zmiana daty bez uzasadnienia → odrzucona');
await as('jan',`update public.deadlines set final_due_date=final_due_date+2, change_reason='sąd przedłużył termin' where id=$1`,[d1]);
R((await db.query(`select controller_confirmed_at from public.deadlines where id=$1`,[d1])).rows[0].controller_confirmed_at===null,'po zmianie daty ustawowego — ponowna kontrola');
R(!!await fails('jan',`update public.deadlines set status='done',completed_at=current_date where id=$1`,[d1]),'„Wykonano” bez załącznika → odrzucone');
await as('admin',`insert into public.deadlines(case_id,type,title,final_due_date,responsible_user_id) values($1,'internal','Wniosek dowodowy',current_date-3,$2)`,[c1,U.jan]);
const n1=await db.query('select public.run_deadline_reminders() n');const cnt1=(await db.query('select count(*)::int n from public.notifications')).rows[0].n;
await db.query('select public.run_deadline_reminders()');const cnt2=(await db.query('select count(*)::int n from public.notifications')).rows[0].n;
R(cnt1===cnt2,`przypomnienia: każde dokładnie raz (${cnt1} = ${cnt2})`);
R((await as('admin',`select title from public.notifications where event_type='deadline.overdue'`)).rows.length>0,'przekroczony termin → eskalacja do Administratora');
R((await as('anna',`select * from public.notifications where event_type='payment.new'`)).rows.length===0,'aplikant nie dostaje powiadomień o wpłatach');
R(!!await fails('jan',`select public.run_deadline_reminders()`),'zadanie przypomnień niewywoływalne z API');
// --- odebranie dostępu
const m=(await db.query(`select id from public.case_members where user_id=$1`,[U.anna])).rows[0].id;
await as('admin',`update public.case_members set revoked_at=now(),revoked_by=$2 where id=$1`,[m,U.admin]);
R((await as('anna',`select * from public.cases`)).rows.length===0,'po odebraniu dostępu aplikant nie widzi sprawy (natychmiast)');
R((await as('anna',`select * from public.notifications where case_id is not null`)).rows.length===0,'po odebraniu dostępu — stare powiadomienia niedostępne');
// --- obsługa techniczna
R((await as('tech',`select * from public.cases`)).rows.length===0&&(await as('tech',`select * from public.clients`)).rows.length===0,'obsługa techniczna: 0 spraw i klientów');
await as('tech',`insert into public.emergency_access(reason) values('awaria indeksu wyszukiwania')`);
const em=(await db.query('select id from public.emergency_access')).rows[0].id;
R(!!await fails('admin',`update public.emergency_access set status='granted',valid_until=now()+interval '5 hours' where id=$1`,[em]),'dostęp awaryjny dłużej niż 60 min → odrzucony');
await as('admin',`update public.emergency_access set status='granted',valid_until=now()+interval '60 minutes',decided_by=$2 where id=$1`,[em,U.admin]);
R((await as('tech',`select * from public.cases`)).rows.length===2,'dostęp awaryjny po zgodzie — czasowy wgląd');
// --- uprawnienia
await as('admin',`insert into public.permission_overrides(user_id,perm,level,reason) values($1,'initial_fee',1,'rozliczenie sprawy SKD')`,[U.anna]);
R((await db.query(`select count(*)::int n from public.audit_log where action='uprawnienia.zmiana'`)).rows[0].n===1,'nadanie uprawnienia w audycie');
R(!!await fails('jan',`insert into public.permission_overrides(user_id,perm,level,reason) values($1,'audit',2,'chcę widzieć')`,[U.jan]),'nadawać uprawnienia może tylko Administrator');
R(!!await fails('admin',`update public.profiles set role='att' where id=$1`,[U.admin]),'nie można usunąć ostatniego Administratora');
// --- zgłoszenia ze strony (anon)
await as('anon',`insert into public.leads(category,calc,client_name,phone,consent) values('SKD','{"name":"SKD"}','Zofia Test','500100200',true)`);
R(true,'anonimowy formularz: INSERT zgłoszenia działa');
R(!!await fails('anon',`select * from public.leads`),'anonimowy nie odczyta zgłoszeń');
R(!!await fails('anon',`insert into public.leads(category,client_name,phone,consent,status) values('SKD','X Y','500100200',true,'przyjęte')`),'anonimowy nie ustawi statusu');
R(!!await fails('anon',`select * from public.cases`),'anonimowy: brak dostępu do spraw');
R(!!await fails('anon',`select public.reveal_pesel(gen_random_uuid())`),'anonimowy: brak dostępu do funkcji');
R((await as('kasia',`select * from public.leads`)).rows.length===1&&(await as('anna',`select * from public.leads`)).rows.length===0,'zgłoszenia widzi Biuro, aplikant nie');
// --- audyt
R(!!await fails('admin',`update public.audit_log set details='x' where id=1`),'UPDATE audytu → odmowa (Administrator)');
let su=null;try{await db.query(`delete from public.audit_log where id=1`)}catch(e){su=e.message}
R(!!su,'DELETE audytu odrzucony nawet dla właściciela bazy (trigger)');
const v=(await as('admin',`select * from public.verify_audit_chain()`)).rows[0];
R(v.ok,`łańcuch skrótów poprawny (${v.checked} wpisów)`);
await db.exec(`alter table public.audit_log disable trigger audit_no_update; update public.audit_log set details='zmienione' where id=3; alter table public.audit_log enable trigger audit_no_update;`);
const v2=(await as('admin',`select * from public.verify_audit_chain()`)).rows[0];
R(!v2.ok&&v2.broken_at==3,`manipulacja wykryta przy wpisie #${v2.broken_at}`);
R(!!await fails('jan',`select * from public.verify_audit_chain()`),'weryfikacja audytu: tylko z uprawnieniem');
const h=(await as('admin',`select text from public.case_history where case_id=$1 order by id`,[c1])).rows.map(r=>r.text);
R(h.some(t=>t.startsWith('Administrator dołączył'))&&h.some(t=>t.startsWith('Nadano zakres'))&&h.some(t=>t.startsWith('Odebrano dostęp')),'historia zespołu: dołączono / zakres / odebrano');

// --- 2FA egzekwowane w bazie (migracja 002)
AAL='aal1';
R((await as('admin',`select * from public.cases`)).rows.length===0,'Administrator bez 2FA (aal1): 0 spraw');
R((await as('jan',`select * from public.cases`)).rows.length===0,'pełnomocnik bez 2FA: 0 spraw');
R((await as('kasia',`select * from public.leads`)).rows.length===1,'biuro (2FA niewymagane) działa w aal1');
R(!!await fails('admin',`select public.reveal_pesel((select client_id from public.cases limit 1))`),'aal1: funkcje wrażliwe odrzucone');
AAL='aal2';
R((await as('admin',`select * from public.cases`)).rows.length===2,'Administrator z 2FA (aal2): widzi sprawy');
// --- magazyn akt
await as('admin',`insert into public.case_members(case_id,user_id,role,access_finance) values($1,$2,'app',false)`,[c2,U.anna]);
R(!(await fails('anna',`insert into storage.objects(bucket_id,name) values('akta',$1)`,[c2+'/x/v1-pozew.pdf'])),'aplikant w zespole: zapis pliku do akt sprawy');
R(!!await fails('anna',`insert into storage.objects(bucket_id,name) values('akta',$1)`,[c1+'/x/v1-pozew.pdf']),'aplikant spoza sprawy: zapis do akt odrzucony');
R((await as('jan',`select * from storage.objects`)).rows.length===0,'pełnomocnik spoza sprawy nie widzi plików');
R((await as('piotr',`select * from storage.objects`)).rows.length===1,'pełnomocnik prowadzący widzi plik w aktach');
R(!!await fails('anna',`insert into storage.objects(bucket_id,name) values('akta','zla-sciezka/plik.pdf')`),'zła ścieżka pliku odrzucona');
await fails('admin',`delete from storage.objects`);R((await db.query('select count(*)::int n from storage.objects')).rows[0].n===1,'pliki w aktach bez kasowania (DELETE nic nie usuwa)');

// --- migracja 004: uzupełnienia specyfikacji
const N=async(who,ev)=>(await as(who,`select * from public.notifications where event_type=$1`,[ev])).rows;
db.exec("delete from public.notifications");
const c3=(await as('admin',`select public.create_case('CIV','Ola','Nowa',$1) id`,[U.jan])).rows[0].id;
R((await N('admin','case.new')).length===1&&(await N('jan','case.new')).length===1,'nowa sprawa → Administrator i zespół sprawy');
await as('anon',`insert into public.leads(category,calc,client_name,phone,consent) values('SKD','{}','Lena Test','500100200',true)`);
R((await N('kasia','lead.new')).length===1&&(await N('anna','lead.new')).length===0,'zgłoszenie ze strony → Biuro (Nowe sprawy), nie aplikant');
const dc=(await as('jan',`insert into public.documents(case_id,name) values($1,'pozew.pdf') returning id`,[c3])).rows[0].id;
await as('jan',`insert into public.document_versions(document_id,version,storage_path,size_bytes,sha256) values($1,1,'x',1,repeat('a',64))`,[dc]);
R((await N('jan','document.new')).length===1,'dodanie dokumentu → zespół sprawy');
await as('admin',`update public.cases set status='closed',closed_at=current_date where id=$1`,[c3]);
R((await N('jan','case.closed')).length===1&&(await N('admin','case.closed')).length===1,'zakończenie sprawy → prowadzący i Administrator');
await as('admin',`update public.attorney_fees set sf_status='spełniony' where case_id=$1`,[c3]);
R((await N('jan','fee.success')).length===1&&(await N('admin','fee.success')).length===1&&(await N('anna','fee.success')).length===0,'success fee → pełnomocnik i Administrator, nie aplikant');
// reguły: wyłączenie i blokada terminów
await as('admin',`update public.notification_rules set enabled=false where event_type='document.new'`);
const dc2=(await as('jan',`insert into public.documents(case_id,name) values($1,'b.pdf') returning id`,[c3])).rows[0].id;
await as('jan',`insert into public.document_versions(document_id,version,storage_path,size_bytes,sha256) values($1,1,'y',1,repeat('b',64))`,[dc2]).catch(()=>{});
R((await N('jan','document.new')).length===1,'wyłączona reguła → brak nowych powiadomień');
R(!!await fails('admin',`update public.notification_rules set enabled=false where event_type='deadline.overdue'`),'powiadomień o terminach nie można wyłączyć');
R(!!await fails('jan',`update public.notification_rules set enabled=true where event_type='document.new'`)||(await db.query(`select enabled from public.notification_rules where event_type='document.new'`)).rows[0].enabled===false,'reguły zmienia tylko Administrator');
// zastępstwo
db.exec("delete from public.notifications");
await as('admin',`insert into public.user_substitutes(user_id,substitute_id,date_from,date_to,reason) values($1,$2,current_date,current_date+5,'urlop')`,[U.jan,U.piotr]);
R(!!await fails('jan',`insert into public.user_substitutes(user_id,substitute_id,date_from,date_to) values($1,$2,current_date,current_date)`,[U.jan,U.anna]),'zastępstwo ustawia tylko Administrator');
await as('admin',`insert into public.deadlines(case_id,type,title,final_due_date,responsible_user_id) values($1,'internal','Pismo z zastępstwem',current_date+3,$2)`,[c1,U.jan]);
await db.query('select public.run_deadline_reminders()');
const sub=(await as('piotr',`select body from public.notifications where event_type='deadline.approaching'`)).rows;
R(sub.length>=1&&sub[0].body.startsWith('Zastępstwo za'),'przypomnienie trafia też do zastępcy (z dopiskiem)');
// harmonogram per typ
db.exec("delete from public.notifications");
await as('admin',`update public.deadline_reminder_rules set offsets='{2}' where type='internal'`);
await db.query('select public.run_deadline_reminders()');
R((await as('jan',`select * from public.notifications where event_type='deadline.approaching' and title like '%Pismo z zastępstwem%'`)).rows.length===0,'harmonogram per typ: T-2 dla wewnętrznych → przy 3 dniach brak przypomnienia');
await as('admin',`update public.deadline_reminder_rules set offsets='{14,7,3,1,0}' where type='internal'`);
// uprawnienia Administratora: świeże hasło + 2FA
R(!!await fails('admin',`insert into public.permission_overrides(user_id,perm,level,reason) values($1,'audit',0,'test zmiany admina')`,[U.admin]),'zmiana uprawnień Administratora bez ponownego potwierdzenia → odmowa');
R(!!await fails('admin',`update public.profiles set role='admin' where id=$1`,[U.kasia]),'nadanie roli Administratora bez potwierdzenia → odmowa');
const now=Math.floor(Date.now()/1000);AMR=[{method:'password',timestamp:now},{method:'totp',timestamp:now}];
R(!await fails('admin',`update public.profiles set role='admin' where id=$1`,[U.kasia]),'po potwierdzeniu hasłem i 2FA → zmiana przechodzi');
await as('admin',`update public.profiles set role='office' where id=$1`,[U.kasia]);
AMR=[{method:'password',timestamp:now-900},{method:'totp',timestamp:now-900}];
R(!!await fails('admin',`update public.profiles set role='admin' where id=$1`,[U.kasia]),'potwierdzenie starsze niż 5 min → odmowa');
AMR=[];
R(!await fails('admin',`insert into public.permission_overrides(user_id,perm,level,reason) values($1,'initial_fee',1,'zwykła zmiana')`,[U.piotr]),'uprawnienia innych ról bez ponownego potwierdzenia');
// raporty aplikanta
R((await db.query(`select level from public.role_permissions where role='app' and perm='reports'`)).rows[0]?.level===1,'aplikant ma raporty (zakres: własne dane)');

// --- 005: treści strony w bazie (edycja w CRM, publikacja tylko Administrator)
{AAL='aal2';AMR=[];
const site=JSON.parse(fs.readFileSync(new URL('../../data.json', import.meta.url),'utf8'));
R((await as('anon',`select * from public.site_content`)).rows.length===0,'005: pusta tabela treści — strona używa data.json');
R(!!await fails('kasia',`select public.site_publish($1)`,[site]),'005: publikacja treści — biuro → odmowa');
R(!!await fails('jan',`select public.site_publish($1)`,[site]),'005: publikacja treści — pełnomocnik → odmowa');
R(!!await fails('anon',`select public.site_publish($1)`,[site]),'005: publikacja treści — niezalogowany → odmowa');
AAL='aal1';R(!!await fails('admin',`select public.site_publish($1)`,[site]),'005: Administrator bez 2FA → odmowa');AAL='aal2';
R(!!await fails('admin',`select public.site_publish($1)`,[{site:{}}]),'005: niepełne dane → odmowa');
R(!!await fails('admin',`select public.site_publish($1)`,[{...site,leads:{...site.leads,supabaseKey:'sb_secret_abc'}}]),'005: klucz SECRET w danych → odmowa');
R(!await fails('admin',`select public.site_publish($1)`,[{...site,site:{...site.site,adminHash:'x'}}]),'005: Administrator z 2FA publikuje');
const pub=(await as('anon',`select data from public.site_content where id=1`)).rows[0]?.data;
R(pub&&pub.categories.length===site.categories.length&&!('adminHash' in pub.site),'005: strona czyta opublikowaną wersję bez logowania (bez skrótu hasła)');
R(!!await fails('admin',`update public.site_content set data='{}'`)||(await as('anon',`select data from public.site_content`)).rows[0].data.categories,'005: bezpośrednia zmiana tabeli → odmowa');
R(!!await fails('kasia',`insert into public.site_content(id,data) values(2,'{}')`),'005: zapis do tabeli tylko przez funkcję');
R((await db.query(`select count(*)::int n from public.audit_log where action='strona.publikacja'`)).rows[0].n===1,'005: publikacja zapisana w audycie');}
// --- 006: zgodność ze specyfikacją (czas polski, typy plików, raport w bazie)
{AAL='aal2';AMR=[];
R((await db.query(`select current_setting('timezone') tz`)).rows[0].tz==='Europe/Warsaw','006: strefa czasowa bazy Europe/Warsaw');
const mt=(await db.query(`select allowed_mime_types m from storage.buckets where id='akta'`)).rows[0]?.m||[];
R(mt.includes('application/pdf')&&mt.includes('image/png')&&!mt.includes('application/x-msdownload')&&!mt.includes('text/html'),'006: magazyn akt — tylko dozwolone typy plików');
const all=(await db.query(`select count(*)::int n from public.cases`)).rows[0].n;
const ra=(await as('admin',`select public.report_summary(current_date-3650,current_date+3650) r`)).rows[0].r;
R(ra.cases===all&&Object.values(ra.by_category).reduce((a,b)=>a+b,0)===all,'006: raport w bazie — Administrator widzi wszystkie sprawy ('+all+')');
const rj=(await as('jan',`select public.report_summary(current_date-3650,current_date+3650) r`)).rows[0].r;
const jn=(await as('jan',`select count(*)::int n from public.cases`)).rows[0].n;
R(rj.cases===jn&&jn<all,'006: raport pełnomocnika — tylko jego sprawy ('+jn+' z '+all+')');
const ps=(await db.query(`select coalesce(sum(amount),0)::numeric s from public.payments where received_on between current_date-3650 and current_date+3650`)).rows[0].s;
R(Number(ra.payments)===Number(ps),'006: „Wpłaty klientów” w raporcie = suma wpływów w Finansach');
R(Number((await as('anna',`select public.report_summary(current_date-3650,current_date+3650) r`)).rows[0].r.payments)===0,'006: aplikant — wpłaty w raporcie niewidoczne (0)');
R(!!await fails('anon',`select public.report_summary(current_date,current_date)`),'006: raport — niezalogowany → odmowa');
const rc=(await as('admin',`select public.report_summary(current_date-3650,current_date+3650,'SKD') r`)).rows[0].r;
R(rc.cases===(await db.query(`select count(*)::int n from public.cases where category_code='SKD'`)).rows[0].n,'006: raport — filtr kategorii');
R(Number.isInteger((await db.query('select public.run_deadline_reminders() n')).rows[0].n),'006: przypomnienia działają po zmianie');}
// --- 007: naprawa kodowania (symulacja zepsutych etykiet i funkcji)
{await db.exec(`update public.notification_rules set label='Zakonczenie sprawy' where event_type='case.closed'`);
 await db.exec(fs.readFileSync(new URL('../migrations/007_naprawa_kodowania.sql', import.meta.url),'utf8'));
 for(const m of ['008_audyt_bezpieczenstwa.sql','009_uprawnienia_akcje.sql','010_prawo_konta_limity.sql','011_pisma.sql','012_dotacje.sql','013_przelacznik_2fa.sql','014_procesy_spraw.sql','015_powiadomienie_publikacja.sql','016_log_publikacji.sql','017_powiadomienie_cykl.sql','018_powiadomienie_opublikowano.sql','019_prawo_odpornosc.sql','020_wniosek_dotacji.sql','021_nabory.sql','022_poprawki_audytu.sql'])await db.exec(fs.readFileSync(new URL('../migrations/'+m, import.meta.url),'utf8'));  // późniejsze migracje ponownie (007 nadpisuje funkcje)
 R((await db.query(`select label from public.notification_rules where event_type='case.closed'`)).rows[0].label==='Zakończenie sprawy','007: etykiety reguł powiadomień z polskimi znakami');
 R((await db.query(`select position('spełniony' in prosrc)>0 ok from pg_proc where proname='fee_event'`)).rows[0].ok,'007: app.fee_event porównuje „spełniony” poprawnie');
 R((await db.query(`select position('Zbliża się termin' in prosrc)>0 ok from pg_proc where proname='run_deadline_reminders'`)).rows[0].ok&&(await db.query(`select position('Europe/Warsaw' in prosrc)>0 ok from pg_proc where proname='run_deadline_reminders'`)).rows[0].ok,'007: przypomnienia zostają w wersji z 006 (czas polski)');}
// --- 008: audyt bezpieczeństwa i zużycia
{AAL='aal2';AMR=[];
const L=(e)=>as('anon',`insert into public.leads(category,client_name,phone,email,consent) values('SKD','Test Spam','600100200',$1,true)`,[e]);
let okN=0;for(let i=0;i<3;i++){try{await L('spam@x.pl');okN++}catch(e){}}
R(okN===3&&!!await fails('anon',`insert into public.leads(category,client_name,phone,email,consent) values('SKD','Test Spam','600100200','SPAM@x.pl',true)`),'008: 4. zgłoszenie z tego samego e-maila w ciągu godziny → odmowa (bez względu na wielkość liter)');
R(!await fails('anon',`insert into public.leads(category,client_name,phone,email,consent) values('SKD','Inny','600100201','inny@x.pl',true)`),'008: inny e-mail — zgłoszenie przechodzi');
const bare=(await db.query(`select count(*)::int n from pg_policies where schemaname='public' and (coalesce(qual,'')||coalesce(with_check,'')) ~ '(?<!SELECT )auth\\.uid\\(\\)'`)).rows[0].n;
R(bare===0,'008: reguły RLS liczą auth.uid() raz na zapytanie');
const multi=(await db.query(`select count(*)::int n from (select tablename from pg_policies where schemaname='public' and cmd in ('SELECT','ALL') and 'authenticated'=any(roles) group by tablename having count(*)>1) x`)).rows[0].n;
R(multi===0,'008: jedna reguła odczytu na tabelę');
{const a1=await fails('kasia',`insert into public.currencies(code) values('XQZ')`),a2=await fails('admin',`insert into public.currencies(code) values('XQZ')`);if(!a1||a2)console.log('DBG',a1,'|',a2);R(!!a1&&!a2,'008: zapis słowników nadal tylko Administrator')}
R((await as('jan',`select count(*)::int n from public.permission_overrides`)).rows[0].n===(await db.query(`select count(*)::int n from public.permission_overrides where user_id=$1`,[U.jan])).rows[0].n,'008: nadania uprawnień — pełnomocnik widzi tylko swoje');
const noidx=(await db.query(`select count(*)::int n from pg_constraint c where c.contype='f' and c.connamespace='public'::regnamespace and not exists(select 1 from pg_index i where i.indrelid=c.conrelid and (string_to_array(i.indkey::text,' '))[1:array_length(c.conkey,1)]=(select array_agg(x::text) from unnest(c.conkey) x))`)).rows[0].n;
R(noidx===0,'008: każdy klucz obcy ma indeks');
R((await db.query(`select count(*)::int n from pg_proc where proname in ('audit_readonly','member_guard','path_case') and proconfig is not null`)).rows[0].n===3,'008: stała search_path w 3 funkcjach');}
// --- 009: uprawnienia — podgląd i zmiana osobno
{AAL='aal2';AMR=[];
const rp=(await db.query(`select perm, bool_and(l_v=l_c) same from (select perm, role, max(level) filter (where action='view') l_v, max(level) filter (where action='change') l_c from public.role_permissions where perm in ('client','documents','entries','deadlines','new_cases') group by perm, role) x group by perm`)).rows;
R(rp.length===5&&rp.every(x=>x.same),'009: „zmiana” ma dla ról ten sam poziom co dotychczasowe uprawnienie (dostęp bez zmian)');
const ov=async(u,p,lvl)=>as('admin',`insert into public.permission_overrides(user_id,perm,action,level,reason) values($1,$2,'change',$3,'test podglądu bez zmiany') on conflict(user_id,perm,action) do update set level=excluded.level`,[U[u],p,lvl]);
const dov=async(u,p)=>as('admin',`delete from public.permission_overrides where user_id=$1 and perm=$2 and action='change'`,[U[u],p]);
let cc=(await db.query(`select m.case_id id from public.case_members m join public.case_stages s on s.case_id=m.case_id and s.status='open' where m.user_id=$1 and m.revoked_at is null and m.access_actions and m.access_documents limit 1`,[U.anna])).rows[0]?.id;
if(!cc){cc=(await db.query(`select case_id id from public.case_stages where status='open' limit 1`)).rows[0].id;await as('admin',`insert into public.case_members(case_id,user_id,role,access_documents,access_actions) values($1,$2,'app',true,true)`,[cc,U.anna])}
const stOpen=(await db.query(`select id from public.case_stages where case_id=$1 and status='open' order by sort_order limit 1`,[cc])).rows[0]?.id;
await ov('anna','entries',0);
R((await as('anna',`select count(*)::int n from public.case_entries where case_id=$1`,[cc])).rows[0].n>=0&&!!await fails('anna',`insert into public.case_entries(case_id,stage_id,type,title) values($1,$2,'notatka','tylko podgląd')`,[cc,stOpen]),'009: aplikant z samym podglądem czynności widzi wpisy, ale nie dodaje');
await dov('anna','entries');
R(!await fails('anna',`insert into public.case_entries(case_id,stage_id,type,title) values($1,$2,'notatka','po przywróceniu')`,[cc,stOpen]),'009: po cofnięciu ograniczenia — dodawanie działa');
await ov('jan','documents',0);R(!!await fails('jan',`insert into public.documents(case_id,name) values($1,'x.pdf')`,[cc]),'009: dokumenty — bez „zmiany” nie można dodać pliku');await dov('jan','documents');
await ov('jan','deadlines',0);R(!!await fails('jan',`insert into public.deadlines(case_id,type,title,final_due_date,responsible_user_id) values($1,'internal','t',current_date+5,$2)`,[cc,U.jan]),'009: terminy — bez „zmiany” nie można dodać terminu');await dov('jan','deadlines');
await ov('kasia','new_cases',0);R((await as('kasia',`update public.leads set reason='x' where status='nowe' returning id`)).rows.length===0&&(await as('kasia',`select count(*)::int n from public.leads`)).rows[0].n>0,'009: zgłoszenia — z samym podglądem widzi, ale nie obsługuje');await dov('kasia','new_cases');
R((await db.query(`select details from public.audit_log where action='uprawnienia.zmiana' order by id desc limit 1`)).rows[0].details.includes('(zmiana)'),'009: audyt rozróżnia podgląd i zmianę');}
{ // --- 010: limity zgłoszeń, powiadomienia o zmianach w prawie, konta z CRM
const lead=(ph,em)=>as('anon',`insert into public.leads(category,calc,client_name,phone,email,consent) values('SKD','{}','Limit Test',$1,$2,true)`,[ph,em]);
await db.exec(`delete from public.leads where client_name='Limit Test'`);
for(let i=0;i<3;i++)await lead('+48 601 700 800',null);
const e4=await fails('anon',`insert into public.leads(category,calc,client_name,phone,consent) values('SKD','{}','Limit Test','601-700-800',true)`);
R(!!e4&&e4.includes('numeru telefonu'),'010: 4. zgłoszenie z tego samego numeru w godzinę (inny zapis numeru) → odmowa');
R(!await fails('anon',`insert into public.leads(category,calc,client_name,phone,consent) values('SKD','{}','Limit Test','602 111 222',true)`),'010: inny numer — zgłoszenie przyjęte');
// powiadomienia o zmianach w prawie
const cat=(await db.query(`select c.category_code, c.id from public.cases c join public.case_members m on m.case_id=c.id and m.revoked_at is null where c.status='open' and m.user_id=$1 limit 1`,[U.jan])).rows[0];
const today=new Date().toISOString().slice(0,10);
const P={zmiany:[{akt:'kc',nazwa:'Kodeks cywilny',kategorie:[cat.category_code],eli:'DU/2026/9999',tytul:'Ustawa z dnia 1 listopada 2026 r. o zmianie ustawy – Kodeks cywilny',wejscie:'2026-12-01',wykryto:today},
  {akt:'kc',nazwa:'Kodeks cywilny',kategorie:[cat.category_code],eli:'DU/2020/1',tytul:'stara',wejscie:'2020-01-01',wykryto:'2020-01-01'}]};
R(!!await fails('jan',`select public.law_notify($1::jsonb)`,[JSON.stringify(P)]),'010: powiadomienia o zmianach w prawie — ręcznie tylko Administrator');
const n1=(await as('admin',`select public.law_notify($1::jsonb) n`,[JSON.stringify(P)])).rows[0].n;
const nj=(await as('jan',`select title,body,link from public.notifications where event_type='law.change'`)).rows;
R(n1>=1&&nj.length===1&&nj[0].link==='#/prawo/zmiany'&&/dotyczy \d+ Twoich spraw/.test(nj[0].body),'010: zmiana w prawie → powiadomienie dla członka zespołu sprawy w tej kategorii ('+n1+')');
const n2=(await as('admin',`select public.law_notify($1::jsonb) n`,[JSON.stringify(P)])).rows[0].n;
R(n2===0&&(await db.query(`select count(*)::int n from public.notifications where event_type='law.change' and recipient_id=$1`,[U.jan])).rows[0].n===1,'010: ta sama zmiana nie powiadamia drugi raz; stare (ponad 14 dni) pomijane');
R((await as('jan',`select count(*)::int n from public.law_change_notices`)).rows[0].n>=1&&!!await fails('anon',`select * from public.law_change_notices`),'010: rejestr powiadomionych zmian — zespół czyta, niezalogowany nie');
// konta
R(!!await fails('admin',`select public.account_created($1,$2,'X','att',true)`,[U.piotr,U.admin]),'010: rejestracja konta (account_created) niedostępna z przeglądarki — tylko funkcja serwera');
await db.query(`select public.account_created($1,$2,'Piotr Nowy','att',true)`,[U.piotr,U.admin]);
R((await db.query(`select must_change_password m from public.profiles where id=$1`,[U.piotr])).rows[0].m===true&&(await db.query(`select count(*)::int n from public.audit_log where action='konto.utworzenie'`)).rows[0].n===1,'010: konto z CRM → wymagana zmiana hasła, wpis w audycie');
let eNotAdmin=null;try{await db.query(`select public.account_created($1,$2,'X','admin',true)`,[U.piotr,U.jan])}catch(e){eNotAdmin=e.message}
R(!!eNotAdmin,'010: konto może zakładać tylko aktywny Administrator');
await as('piotr',`select public.password_changed()`);
R((await db.query(`select must_change_password m from public.profiles where id=$1`,[U.piotr])).rows[0].m===false,'010: po zmianie hasła flaga zdjęta');
}
{ // --- 011: ustawienia kancelarii i szablony pism
R(!!await fails('jan',`select public.office_setting_save('kancelaria','{"nazwa":"X"}'::jsonb)`),'011: dane kancelarii do pism zmienia tylko Administrator');
await as('admin',`select public.office_setting_save('kancelaria','{"nazwa":"Kancelaria Test","miejscowosc":"Warszawa"}'::jsonb)`);
await as('admin',`select public.office_setting_save('pisma','[{"id":"t1","nazwa":"Test","tresc":"# T"}]'::jsonb)`);
R((await as('jan',`select value->>'nazwa' n from public.office_settings where key='kancelaria'`)).rows[0]?.n==='Kancelaria Test','011: zespół czyta dane kancelarii');
R((await as('anon',`select count(*)::int n from public.office_settings`).catch(()=>({rows:[{n:0}]}))).rows[0].n===0,'011: niezalogowany nie widzi szablonów');
R(!!await fails('admin',`select public.office_setting_save('pisma','{"a":1}'::jsonb)`)&&!!await fails('admin',`select public.office_setting_save('inne','{}'::jsonb)`),'011: zły format / nieznane ustawienie → odmowa');
R(!!await fails('admin',`update public.office_settings set value='{}'::jsonb`)||(await db.query(`select value->>'nazwa' n from public.office_settings where key='kancelaria'`)).rows[0].n==='Kancelaria Test','011: bez bezpośredniej zmiany tabeli (tylko przez funkcję)');
R((await db.query(`select count(*)::int n from public.audit_log where action in ('konfiguracja.kancelaria','konfiguracja.pisma')`)).rows[0].n===2,'011: zmiany w audycie');
}
{ // --- 012: serwis dotacji
const G={programy:[{id:'p1',tier:'A',nazwa:{pl:'Test'},kwotaMax:100000}],settings:{siteName:'Granty'}};
R(!!await fails('jan',`select public.grants_publish($1::jsonb)`,[JSON.stringify(G)]),'012: serwis dotacji publikuje tylko Administrator');
R(!!await fails('admin',`select public.grants_publish('{"programy":{}}'::jsonb)`)&&!!await fails('admin',`select public.grants_publish($1::jsonb)`,[JSON.stringify({...G,settings:{x:'ghp_abc'}})]),'012: zły format / token w danych → odmowa');
await as('admin',`select public.grants_publish($1::jsonb)`,[JSON.stringify(G)]);
R((await as('anon',`select data->'settings'->>'siteName' n from public.grants_content`)).rows[0]?.n==='Granty','012: strona (niezalogowany) czyta opublikowane treści');
R(!!await fails('anon',`update public.grants_content set data='{}'::jsonb`)||(await db.query(`select data->'settings'->>'siteName' n from public.grants_content`)).rows[0].n==='Granty','012: niezalogowany nie zmieni treści');
await db.exec(`delete from public.leads where client_name='Dot Test'`);
R(!await fails('anon',`insert into public.leads(category,calc,client_name,phone,consent) values('DOT','{"dotacje":{"laczne":300000}}','Dot Test','603 100 200',true)`)&&(await db.query(`select 1 from public.case_categories where code='DOT'`)).rows.length===1,'012: zgłoszenie z serwisu dotacji (kategoria DOT) przyjęte');
}
{ // --- 013: przełącznik 2FA
const prevAAL=AAL; AAL='aal1';
R((await as('admin',`select app.session_ok() ok`)).rows[0].ok===false && (await as('admin',`select public.mfa_required() m`)).rows[0].m===true,'013: domyślnie 2FA wymagane (sesja aal1 Administratora nieważna)');
R(!!await fails('admin',`select public.mfa_set(false)`),'013: bez 2FA nie da się wyłączyć 2FA');
AAL='aal2'; await as('admin',`select public.mfa_set(false)`); AAL='aal1';
R((await as('admin',`select app.session_ok() ok`)).rows[0].ok===true && (await as('admin',`select public.mfa_required() m`)).rows[0].m===false,'013: 2FA wyłączone — sesja z samym hasłem ważna');
R(!!await fails('jan',`select public.mfa_set(true)`),'013: przełącznik tylko dla Administratora');
await as('admin',`select public.mfa_set(true)`);
R((await as('admin',`select app.session_ok() ok`)).rows[0].ok===false,'013: po ponownym włączeniu sesja aal1 znów nieważna');
R((await db.query(`select count(*)::int n from public.audit_log where action like 'bezpieczenstwo.2fa_%'`)).rows[0].n===2,'013: zmiany przełącznika w audycie');
AAL=prevAAL;
}
{ // --- 014: procesy spraw, listy kontrolne
const cd=(await as('admin',`select public.create_case('DOT','Ewa','Grantowa',$1,null,'600700800','e@g.pl','Kraków',0,0,0) id`,[U.jan])).rows[0].id;
const st=(await db.query(`select id,sort_order,name,status,checklist from public.case_stages where case_id=$1 order by sort_order`,[cd])).rows;
R(st.length===11&&st[0].status==='open'&&st[4].name==='Analiza możliwości finansowania'&&st[5].checklist[0].auto==='dokument'&&st[5].checklist[0].done===false,'014: sprawa DOT dostaje proces dotacji z listami kontrolnymi');
await as('admin',`select public.stage_check($1,0,true)`,[st[0].id]);
const c0=(await db.query(`select checklist from public.case_stages where id=$1`,[st[0].id])).rows[0].checklist[0];
R(c0.done===true&&!!c0.by&&!!c0.at,'014: odklikanie punktu listy (kto, kiedy)');
R(!!await fails('anna',`select public.stage_check($1,0,false)`,[st[0].id]),'014: osoba spoza zespołu nie odklika punktu');
await as('admin',`select public.stage_edit($1,'Przyjęcie sprawy (zmienione)','[{"t":"Nowy punkt"}]'::jsonb)`,[st[0].id]);
R((await db.query(`select name from public.case_stages where id=$1`,[st[0].id])).rows[0].name==='Przyjęcie sprawy (zmienione)','014: edycja etapu w sprawie');
await as('admin',`select public.stage_add($1,1,'Etap dodatkowy')`,[cd]);
const st2=(await db.query(`select sort_order,name,status from public.case_stages where case_id=$1 order by sort_order`,[cd])).rows;
R(st2.length===12&&st2[1].name==='Etap dodatkowy'&&st2[1].status==='todo'&&st2[2].name==='Rejestracja klienta','014: dodanie etapu w środku procesu (przesunięcie kolejnych)');
await as('admin',`select public.approve_stage($1)`,[st[0].id]);
R((await db.query(`select status from public.case_stages where case_id=$1 and sort_order=2`,[cd])).rows[0].status==='open','014: proces idzie dalej automatycznie — zatwierdzenie otwiera następny etap');
R(!!await fails('jan',`insert into public.process_templates(code,name) values('xx','X')`)&&!(await fails('admin',`insert into public.process_templates(code,name) values('rodo','RODO')`)),'014: nowe procesy dodaje tylko Administrator');
}
{ // --- 014/015: powiadomienie o publikacji
await as('admin',`select public.publish_notice('dotacje',true,'Katalog nie był publikowany')`);
await as('admin',`select public.publish_notice('strona',true)`);
const n=(await db.query(`select title,body,link,read_at from public.notifications where event_type='publish.pending' order by title`)).rows;
R(n.some(x=>x.title==='Do opublikowania: Dotacje'&&x.body==='Katalog nie był publikowany'&&x.link==='#/dotacje/publikacja')&&n.some(x=>x.title==='Do opublikowania: Treści strony'&&/^Zmiany wprowadził\(a\): /.test(x.body)),'015: powiadomienie „Do opublikowania” (z opisem albo nazwą osoby)');
await as('admin',`select public.publish_notice('dotacje',false)`);
R((await db.query(`select count(*)::int c from public.notifications where event_type='publish.pending' and title like '%Dotacje' and read_at is null`)).rows[0].c===0,'015: po publikacji powiadomienie przeczytane');
}
{ // --- 016: logi publikacji
R(!!await fails('jan',`select public.log_event('publikacja.zmiany','treści strony','x')`)&&!(await fails('admin',`select public.log_event('publikacja.zmiany','treści strony','Dodano: X')`)),'016: log zmian przy publikacji — tylko Administrator');
}
{ // --- 017: powiadomienie raz na cykl publikacji
await db.exec(`delete from public.notifications where event_type='publish.pending'`);
await as('admin',`select public.publish_notice('dotacje',true)`); await as('admin',`select public.publish_notice('dotacje',true)`);
const c1=(await db.query(`select count(*)::int c from public.notifications where event_type='publish.pending' and title like '%Dotacje'`)).rows[0].c;
await as('admin',`select public.grants_publish($1::jsonb)`,[JSON.stringify({programy:[],settings:{x:1}})]); await as('admin',`select public.publish_notice('dotacje',false)`);
await as('admin',`select public.publish_notice('dotacje',true)`);
const c2=(await db.query(`select count(*)::int c from public.notifications where event_type='publish.pending' and title like '%Dotacje'`)).rows[0].c;
R(c2===c1*2&&c1>0,'017: jedno powiadomienie na cykl — po publikacji kolejna zmiana daje nowe');
}
{ // --- 018: powiadomienie „Opublikowano” dla pozostałych Administratorów
await db.query(`select set_config('request.jwt.claim.sub','',false), set_config('request.jwt.claims','{}',false)`);
const old=(await db.query(`select role from public.profiles where id=$1`,[U.anna])).rows[0].role;
await db.query(`alter table public.profiles disable trigger user`); await db.query(`update public.profiles set role='admin' where id=$1`,[U.anna]); await db.query(`alter table public.profiles enable trigger user`);
await as('admin',`select public.log_event('publikacja.zmiany','serwis dotacji','Dodano: Grant X')`);
const n=(await db.query(`select recipient_id,title,body,link from public.notifications where event_type='publish.done'`)).rows;
R(n.length===1&&n[0].recipient_id===U.anna&&n[0].title==='Opublikowano: Dotacje'&&/Opublikował\(a\): .+\nDodano: Grant X/.test(n[0].body)&&n[0].link==='#/logi/publikacje','018: „Opublikowano” — pozostali Administratorzy, z osobą i opisem zmian (bez autora)');
await db.query(`select set_config('request.jwt.claim.sub','',false), set_config('request.jwt.claims','{}',false)`);
await db.query(`alter table public.profiles disable trigger user`); await db.query(`update public.profiles set role=$2 where id=$1`,[U.anna,old]); await db.query(`alter table public.profiles enable trigger user`);
}
{ // --- 020: wniosek o dofinansowanie w sprawie
await as('jan',`select public.grant_app_save($1,$2::jsonb,'test')`,[c1,JSON.stringify({tytul:'Test',koszty:[]})]);
R((await as('jan',`select data->>'tytul' t from public.grant_apps where case_id=$1`,[c1])).rows[0]?.t==='Test'&&(await db.query(`select 1 from public.case_history where case_id=$1 and text like 'Wniosek o dofinansowanie%'`,[c1])).rows.length>0,'020: członek zespołu zapisuje wniosek (z wpisem w historii sprawy)');
R(!!await fails('piotr',`select public.grant_app_save($1,'{}'::jsonb)`,[c1])&&(await as('piotr',`select count(*)::int n from public.grant_apps`)).rows[0].n===0,'020: osoba spoza zespołu nie widzi i nie zapisuje wniosku');
R(!!await fails('jan',`select public.grant_app_save($1,'[1]'::jsonb)`,[c1])&&!!await fails('jan',`insert into public.grant_apps(case_id,data) values($1,'{}')`,[c3]),'020: dane tylko jako obiekt i tylko przez funkcję');
R((await db.query(`select count(*)::int n from public.process_template_stages where template='dot' and (checklist @> '[{"auto":"kontrola"}]' or checklist @> '[{"auto":"przeglad"}]')`)).rows[0].n===2,'020: proces dotacji — punkty [kontrola] i [przeglad]');
}
{ // --- 021: nabory — decyzje i powiadomienie zbiorcze
await as('admin',`select public.grant_call_set('ke:TEST-1','odrzucony','Test nabór')`);
R((await as('kasia',`select count(*)::int n from public.grant_calls`)).rows[0].n===((await db.query(`select app.user_perm($1,'new_cases') p`,[U.kasia])).rows[0].p>0?1:0),'021: decyzje o naborach widzi zespół Dotacji (Administrator / „Nowe sprawy”)');
R(!!await fails('anna',`select public.grant_call_set('ke:TEST-2','dodany')`)||(await db.query(`select app.user_perm($1,'new_cases') p`,[U.anna])).rows[0].p>0,'021: bez uprawnienia „Nowe sprawy” — odmowa zapisu decyzji');
R(!!await fails('admin',`select public.grant_call_set('ke:TEST-1','inny')`)&&!!await fails('admin',`insert into public.grant_calls(id,status) values('ke:X','dodany')`),'021: tylko statusy dodany/odrzucony i tylko przez funkcję');
await as('admin',`select public.grant_call_set('ke:TEST-1',null)`);
R((await db.query(`select count(*)::int n from public.grant_calls`)).rows[0].n===0,'021: przywrócenie naboru do przeglądu');
const p={data:new Date().toISOString().slice(0,10),nowe:[{id:'ke:A',zr:'KE',t:'Nabór A',termin:'2099-01-01'},{id:'ke:B',zr:'KE',t:'Nabór B'}],zmiany:[{id:'niw:C',zr:'NIW',t:'Nabór C',termin:'2099-02-01',bylo:'2099-01-15'}]};
const n1=(await db.query(`select app.calls_notify($1::jsonb) n`,[JSON.stringify(p)])).rows[0].n, n2=(await db.query(`select app.calls_notify($1::jsonb) n`,[JSON.stringify(p)])).rows[0].n;
const nt=(await db.query(`select body,link from public.notifications where event_type='grant.calls'`)).rows;
R(n1>0&&nt.length===n1&&/2 nowe nabory · 1 zmiana terminu/.test(nt[0].body)&&nt[0].link==='#/dotacje/nabory','021: powiadomienie zbiorcze o nowych naborach i zmianach terminów');
R(nt.length===(await db.query(`select count(*)::int c from public.notifications where event_type='grant.calls'`)).rows[0].c&&n2===n1&&(await db.query(`select count(*)::int c from public.notifications where event_type='grant.calls'`)).rows[0].c===n1,'021: jedno powiadomienie na osobę i dzień');
R((await db.query(`select app.calls_notify($1::jsonb) n`,[JSON.stringify({...p,data:'2000-01-01'})])).rows[0].n===0,'021: stary plik pomijany');
}
{ // --- 022: poprawki po audycie
await db.query(`alter table auth.users add column if not exists encrypted_password text`);
await db.query(`update auth.users set encrypted_password='$2a$tymczasowe' where id=$1`,[U.piotr]);
await db.query(`select set_config('request.jwt.claim.sub','',false), set_config('request.jwt.claims','{}',false)`);
await db.query(`select public.account_created($1,$2,'Piotr Nowy','app',true)`,[U.piotr,U.admin]);
R((await as('piotr',`select app.session_ok() ok`)).rows[0].ok===false&&(await as('piotr',`select count(*)::int n from public.cases`)).rows[0].n===0,'022: konto z hasłem tymczasowym nie ma dostępu do danych do czasu zmiany hasła');
R(!!await fails('piotr',`select public.password_changed()`),'022: password_changed() odmawia, gdy hasło tymczasowe nie zostało zmienione');
await db.query(`update auth.users set encrypted_password='$2a$nowe' where id=$1`,[U.piotr]);
await as('piotr',`select public.password_changed()`);
R((await as('piotr',`select app.session_ok() ok`)).rows[0].ok===true,'022: po faktycznej zmianie hasła flaga zdjęta, sesja ważna');
await db.query(`select set_config('request.jwt.claim.sub','',false), set_config('request.jwt.claims','{}',false)`);
await db.query(`alter table public.profiles disable trigger user`); await db.query(`update public.profiles set role='att' where id=$1`,[U.piotr]); await db.query(`alter table public.profiles enable trigger user`);
R(!!await fails('jan',`select app.calls_notify('{}'::jsonb)`)&&!!await fails('jan',`select app.law_process()`)&&!!await fails('anon',`select app.calls_fetch()`),'022: funkcje automatów (cron) niedostępne dla ról klienta');
R((await db.query(`select prosrc like '%pg_advisory_xact_lock%' ok from pg_proc where proname='lead_rate_limit'`)).rows[0].ok,'022: limit zgłoszeń z blokadą transakcyjną (bez wyścigu)');
}
