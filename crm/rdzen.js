/* CRM kancelarii — rdzeń: dane, logowanie, menu, widoki (wydzielone z crm.html) */
'use strict';
/* =====================================================================
   CRM Kancelarii — interfejs. Dane i reguły dostępu: Supabase (RLS + funkcje),
   połączenie z bazą: sekcja „CRM NA ŻYWO” na końcu skryptu.
   can()/canCase() tylko ukrywają elementy interfejsu — decyduje baza.
   ===================================================================== */
const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)];
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pad=n=>String(n).padStart(2,'0');
const iso=d=>`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const parseD=s=>{const [y,m,d]=String(s).slice(0,10).split('-').map(Number);return new Date(y,m-1,d)};
const today=()=>{const d=new Date();d.setHours(0,0,0,0);return d};
const addDays=(d,n)=>{const x=new Date(d);x.setDate(x.getDate()+n);return x};
const dayDiff=(a,b)=>Math.round((parseD(iso(b))-parseD(iso(a)))/864e5);
const fD=s=>{if(!s)return '—';const d=parseD(s);return `${pad(d.getDate())}.${pad(d.getMonth()+1)}.${d.getFullYear()}`};
const fDT=s=>{if(!s)return '—';const d=new Date(s);return `${pad(d.getDate())}.${pad(d.getMonth()+1)}.${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`};
const DOW=['niedziela','poniedziałek','wtorek','środa','czwartek','piątek','sobota'];
const money=v=>Number.isFinite(+v)?(+v).toLocaleString('pl-PL',{minimumFractionDigits:0,maximumFractionDigits:2})+' zł':'—';
const nowISO=()=>new Date().toISOString();
const initials=n=>n.split(/\s+/).map(x=>x[0]).join('').slice(0,2).toUpperCase();
const COLORS=['#7c5cff','#2fd6a0','#f59e0b','#ef4444','#3b82f6','#ec4899','#14b8a6','#8b5cf6'];

/* --- SHA-256 (synchronicznie, do łańcucha audytu) --- */

/* --- Role i uprawnienia (specyfikacja §9) --- */
const ROLES={admin:'Administrator',att:'Pełnomocnik',app:'Aplikant',office:'Biuro',tech:'Obsługa techniczna'};
const PERMS=[
  ['cases_all','Wszystkie sprawy'],['client','Dane klienta — podgląd'],['client:change','Dane klienta — zmiana'],['pesel','Pełny PESEL (odsłonięcie)'],
  ['documents','Dokumenty i akta — podgląd'],['documents:change','Dokumenty — dodawanie i nowe wersje'],
  ['entries','Notatki i czynności — podgląd'],['entries:change','Notatki i czynności — dodawanie i edycja'],
  ['deadlines','Terminy i zadania — podgląd'],['deadlines:change','Terminy — dodawanie i zmiany'],['deadlines_close','Terminy procesowe — zamykanie'],
  ['initial_fee','Opłata wstępna / wpłata klienta'],['attorney_fee','Wynagrodzenie pełnomocnika'],['success_fee','Success fee'],
  ['allocations','Podział środków kancelarii'],['delete','Usuwanie wpisów i czynności'],['new_cases','Nowe sprawy (zgłoszenia) — podgląd'],['new_cases:change','Nowe sprawy — obsługa zgłoszeń'],
  ['reports','Raporty'],['users','Nadawanie uprawnień, użytkownicy'],['config','Konfiguracja systemu, kopie zapasowe'],['audit','Dziennik audytu — podgląd']];
const PERM_NAME=Object.fromEntries(PERMS);
// wartości: 2 = pełny dostęp, 1 = zakres ograniczony (przypisane sprawy / własne dane), 0 = brak
const ROLE_DEF={
  admin:Object.fromEntries(PERMS.map(([k])=>[k,2])),
  att:{client:1,'client:change':1,documents:1,'documents:change':1,entries:1,'entries:change':1,deadlines:1,'deadlines:change':1,deadlines_close:1,attorney_fee:1,success_fee:1,reports:1},
  app:{client:1,'client:change':1,documents:1,'documents:change':1,entries:1,'entries:change':1,deadlines:1,'deadlines:change':1},
  office:{client:1,'client:change':1,documents:1,'documents:change':1,deadlines:1,'deadlines:change':1,new_cases:2,'new_cases:change':2,reports:1},
  tech:{config:1}};

/* --- Dane (wczytywane z bazy przez reload()) --- */
let DB=null,ME=null;
const store={get(k){try{return localStorage.getItem(k)}catch(e){return null}},set(k,v){try{localStorage.setItem(k,v)}catch(e){}},del(k){try{localStorage.removeItem(k)}catch(e){}}};
let save=()=>{};  // dane trzyma baza
const uid=p=>p+Date.now().toString(36)+Math.random().toString(36).slice(2,6);
const U=id=>DB.users.find(u=>u.id===id)||{name:'—',id:'',role:''};
const CAT=code=>DB.categories.find(c=>c.code===code)||{code,name:code,color:'#94a3b8'};
const CASE=id=>DB.cases.find(c=>c.id===id);
const CLIENT=id=>DB.clients.find(c=>c.id===id)||{};

/* --- Święta (stałe + ruchome) --- */
function easter(y){const a=y%19,b=Math.floor(y/100),c=y%100,d=Math.floor(b/4),e=b%4,f=Math.floor((b+8)/25),g=Math.floor((b-f+1)/3),h=(19*a+b-d-g+15)%30,i=Math.floor(c/4),k=c%4,l=(32+2*e+2*i-h-k)%7,m=Math.floor((a+11*h+22*l)/451),mo=Math.floor((h+l-7*m+114)/31),da=((h+l-7*m+114)%31)+1;return new Date(y,mo-1,da)}
function holidaySet(y){
  const m=new Map();
  (DB?.holidays||[]).forEach(h=>{if(h.fixed)m.set(`${y}-${h.date}`,h.name);else if(h.date.startsWith(y+'-'))m.set(h.date,h.name)});
  if(DB?.holidaysMovable!==false){const e=easter(y);m.set(iso(e),'Wielkanoc');m.set(iso(addDays(e,1)),'Poniedziałek Wielkanocny');m.set(iso(addDays(e,49)),'Zielone Świątki');m.set(iso(addDays(e,60)),'Boże Ciało')}
  return m;
}
const holidayName=d=>holidaySet(d.getFullYear()).get(iso(d));
const isFree=d=>d.getDay()===0||d.getDay()===6||!!holidayName(d);
function nextWorkday(d){let x=new Date(d),n=0;while(isFree(x)&&n<20){x=addDays(x,1);n++}return x}
/* kalkulator terminu: art. 111–112 i 115 KC (do weryfikacji prawnika) */
function computeDeadline(trigger,len,unit){
  const t=parseD(trigger);let due;
  if(unit==='dni')due=addDays(t,+len);
  else if(unit==='tygodnie')due=addDays(t,7*len);
  else{const months=unit==='lata'?12*len:+len,y=t.getFullYear(),mo=t.getMonth()+months,last=new Date(y,mo+1,0).getDate();due=new Date(y,mo,Math.min(t.getDate(),last))}
  const fin=nextWorkday(due),moved=iso(fin)!==iso(due);
  const why=moved?`${fD(iso(due))} to ${isFree(due)&&holidayName(due)?holidayName(due):DOW[due.getDay()]} → następny dzień roboczy`:'dzień roboczy — bez przesunięcia';
  return{computed:iso(due),final:iso(fin),moved,why,formula:`${fD(trigger)} + ${len} ${unit} = ${fD(iso(due))} (${DOW[due.getDay()]})`};
}

/* --- Uprawnienia --- */
function permLevel(p,u=ME){
  if(!u)return 0;const o=DB.overrides?.[u.id]?.[p];
  if(o&&(!o.until||o.until>=iso(today())))return o.value;
  return ROLE_DEF[u.role]?.[p]||0;
}
const can=(p,u=ME)=>permLevel(p,u)>0;
/* „zmiana” (dodawanie i edycja) — osobno od podglądu (migracja 009) */
const canChange=(p,u=ME)=>isAdmin(u)||permLevel(p+':change',u)>0;
const isAdmin=(u=ME)=>u?.role==='admin';
function activeMember(c,u=ME){return DB.members.find(m=>m.caseId===c.id&&m.userId===u.id&&!m.revokedAt&&(!m.endDate||m.endDate>=iso(today())))}
const emergencyActive=(u=ME)=>!!(u&&DB.emergency&&DB.emergency.status==='granted'&&DB.emergency.by===u.id&&DB.emergency.until>Date.now());
const seesCases=(u=ME)=>u&&(u.role!=='tech'||emergencyActive(u));
function canCase(c,u=ME){if(!c||c.deleted)return false;if(isAdmin(u)||permLevel('cases_all',u)===2)return true;if(u.role==='tech')return emergencyActive(u);return !!activeMember(c,u)}
function caseFlags(c,u=ME){
  if(isAdmin(u))return{docs:true,docsChange:true,actions:true,actionsChange:true,finance:true,approve:true,lead:false};
  const m=activeMember(c,u);if(!m)return{docs:false,actions:false,finance:false,approve:false};
  return{docs:m.accessDocuments&&can('documents',u),docsChange:m.accessDocuments&&canChange('documents',u),actions:m.accessActions&&can('entries',u),actionsChange:m.accessActions&&canChange('entries',u),finance:m.accessFinance,approve:!!m.canApprove,lead:m.role==='lead',member:m};
}
const leadOf=c=>DB.members.find(m=>m.caseId===c.id&&m.role==='lead'&&!m.revokedAt);
const teamOf=c=>DB.members.filter(m=>m.caseId===c.id&&!m.revokedAt&&(!m.endDate||m.endDate>=iso(today())));
const myCases=(u=ME)=>DB.cases.filter(c=>canCase(c,u));
class Forbidden extends Error{constructor(m){super(m||'Brak uprawnień (403)');this.code=403}}
const need=(ok,msg)=>{if(!ok)throw new Forbidden(msg)};

/* --- Dziennik audytu: tylko dopisywanie, łańcuch skrótów (§12) --- */
/* --- Historia sprawy (§3) --- */

/* --- Powiadomienia (§10) --- */
const admins=()=>DB.users.filter(u=>u.role==='admin'&&u.active!==false).map(u=>u.id);

/* --- Statusy terminów (§5) --- */
function dlStatus(d){
  if(d.status==='done')return{k:'done',label:'wykonany',cls:'b-good'};
  const n=dayDiff(today(),parseD(d.final));
  if(n<0)return{k:'overdue',label:'przekroczony',cls:'b-bad',n};
  if(n<=1)return{k:'urgent',label:'pilny',cls:'b-bad',n};
  if(n<=7)return{k:'soon',label:'zbliża się',cls:'b-warn',n};
  return{k:'open',label:'otwarty',cls:'b-info',n};
}
const whenTxt=n=>n===0?'dziś':n===1?'jutro':n===-1?'wczoraj':n>0?`za ${n} dni`:`${-n} dni po terminie`;
/* zadanie cykliczne (w produkcji co 15 min po stronie serwera) */

/* --- Słowniki (zgodne ze specyfikacją v1.1) --- */
const STD_STAGES=['Przyjęcie sprawy','Rejestracja klienta','Wybór rodzaju sprawy','Kontrola konfliktu interesów','Opłata wstępna','Kwalifikacja','Analiza','Umowa','Przygotowanie','Złożenie pozwu'];
const RST_STAGES=['Analiza sytuacji finansowej','Kontrola konfliktu interesów','Opłata wstępna','Wybór postępowania','Przygotowanie wniosku','Złożenie wniosku','Otwarcie postępowania','Plan spłaty / układ','Wykonanie planu'];
const ENTRY_KINDS=['przygotowanie dokumentu','analiza','złożenie pisma','kontakt z klientem','rozprawa','rozliczenie','inna'];
const DL_TYPES={statutory:'procesowy ustawowy',court:'sądowy / rozprawa',internal:'wewnętrzny'};
const CASE_STATUS={open:'W toku',suspended:'Zawieszona',closed:'Zakończona',archived:'Archiwalna'};
const MEMBER_ROLES={lead:'Pełnomocnik prowadzący',second:'Drugi pełnomocnik',app:'Aplikant',assist:'Asystent'};
const ALLOC_TYPES={sales:'Przedstawiciel handlowy',marketing:'Budżet marketingowy',attorney:'Wynagrodzenie pełnomocnika',company:'Pozostała kwota (alokacja spółki)',other:'Inne'};
const ALLOC_ST={planned:'planowane',approved:'zatwierdzone',due:'należne',paid:'wypłacone'};


/* --- UI: toast, modal, awatary, odznaki --- */
function toast(m,err){const t=$('#toast');t.textContent=m;t.classList.toggle('err',!!err);t.classList.add('show');clearTimeout(t._t);t._t=setTimeout(()=>t.classList.remove('show'),2600)}
const closeModal=()=>$('#modal').classList.remove('show');
$('#modal').addEventListener('mousedown',e=>{if(e.target.id==='modal')closeModal()});
addEventListener('keydown',e=>{if(e.key==='Escape')closeModal()});
// pytanie o uzasadnienie (usuwanie, nadpisanie, korekta)
const askReason=(title,label,cb,{ok='Potwierdź',danger=true,extra=''}={})=>modal(title,`${extra}<label class="fl">${esc(label)}<textarea class="f" name="reason" required minlength="5" placeholder="Wymagane — zapisze się w dzienniku audytu"></textarea></label>`,{ok,danger,onOk:f=>cb(f.reason.trim(),f)});
const av=(id,sz)=>{const u=U(id);return `<span class="av" title="${esc(u.name)} · ${esc(ROLES[u.role]||'')}" style="background:${u.color||'#64748b'}${sz?`;width:${sz}px;height:${sz}px`:''}">${esc(initials(u.name))}</span>`};
const catBadge=code=>{const c=CAT(code);return `<span class="badge cat" style="background:${c.color}">${esc(c.code)}</span>`};
const stBadge=s=>`<span class="badge ${{open:'b-acc',suspended:'b-warn',closed:'b-good',archived:''}[s]||''}">${esc(CASE_STATUS[s]||s)}</span>`;
const clientName=c=>{const k=CLIENT(c.clientId);return `${k.first||''} ${k.last||''}`.trim()};
const maskPesel=p=>p?String(p).slice(0,6)+'*****':'—';

const th=store.get('theme');if(th)document.documentElement.dataset.theme=th;
$('#theme').onclick=()=>{const v=document.documentElement.dataset.theme==='light'?'dark':'light';document.documentElement.dataset.theme=v;store.set('theme',v)};

/* --- menu z uprawnień (§2) --- */
function menuItems(){
  const r=ME.role,unread=DB.notifications.filter(n=>n.recipient===ME.id&&!n.read).length;
  const myDl=DB.deadlines.filter(d=>d.status!=='done'&&!d.deleted&&canCase(CASE(d.caseId))&&['overdue','urgent'].includes(dlStatus(d).k)).length;
  const newLeads=DB.leads.filter(l=>l.status==='nowe').length;
  return [
    seesCases()&&['pulpit','🏠','Pulpit'],
    seesCases()&&['sprawy','📁','Sprawy'],
    can('new_cases')&&['nowe','📥','Nowe sprawy',newLeads,'n'],
    can('deadlines')&&['terminy','📅','Terminy',myDl],
    r!=='tech'&&['powiadomienia','🔔','Powiadomienia',unread,'n'],
    r!=='tech'&&['zespol','👥','Zespół'],
    (can('initial_fee')||can('attorney_fee')||can('allocations'))&&['finanse','💰','Finanse'],
    can('reports')&&['raporty','📊','Raporty'],
    isAdmin()&&['strona','🌐','Treści strony'],
    ['ustawienia','⚙️','Ustawienia']].filter(Boolean);
}
/* --- zakładki w grupach (Ustawienia, Treści strony): kolor grupy, separator, dymek --- */
function groupTabs(list,groups,cur,href,extra){
  let prev=null;
  return `<div class="tabs gtabs">${list.map(([k,l])=>{const g=groups.find(x=>x.k.includes(k))||{c:'var(--line)',l:'',tip:''},gs=prev&&prev!==g;prev=g;
    return `<a class="tab ${k===cur?'on':''} ${gs?'gs':''}" href="${href(k)}" style="--gc:${g.c}" data-tip="${esc((g.l?g.l+' — ':'')+(TAB_TIPS[k]||g.tip||''))}">${l}${extra?extra(k):''}</a>`}).join('')}</div>`;
}
const TAB_TIPS={konto:'Twoje dane, hasło i 2FA.',procesy:'Etapy załatwiania spraw i listy kontrolne dla każdego procesu (std, restrukturyzacja, dotacje…).',kategorie:'Kategorie spraw, kolory, kolejność, waluty.',swieta:'Dni wolne do liczenia terminów.',przypomnienia:'Harmonogram przypomnień o terminach.',powiadomienia:'Reguły powiadomień — kto dostaje i kiedy.',
  uzytkownicy:'Konta, role i uprawnienia indywidualne.',audyt:'Dziennik zdarzeń z łańcuchem skrótów — tylko do odczytu.',system:'Stan systemu, dostęp awaryjny, kopie.'};
const SET_GROUPS=[{l:'Moje',c:'#5aa9ff',k:['konto']},{l:'Sprawy i terminy',c:'#2fd6a0',k:['kategorie','procesy','swieta','przypomnienia','powiadomienia']},{l:'Dostęp i bezpieczeństwo',c:'#f5b84a',k:['uzytkownicy','audyt','system']}];
/* --- menu w grupach tematycznych z kolorem; w grupie tylko pozycje, do których masz uprawnienia --- */
const NAV_GROUPS=[
  {id:'praca',l:'Codzienna praca',c:'#5aa9ff',tip:'Sprawy, zgłoszenia ze strony, terminy i powiadomienia — to, czym zajmujesz się na co dzień.',k:['pulpit','sprawy','nowe','terminy','powiadomienia']},
  {id:'kancelaria',l:'Kancelaria',c:'#2fd6a0',tip:'Zespół, pieniądze i wyniki kancelarii — zakres zależy od Twojej roli.',k:['zespol','finanse','raporty']},
  {id:'prawo',l:'Prawo',c:'#c08cff',tip:'Zmiany w ustawach, projekty w Sejmie, odsetki i wyszukiwarka przepisów (dane z API Sejmu).',k:['prawo']},
  {id:'admin',l:'Administracja',c:'#f5b84a',tip:'Strona publiczna, podgląd uprawnień i ustawienia systemu.',k:['strona','podglad','ustawienia']}];
const NAV_WHY={pulpit:'masz dostęp do spraw',sprawy:'masz dostęp do spraw',nowe:'uprawnienie „Nowe sprawy”',terminy:'uprawnienie „Terminy”',powiadomienia:'każdy członek zespołu',zespol:'każdy członek zespołu',
  finanse:'uprawnienia finansowe Twojej roli',raporty:'uprawnienie „Raporty”',prawo:'masz dostęp do spraw',strona:'tylko Administrator',podglad:'tylko Administrator',ustawienia:'każdy (zakres zależy od roli)'};
/* zielona kropka w menu: w tej pozycji czeka publikacja (Treści strony, Dotacje) — ustawiają moduły */
const PUB={};
function pubDots(){Object.entries(PUB).forEach(([k,on])=>{const a=document.querySelector(`#side a.nav[href="#/${k}"]`);if(!a)return;let d=a.querySelector('.pubdot');
  if(on&&!d){a.insertAdjacentHTML('beforeend','<span class="pubdot" title="Są zmiany do opublikowania" style="display:inline-block;width:9px;height:9px;border-radius:50%;background:#2fd6a0;box-shadow:0 0 0 3px #2fd6a033;margin-left:8px;vertical-align:middle"></span>')}else if(!on&&d)d.remove()})}
const setPub=(k,on)=>{PUB[k]=!!on;pubDots()};
/* porównanie treści niezależne od kolejności pól (baza jsonb zapisuje pola w innej kolejności niż szkic) */
const canon=v=>JSON.stringify(v,(k,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.keys(x).sort().reduce((o,kk)=>(o[kk]=x[kk],o),{}):x);
const sameJ=(a,b)=>canon(a)===canon(b);
/* powiadomienie w bazie (z nazwą osoby, która wprowadziła zmiany): raz na sesję przy pierwszej zmianie, po publikacji — przeczytane */
const PUBN={};
function pubNotice(k,on,note){const key=k+(note?':p':'');if(!ME||ME.role!=='admin'||!!PUBN[key]===!!on)return;PUBN[key]=on;if(!on)PUBN[k+':p']=false;sb.rpc('publish_notice',{p_what:k,p_pending:!!on,p_note:note||null}).then(()=>reload(['notifications'])).then(()=>{renderShell();if(location.hash.startsWith('#/powiadomienia'))rerender()},()=>{})}
function navGroups(items,cur){
  const seen=new Set(),out=[];
  const one=([k,ic,l,cnt,cl],g)=>`<a class="nav ${cur===k?'on':''}" href="#/${k}" style="--gc:${g.c}" data-why="${esc(NAV_WHY[k]||'')}">${ic} ${l}${cnt?`<span class="cnt ${cl||''}">${cnt}</span>`:''}</a>`;
  NAV_GROUPS.forEach(g=>{const its=g.k.map(k=>items.find(x=>x[0]===k)).filter(Boolean);its.forEach(x=>seen.add(x[0]));
    if(its.length)out.push(`<div class="ngrp" style="--gc:${g.c}" data-tip="${esc(g.tip)}">${esc(g.l)}</div>`+its.map(x=>one(x,g)).join(''))});
  const rest=items.filter(x=>!seen.has(x[0]));if(rest.length)out.push(rest.map(x=>one(x,{c:'var(--line)'})).join(''));
  return out.join('');
}
/* numer wersji przy nazwie (version.json, podbijany przy każdej wysyłce) */
let APP_VER='';fetch('version.json',{cache:'no-store'}).then(r=>r.json()).then(v=>{APP_VER=v.version||'';if(ME)renderShell()}).catch(()=>{});
/* Co nowego: wersje i opisy z docs/CHANGELOG.md (podbijany przy każdej wysyłce) */
const lsGet=k=>{try{return localStorage.getItem(k)}catch(e){return null}},lsSet=(k,v)=>{try{localStorage.setItem(k,v)}catch(e){}};
async function whatsNew(){
  let md='';try{md=await (await fetch('docs/CHANGELOG.md',{cache:'no-store'})).text()}catch(e){}
  const V=[];md.split(/\n(?=## \[)/).forEach(b=>{const m=b.match(/^## \[([\d.]+)\]\s*[—-]\s*(\S+)/);if(!m)return;
    const items=b.split('\n').slice(1).map(l=>l.trim()).filter(l=>l.startsWith('- ')).map(l=>l.slice(2));if(items.length)V.push({v:m[1],d:m[2],items})});
  const seen=lsGet('crm_seen_ver');
  modal('🆕 Co nowego',V.length?`<p class="mut small" style="margin-bottom:10px">Aktualna wersja: <b>v${esc(APP_VER)}</b>. Każda wysyłka zmian to nowa wersja: <span style="color:#5aa9ff">✨ nowości</span> · <span style="color:#f5b84a">🔧 poprawka</span> (coś naprawione lub drobna zmiana) · <span style="color:#c08cff">🚀 duża zmiana</span> · <span style="color:#ff5b5b">⛔ krytyczna</span> (dotyczy bezpieczeństwa — wymaga uwagi) · <span style="color:#9aa3b2">⏸ wyłączone</span> (coś zostało wyłączone).</p><div style="max-height:62vh;overflow:auto">${V.slice(0,60).map((x,i)=>{const isNew=seen&&cmpVer(x.v,seen)>0;
    return `<div style="padding:10px 0;border-bottom:1px solid var(--line)"><div style="display:flex;gap:8px;align-items:center"><b>v${esc(x.v)}</b><span class="mut small">${esc(fD(x.d))}</span>${verKind(x)}${i===0?'<span class="badge b-good" style="cursor:help" data-tip="Wersja, której teraz używasz.">aktualna</span>':''}${isNew?'<span class="badge b-acc" style="cursor:help" data-tip="Wyszła od Twojego ostatniego otwarcia „Co nowego” (zapamiętane w tej przeglądarce).">nowe dla Ciebie</span>':''}</div>${x.items.map(t=>`<div class="small" style="margin-top:4px">${esc(t.replace(/\[(krytyczna|wyłączone)\]\s*/gi,'')).replace(/\*\*(.+?)\*\*/g,'<b>$1</b>').replace(/`(.+?)`/g,'<code>$1</code>')}</div>`).join('')}</div>`}).join('')}</div>`
    :'<div class="empty">Nie udało się wczytać listy zmian.</div>',{ok:'',cancel:'Zamknij',wide:true});
  if(APP_VER){lsSet('crm_seen_ver',APP_VER);renderShell()}
}
/* rodzaj wersji: poprawka (x.y.Z albo opis „Poprawka…”) / nowości (x.Y.0) / duża zmiana (X.0.0) */
const verKind=x=>{const [M,m,p]=x.v.split('.').map(Number),fix=p>0||/^poprawk/i.test(x.items[0]||'');
  const t=x.items.join(' '),B=(c,l,tip)=>`<span class="badge" style="background:${c}22;color:${c};cursor:help" data-tip="${esc(tip)}">${l}</span>`;
  /* dodatkowe znaczniki: [krytyczna] / [wyłączone] w opisie albo rozpoznane z treści (np. wyłączenie 2FA) */
  const kryt=/\[krytyczn|2FA[^.;]{0,30}wyłącz|wyłącz[^.;]{0,30}2FA|krytyczn|luka bezpiecz/i.test(t),wyl=/\[wyłączon|wyłączon|wyłącz\w* tymczasowo|tymczasowo wyłącz/i.test(t);
  return (fix?B('#f5b84a','🔧 poprawka','Poprawka: coś zostało naprawione albo drobna zmiana (ostatnia liczba wersji, np. 1.41.5).'):m===0&&p===0?B('#c08cff','🚀 duża zmiana','Duża przebudowa — nowa wersja główna (np. 2.0.0).'):B('#5aa9ff','✨ nowości','Nowe funkcje (środkowa liczba wersji, np. 1.41.0).'))+(kryt?B('#ff5b5b','⛔ krytyczna','Dotyczy bezpieczeństwa — wymaga uwagi (np. wyłączenie 2FA).'):'')+(wyl?B('#9aa3b2','⏸ wyłączone','W tej wersji coś zostało wyłączone.'):'')};
const cmpVer=(a,b)=>{const x=a.split('.').map(Number),y=b.split('.').map(Number);for(let i=0;i<3;i++){if((x[i]||0)!==(y[i]||0))return (x[i]||0)-(y[i]||0)}return 0};
function renderShell(){
  const cur=(location.hash.split('/')[1]||'pulpit').replace('sprawa','sprawy');
  $('#side').innerHTML=`<div class="brand"><i>⚖</i>Kancelaria CRM${APP_VER?`<span class="ver" data-tip="Wersja CRM — kliknij: co nowego" style="cursor:pointer" onclick="whatsNew()">v${esc(APP_VER)}</span>`:''}</div><div class="navs">`+navGroups(menuItems(),cur)+
    (!MFA_ON?`<a class="nav" href="#/ustawienia/system" style="background:#ff5b5b22;color:#ff7b7b;font-weight:700" data-tip="Logowanie bez kodu z aplikacji — włącz ponownie w Ustawienia → System">⚠️ 2FA wyłączone</a>`:'')+
    `<div class="sp"></div><a class="nav" href="#" onclick="whatsNew();return false" data-tip="Wersje CRM i strony — co nowego w każdej">🆕 Co nowego${APP_VER?` <span class="mut small">v${esc(APP_VER)}</span>`:''}${APP_VER&&lsGet('crm_seen_ver')!==APP_VER?'<span class="pubdot" style="display:inline-block;width:9px;height:9px;border-radius:50%;background:#2fd6a0;box-shadow:0 0 0 3px #2fd6a033;margin-left:8px;vertical-align:middle"></span>':''}</a><a class="nav" href="index.html" target="_blank">🌐 Strona klienta</a></div>`;
  $('#meBox').innerHTML=`${av(ME.id)}<div><b>${esc(ME.name)}</b><small>${esc(ROLES[ME.role])}</small></div>`;
  const unread=DB.notifications.filter(n=>n.recipient===ME.id&&!n.read).length;
  $('#bell').innerHTML='🔔'+(unread?`<span class="dot">${unread}</span>`:'');$('#bell').style.display=ME.role==='tech'?'none':'';
  $('.search').style.visibility=seesCases()?'':'hidden';
  pubDots();
}
$('#bell').onclick=()=>location.hash='#/powiadomienia';

/* --- wyszukiwarka: wyniki tylko ze spraw z dostępem (§2) --- */
$('#q').addEventListener('input',()=>{
  const q=$('#q').value.trim().toLowerCase(),R=$('#sres');
  if(q.length<2){R.classList.remove('show');return}
  const hits=myCases().filter(c=>[c.number,clientName(c),c.signature,c.court].join(' ').toLowerCase().includes(q)).slice(0,8);
  R.innerHTML=hits.length?hits.map(c=>`<a href="#/sprawa/${c.id}">${catBadge(c.category)}<span><b>${esc(c.number)}</b> · ${esc(clientName(c))}<br><small class="mut">${esc(c.signature||'bez sygnatury')}</small></span></a>`).join(''):'<div class="mut" style="padding:12px">Brak wyników</div>';
  R.classList.add('show');
});
$('#q').addEventListener('blur',()=>setTimeout(()=>$('#sres').classList.remove('show'),150));
$('#sres').addEventListener('click',()=>{$('#q').value='';$('#sres').classList.remove('show')});

/* --- router --- */
const ROUTES={};
function route(){
  if(!ME)return;
  runJobs();save();renderShell();
  const [,page='pulpit',a,b]=location.hash.split('/');
  const V=$('#view');window.scrollTo(0,0);
  try{
    const fn=ROUTES[page];if(!fn)throw new Forbidden('Nie ma takiej strony');
    V.innerHTML=fn(a,b)||'';ROUTES[page].after?.(a,b);
  }catch(e){
    if(e.code===403){V.innerHTML=`<div class="forbid"><b>403</b><h2>Brak dostępu</h2><p class="mut" style="margin:8px 0 18px">${esc(e.message)}</p><p class="hint">W produkcji odmowę zwraca serwer (polityki RLS w Supabase) — ukrycie przycisku w interfejsie nie wystarcza.</p><a class="btn" href="#/${ME.role==='tech'?'ustawienia/system':'pulpit'}" style="margin-top:14px">← Wróć</a></div>`;audit('odmowa.dostepu',location.hash,e.message);save()}
    else{console.error(e);V.innerHTML=`<div class="empty">Błąd: ${esc(e.message)}</div>`}
  }
}
addEventListener('hashchange',route);
const rerender=()=>route();

/* --- Pulpit (§2) --- */
ROUTES.pulpit=()=>{
  need(seesCases(),'Obsługa techniczna widzi wyłącznie Ustawienia → System.');
  const cs=myCases(),open=cs.filter(c=>c.status==='open'),t=iso(today());
  const dls=DB.deadlines.filter(d=>d.status!=='done'&&!d.deleted&&cs.some(c=>c.id===d.caseId));
  const todayDl=dls.filter(d=>d.final===t),urgent=dls.filter(d=>['overdue','urgent'].includes(dlStatus(d).k));
  const tasks=dls.filter(d=>d.type==='internal'),unread=DB.notifications.filter(n=>n.recipient===ME.id&&!n.read);
  const fresh=cs.filter(c=>dayDiff(parseD(c.openedAt),today())<=7).length;
  const recent=[...cs].sort((a,b)=>b.openedAt.localeCompare(a.openedAt)).slice(0,6);
  const near=[...dls].sort((a,b)=>a.final.localeCompare(b.final)).slice(0,6);
  return `<div class="ph"><div><h1>Dzień dobry, ${esc(ME.name.split(' ')[0])}</h1><p>${fD(t)} · ${DOW[today().getDay()]}${isAdmin()?' · widok Administratora: wszystkie sprawy':' · dane z Twoich spraw'}</p></div></div>
  <div class="grid g4" style="margin-bottom:16px">
    <a class="tile" href="#/sprawy"><span>${isAdmin()?'Sprawy w toku':'Moje sprawy'}</span><b>${open.length}</b><small class="mut">${fresh?`+${fresh} nowe w tym tygodniu`:'bez nowych'}</small></a>
    <a class="tile" href="#/terminy"><span>Terminy na dziś</span><b>${todayDl.length}</b><small class="${urgent.length?'st-overdue':'mut'}">${urgent.length?`${urgent.length} pilne / przekroczone`:'nic pilnego'}</small></a>
    <a class="tile" href="#/terminy"><span>Niezrealizowane zadania</span><b>${tasks.length}</b><small class="mut">zadania wewnętrzne</small></a>
    <a class="tile" href="#/powiadomienia"><span>Powiadomienia</span><b>${unread.length}</b><small class="mut">${unread.filter(n=>n.action).length} wymaga działania</small></a>
  </div>
  <div class="grid g2">
    <div class="card"><h3>Ostatnie sprawy <a class="btn sm" href="#/sprawy">Wszystkie →</a></h3>${caseTable(recent,true)}</div>
    <div class="card"><h3>Najbliższe terminy <a class="btn sm" href="#/terminy">Kalendarz →</a></h3>${near.length?near.map(dlRow).join(''):'<div class="empty">Brak otwartych terminów</div>'}</div>
  </div>`;
};
function caseTable(list,compact){
  if(!list.length)return '<div class="empty">Brak spraw</div>';
  return `<div class="tw"><table><tr><th>Nr sprawy</th><th>Klient</th>${compact?'':'<th>Rodzaj</th><th>Pełnomocnik</th><th>Najbliższy termin</th>'}<th>Status</th></tr>${list.map(c=>{
    const nd=DB.deadlines.filter(d=>d.caseId===c.id&&d.status!=='done'&&!d.deleted).sort((a,b)=>a.final.localeCompare(b.final))[0],s=nd&&dlStatus(nd);
    const over=s&&s.k==='overdue';
    return `<tr class="click" onclick="location.hash='#/sprawa/${c.id}'"><td><span style="display:inline-flex;gap:8px;align-items:center"><span class="dotc" style="background:${CAT(c.category).color}"></span><b>${esc(c.number)}</b></span></td><td>${esc(clientName(c))}</td>
    ${compact?'':`<td>${esc(CAT(c.category).name)}${c.currency?` · ${esc(c.currency)}`:''}</td><td>${leadOf(c)?av(leadOf(c).userId,26):'—'}</td><td>${nd?`<span class="${'st-'+s.k}">${fD(nd.final)}</span> <small class="mut">${esc(nd.title)}</small>`:'<span class="mut">—</span>'}</td>`}
    <td>${over?'<span class="badge b-bad">Termin przekroczony</span>':stBadge(c.status)}</td></tr>`}).join('')}</table></div>`;
}
function dlRow(d){
  const c=CASE(d.caseId),s=dlStatus(d);
  return `<div class="dl"><div class="when ${'st-'+s.k}">${fD(d.final)}${d.time?`<br><small>${esc(d.time)}</small>`:''}</div>
  <div class="what"><b>${esc(d.title)}</b><small><a href="#/sprawa/${c.id}/terminy" style="color:var(--accent)">${esc(c.number)}</a> · ${esc(clientName(c))} · ${esc(DL_TYPES[d.type])}${d.type==='statutory'&&d.controller&&!d.controllerOk?' · <b style="color:var(--warn)">czeka na kontrolę daty</b>':''}</small></div>
  <div style="text-align:right"><span class="badge ${s.cls}">${esc(s.label.toUpperCase())}</span><br><small class="mut">${s.k==='done'?fD(d.doneAt):whenTxt(s.n)}${s.k==='overdue'?' — eskalacja':''}</small></div></div>`;
}

/* ===================== SPRAWY (§1, §3) ===================== */
let caseFilter={cat:'',status:'open',q:''};
ROUTES.sprawy=()=>{
  need(seesCases(),'Obsługa techniczna nie ma dostępu do spraw ani klientów.');
  const f=caseFilter,cats=[...DB.categories].sort((a,b)=>a.order-b.order);
  let list=myCases().filter(c=>(!f.cat||c.category===f.cat)&&(!f.status||c.status===f.status)&&(!f.q||[c.number,clientName(c),c.signature].join(' ').toLowerCase().includes(f.q.toLowerCase())));
  list.sort((a,b)=>b.openedAt.localeCompare(a.openedAt));
  return `<div class="ph"><div><h1>Sprawy</h1><p>${isAdmin()?'Wszystkie sprawy kancelarii':'Sprawy, do których masz przypisanie'} · ${list.length}</p></div>
    ${canCreateCase()?'<button class="btn pri" onclick="newCaseModal()">+ Nowa sprawa</button>':''}</div>
  <div class="toolbar"><div class="chips"><span class="chip ${!f.cat?'on':''}" onclick="caseFilter.cat='';rerender()">Wszystkie</span>${cats.map(c=>`<span class="chip ${f.cat===c.code?'on':''}" onclick="caseFilter.cat='${c.code}';rerender()"><span class="dotc" style="background:${c.color}"></span>${esc(c.code)}</span>`).join('')}</div></div>
  <div class="toolbar"><input class="f" id="cq" placeholder="Filtruj: numer, klient, sygnatura" value="${esc(f.q)}" style="min-width:260px">
    <select class="f" onchange="caseFilter.status=this.value;rerender()"><option value="">Każdy status</option>${Object.entries(CASE_STATUS).map(([k,v])=>`<option value="${k}" ${f.status===k?'selected':''}>${v}</option>`).join('')}</select></div>
  ${(()=>{const P=pageOf('sprawy',list,50);return `<div class="card" style="padding:6px 8px">${caseTable(P.items)}</div>${P.more}`})()}`;
};
ROUTES.sprawy.after=()=>{const i=$('#cq');if(i)i.oninput=()=>{caseFilter.q=i.value;clearTimeout(i._t);i._t=setTimeout(()=>{rerender();const j=$('#cq');j.focus();j.setSelectionRange(j.value.length,j.value.length)},350)}};
const canCreateCase=()=>isAdmin()||ME.role==='office';
function nextNumber(code){
  // w produkcji: w transakcji bazy (SELECT … FOR UPDATE) — bez duplikatów
  const y=today().getFullYear(),k=`${code}-${y}`;DB.counters[k]=(DB.counters[k]||0)+1;return `${code}-${y}-${String(DB.counters[k]).padStart(4,'0')}`;
}

/* ===================== NOWE SPRAWY (zgłoszenia z frontu) ===================== */
ROUTES.nowe=(sub)=>{
  need(can('new_cases'),'Zgłoszenia ze strony widzą Administrator i Biuro.');
  importLeads();
  const all=[...DB.leads].sort((a,b)=>b.created.localeCompare(a.created)),L=sub?all.filter(l=>l.category===sub):all,open=L.filter(l=>l.status==='nowe');
  const cats=[...new Set(all.map(l=>l.category))],chip=(k,l,n)=>`<a class="btn sm${(sub||'')===k?' pri':''}" href="#/nowe${k?'/'+k:''}">${l}${n?` <span class="cnt n">${n}</span>`:''}</a>`;
  const bar=cats.length>1?`<div class="toolbar" style="flex-wrap:wrap">${chip('','Wszystkie',all.filter(l=>l.status==='nowe').length)}${cats.map(k=>chip(k,esc(CAT(k).name||k),all.filter(l=>l.category===k&&l.status==='nowe').length)).join('')}</div>`:'';
  return `<div class="ph"><div><h1>Nowe sprawy</h1><p>Zgłoszenia ze strony (formularz „Co mi się należy”, serwis dotacji) · ${open.length} do obsłużenia</p></div></div>
    ${bar}${(()=>{const P=pageOf('nowe'+(sub||''),L,30);return L.length?P.items.map(leadCard).join('')+P.more:'<div class="empty">Brak zgłoszeń</div>'})()}`;
};
function leadCard(l){const m=l.calc?.outputs?.find(o=>o.main)||l.calc?.outputs?.[0];return `<div class="card" style="margin-bottom:12px">
    <div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap"><div style="display:flex;gap:10px;align-items:center">${catBadge(l.category)}<b>${esc(l.client.name)}</b><span class="mut">${fDT(l.created)}</span>${l.fromSite?'<span class="badge b-acc">z formularza</span>':l.demo?'<span class="badge">przykład</span>':''}</div>
      <span class="badge ${l.status==='nowe'?'b-warn':l.status==='przyjęte'?'b-good':''}">${esc(l.status)}</span></div>
    <div class="grid g3" style="margin-top:12px"><div><div class="mut small">Kontakt</div>📞 ${esc(l.client.phone)}<br>✉️ ${esc(l.client.email||'—')}</div>
      <div><div class="mut small">${esc(l.calc?.name||'Kalkulator')}</div><b style="font-size:1.25rem">${m?`${(+m.value).toLocaleString('pl-PL')} ${esc(m.unit||'')}`:'—'}</b><div class="mut small">${esc(m?.label||'')}</div></div>
      <div><div class="mut small">Wpisane dane</div><div class="small">${(l.calc?.inputs||[]).map(i=>`${esc(i.label)}: <b>${(+i.value).toLocaleString('pl-PL')} ${esc(i.unit||'')}</b>`).join('<br>')}</div></div></div>
    ${l.message?`<div class="note info" style="margin-top:10px">${esc(l.message)}</div>`:''}
    ${l.calc?.analiza&&window.leadAnaliza?leadAnaliza(l.calc.analiza):''}
    ${l.calc?.dotacje&&window.grantLead?grantLead(l.calc.dotacje):''}
    ${l.calc?.symulacja&&window.fxSym?`<div class="card" style="margin-top:10px;background:var(--bg2)"><b>💱 Kredyt walutowy — symulacja z kursów NBP</b>${fxSym(l.calc.symulacja)}</div>`:''}
    <div style="display:flex;gap:8px;margin-top:12px">${l.status==='nowe'&&canChange('new_cases')?`<button class="btn pri sm" onclick="leadToCase('${l.id}')">Załóż sprawę</button><button class="btn sm del" onclick="rejectLead('${l.id}')">Odrzuć</button>`:l.caseId&&CASE(l.caseId)?`<a class="btn sm" href="#/sprawa/${l.caseId}">Otwórz ${esc(CASE(l.caseId).number)} →</a>`:`<span class="mut small">${esc(l.reason||'')}</span>`}</div></div>`}

/* ===================== KARTA SPRAWY ===================== */
const TABS=[['klient','Dane klienta'],['etapy','Etapy'],['historia','Historia działań'],['terminy','Terminy'],['dokumenty','Dokumenty'],['zespol','Zespół'],['finanse','Finanse'],['analiza','Analiza']];
/* zakładki karty sprawy w grupach: Sprawa / Praca nad sprawą / Pieniądze / Analiza i prawo */
const CASE_GROUPS=[{l:'Sprawa',c:'#5aa9ff',k:['klient','etapy','historia']},{l:'Praca nad sprawą',c:'#2fd6a0',k:['terminy','dokumenty','zespol']},{l:'Pieniądze',c:'#f5b84a',k:['finanse']},{l:'Analiza i prawo',c:'#c08cff',k:['analiza']}];
Object.assign(TAB_TIPS,{klient:'Dane klienta, PESEL (maskowany), kontakt.',etapy:'Etapy sprawy, wpisy i czynności, zatwierdzanie.',historia:'Historia zmian „przed → po”.',terminy:'Terminy procesowe i wewnętrzne.',dokumenty:'Akta: pliki z wersjami.',zespol:'Zespół sprawy i zakres dostępu.',finanse:'Wpływy, podział, wynagrodzenia.',analiza:'Kalkulatory na danych sprawy, przepisy, analiza umowy klienta, pisma.'});
const shownPesel=new Set();
function tabAllowed(c,t){
  const f=caseFlags(c);
  return {klient:can('client'),finanse:f.finance&&(isAdmin()||can('initial_fee')||can('attorney_fee')),terminy:can('deadlines'),etapy:f.actions,dokumenty:f.docs,zespol:true,analiza:f.actions,historia:true}[t]??!!TAB_EXT[t]?.(c,f);
}
ROUTES.sprawa=(id,tab)=>{
  const c=CASE(id);
  need(c&&canCase(c),'Dostęp do sprawy mają Administrator i członkowie zespołu sprawy.');
  const k='crm_read_'+id;if(!sessionStorage.getItem(k+ME.id)){sessionStorage.setItem(k+ME.id,1);audit('odczyt.akt',c.number,'Otwarcie karty sprawy')}
  const tabs=TABS.filter(([t])=>tabAllowed(c,t));
  tab=tab||tabs[0][0];
  need(tabAllowed(c,tab),'Ta zakładka wymaga dodatkowych uprawnień.');
  const team=teamOf(c);
  return `<a href="#/sprawy" class="mut small">← Powrót do listy</a>
  <div class="chead" style="margin-top:8px"><div><h1>${esc(c.number)} ${catBadge(c.category)} ${stBadge(c.status)}${c.currency?` <span class="badge">${esc(c.currency)}</span>`:''}</h1>
    <p class="mut" style="margin-top:4px">Klient: ${esc(clientName(c))}${c.court?` · ${esc(c.court)}`:''}${c.signature?` · sygn. ${esc(c.signature)}`:''}</p></div>
    <div style="display:flex;gap:10px;align-items:center"><div class="avs">${team.map(m=>av(m.userId)).join('')}</div><a class="btn sm" href="#/sprawa/${c.id}/zespol">Zespół sprawy</a>${isAdmin()?`<button class="btn sm" onclick="caseAdminModal('${c.id}')">Status / kategoria</button>`:''}</div></div>
  ${groupTabs(tabs,CASE_GROUPS,tab,t=>`#/sprawa/${c.id}/${t}`)}
  <div id="ctab">${CTAB[tab](c)}</div>`;
};
ROUTES.sprawa.after=(id,tab)=>{if((tab||'')==='analiza')loadCalcs(CASE(id))};
const CTAB={},TAB_EXT={};   // TAB_EXT[t](c,flags) — dostęp do zakładek dodanych przez moduły
CTAB.klient=c=>{
  const k=CLIENT(c.clientId),f=caseFlags(c),showFee=isAdmin()||(f.finance&&can('initial_fee')),showSF=isAdmin()||(f.finance&&can('success_fee'));
  const nd=DB.deadlines.filter(d=>d.caseId===c.id&&d.status!=='done'&&!d.deleted).sort((a,b)=>a.final.localeCompare(b.final))[0],s=nd&&dlStatus(nd);
  const canEdit=isAdmin()||((ME.role==='office'||f.lead)&&canChange('client'));
  return `<div class="grid g3">
  <div class="card"><h3>Dane klienta ${canEdit?`<button class="btn sm" onclick="editClient('${c.id}')">Edytuj</button>`:''}</h3><dl class="kv">
    <dt>Imię i nazwisko</dt><dd>${esc(k.first)} ${esc(k.last)}</dd>
    <dt>PESEL</dt><dd>${shownPesel.has(c.id)&&k.pesel?esc(k.pesel):`${esc(k.peselMasked||maskPesel(k.pesel))} <span class="mut small">(maskowany)</span>`} ${can('pesel')&&(k.pesel||k.peselMasked)&&!shownPesel.has(c.id)?`<button class="btn sm" onclick="revealPesel('${c.id}')">Pokaż</button>`:''}</dd>
    <dt>Adres</dt><dd>${esc(k.address||'—')}</dd><dt>Telefon</dt><dd>${esc(k.phone||'—')}</dd><dt>E-mail</dt><dd>${esc(k.email||'—')}</dd></dl>
    <p class="hint">PESEL i dokumenty: szyfrowane w spoczynku. Pełny PESEL tylko z uprawnieniem; każde odsłonięcie trafia do audytu.</p></div>
  <div class="card"><h3>Podstawowe informacje ${isAdmin()?`<button class="btn sm" onclick="editCaseInfo('${c.id}')">Edytuj</button>`:''}</h3><dl class="kv">
    <dt>Rodzaj sprawy</dt><dd>${esc(CAT(c.category).name)}${c.currency?' · '+esc(c.currency):''}</dd><dt>Data przyjęcia</dt><dd>${fD(c.openedAt)}</dd>
    <dt>Źródło</dt><dd>${esc(c.source||'—')}</dd><dt>Sąd</dt><dd>${esc(c.court||'—')}</dd><dt>Sygnatura</dt><dd>${esc(c.signature||'—')}</dd>
    <dt>Wartość sporu</dt><dd>${c.value?money(c.value):'—'}</dd>
    ${showFee?`<dt>Opłata wstępna</dt><dd>${money(c.initialFee)}</dd>`:''}${showSF?`<dt>Success fee</dt><dd>${c.successFee} %</dd>`:''}</dl>
    ${!showFee?'<p class="hint">Dane finansowe ukryte — brak uprawnienia finansowego w tej sprawie.</p>':''}</div>
  <div class="card"><h3>Najbliższy termin procesowy</h3>${nd?`<div style="font-size:1.3rem;font-weight:800" class="st-${s.k}">${fD(nd.final)}${nd.time?' · '+esc(nd.time):''}</div><div style="margin:4px 0 10px">${esc(nd.title)}</div><span class="badge ${s.cls}">${s.label.toUpperCase()}</span> <span class="mut small">${whenTxt(s.n)}</span>
    <p class="hint">Przypomnienia: 14, 7, 3, 1 dzień i w dniu terminu. Po przekroczeniu — eskalacja do Administratora.</p>`:'<div class="empty">Brak otwartych terminów</div>'}</div></div>
  <div class="card" style="margin-top:14px"><h3>Historia działań <a class="btn sm" href="#/sprawa/${c.id}/historia">Pełna historia →</a></h3>${timeline(DB.history.filter(h=>h.caseId===c.id).slice(-4).reverse())}</div>`;
};
function timeline(list){
  if(!list.length)return '<div class="empty">Brak zdarzeń</div>';
  return `<div class="timeline">${list.map(h=>`<div class="tl"><time>${fDT(h.ts)}</time><div><b>${esc(U(h.user).name)}</b> · ${esc(h.text)}${h.field?`<div class="diff">${esc(h.field)}: <s>${esc(h.before??'—')}</s> → <ins>${esc(h.after??'—')}</ins></div>`:''}</div></div>`).join('')}</div>`;
}
CTAB.historia=c=>`<div class="card"><h3>Historia działań <span class="mut small">tylko do odczytu</span></h3>${timeline(DB.history.filter(h=>h.caseId===c.id).slice().reverse())}</div>`;

/* --- Lista kontrolna etapu: punkty odklikiwane ręcznie, punkty „auto” zaznacza system (pół-automatycznie).
   Proces idzie dalej jak dotąd: zatwierdzenie etapu otwiera następny; lista kontrolna nie blokuje zatwierdzenia. --- */
const AUTO_CHK={dokument:'dodany dokument w etapie',wpis:'wpis w etapie',wplata:'wpłata w sprawie',termin:'termin w sprawie'},AUTO_EXT={};
function autoMet(c,st,a){
  if(a==='dokument')return DB.documents.some(d=>d.stage===st.id&&!d.deleted);
  if(a==='wpis')return DB.entries.some(e=>e.stage===st.id&&!e.deleted);
  if(a==='wplata')return DB.payments.some(p=>p.caseId===c.id);
  if(a==='termin')return DB.deadlines.some(d=>d.caseId===c.id);
  if(AUTO_EXT[a])return !!AUTO_EXT[a](c,st);   // punkty z modułów (np. wniosek o dofinansowanie)
  return false;
}
function stageChecklist(c,st,f,canApprove){
  const L=st.checklist||[];if(!L.length)return '';
  const can=(f.actionsChange||isAdmin())&&(st.status==='open'||isAdmin()),done=L.filter(x=>x.done||autoMet(c,st,x.auto)).length;
  return `<div style="margin-top:12px;background:var(--bg2);border-radius:12px;padding:10px 14px"><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px"><b class="small">Lista kontrolna</b><span class="badge ${done===L.length?'b-good':''}">${done}/${L.length}</span></div>
    ${L.map((x,i)=>{const au=!x.done&&autoMet(c,st,x.auto);return `<label class="chk" style="display:flex;gap:8px;align-items:flex-start;margin:4px 0;${x.done||au?'opacity:.75':''}"><input type="checkbox" ${x.done||au?'checked':''} ${can&&!au?`onchange="stageCheck('${st.id}',${i},this.checked)"`:'disabled'}><span>${esc(x.t)}${x.auto?` <span class="mut small" title="Zaznacza się samo: ${esc(AUTO_CHK[x.auto]||x.auto)}">⚙️ ${au?'zaznaczone automatycznie':'auto: '+esc(AUTO_CHK[x.auto]||x.auto)}</span>`:''}${x.done&&x.by?` <span class="mut small">· ${esc(U(x.by).name)}, ${fDT(x.at)}</span>`:''}</span></label>`}).join('')}
    ${done===L.length&&canApprove?'<div class="small" style="margin-top:6px;color:var(--good)">✓ Wszystkie punkty wykonane — możesz zatwierdzić etap (otworzy się następny).</div>':''}</div>`;
}
function stageCheck(id,i,on){actSafe(async()=>chk(await sb.rpc('stage_check',{p_stage:id,p_idx:i,p_done:on})))}
/* lista kontrolna jako tekst: jeden punkt w linii, „[dokument] …” = punkt automatyczny */
const chkToText=L=>(L||[]).map(x=>(x.auto?`[${x.auto}] `:'')+x.t).join('\n');
const chkFromText=(t,old)=>String(t).split('\n').map(l=>l.trim()).filter(Boolean).map(l=>{const m0=l.match(/^\[([a-z]+)\]\s*(.+)$/),m=m0&&AUTO_CHK[m0[1]]?m0:null;const it=m?{t:m[2].slice(0,300),auto:m[1]}:{t:l.slice(0,300)};const o=(old||[]).find(x=>x.t===it.t);return o?{...o,...it}:it});
const CHK_HINT='Jeden punkt w linii. Na początku linii możesz dodać <code>[dokument]</code>, <code>[wpis]</code>, <code>[wplata]</code>, <code>[termin]</code>, a w sprawach dotacyjnych także <code>[kontrola]</code> (kontrola formalna wniosku bez błędów) i <code>[przeglad]</code> (przegląd wniosku zakończony) — wtedy punkt zaznaczy się sam.';
function stageEditModal(id){const st=DB.stages.find(x=>x.id===id);
  modal(`Etap ${st.order} w sprawie ${CASE(st.caseId).number}`,`<div class="form"><label class="full">Nazwa etapu<input class="f" name="n" value="${esc(st.name)}" required></label>
    <label class="full">Lista kontrolna<textarea class="f" name="l" rows="7">${esc(chkToText(st.checklist))}</textarea></label></div><p class="hint">${CHK_HINT} Zmiana dotyczy tylko tej sprawy; wzór procesu zmieniasz w Ustawienia → Procesy spraw.</p>`,
  {onOk:v=>act(async()=>chk(await sb.rpc('stage_edit',{p_stage:id,p_name:v.n,p_checklist:chkFromText(v.l,st.checklist)})),'Zapisano etap')})}
function stageAddModal(caseId,after){modal('Nowy etap w sprawie',`<div class="form"><label class="full">Nazwa etapu<input class="f" name="n" required placeholder="np. Uzupełnienie wniosku"></label></div><p class="hint">Etap pojawi się po etapie ${after}. Listę kontrolną dodasz przez ✏️.</p>`,
  {onOk:v=>act(async()=>chk(await sb.rpc('stage_add',{p_case:caseId,p_after:after,p_name:v.n})),'Dodano etap')})}

/* --- Etapy, wpisy, korekty (§4, §7) --- */
let selStage={};
CTAB.etapy=c=>{
  const st=DB.stages.filter(s=>s.caseId===c.id).sort((a,b)=>a.order-b.order),f=caseFlags(c);
  const cur=st.find(s=>s.id===selStage[c.id])||st.find(s=>s.status==='open')||st[st.length-1];selStage[c.id]=cur.id;
  const entries=DB.entries.filter(e=>e.stage===cur.id&&!e.deleted),docs=DB.documents.filter(d=>d.stage===cur.id&&!d.deleted);
  const canAdd=f.actionsChange&&(cur.status!=='approved'||isAdmin())&&cur.status!=='todo';
  const canApproveStage=cur.status==='open'&&(isAdmin()||f.approve);
  const corr=DB.corrections.filter(k=>k.caseId===c.id&&k.status==='pending');
  return `<div class="grid" style="grid-template-columns:280px 1fr;align-items:start">
  <div class="card" style="padding:10px"><div class="stages">${st.map(s=>`<div class="stg ${s.status} ${s.id===cur.id?'on':''}" onclick="selStage['${c.id}']='${s.id}';rerender()"><span class="n">${s.status==='approved'?'✓':s.order}</span><div><b style="font-size:.88rem">${esc(s.name)}</b><br><small class="mut">${s.status==='approved'?'zatwierdzony · zablokowany':s.status==='open'?'w trakcie':'oczekuje'}</small></div></div>`).join('')}</div></div>
  <div>
    ${isAdmin()&&corr.length?`<div class="note" style="margin-bottom:12px"><b>Wnioski o korektę do decyzji (${corr.length})</b>${corr.map(k=>{const e=DB.entries.find(x=>x.id===k.entryId);return `<div style="display:flex;justify-content:space-between;gap:10px;align-items:center;margin-top:8px"><span>${esc(U(k.by).name)}: „${esc(e?.title)}” — ${esc(k.reason)}</span><span><button class="btn sm pri" onclick="decideCorrection('${k.id}',true)">Zatwierdź</button> <button class="btn sm del" onclick="decideCorrection('${k.id}',false)">Odrzuć</button></span></div>`}).join('')}</div>`:''}
    <div class="card"><h3><span>${cur.order}. ${esc(cur.name)} ${cur.status==='approved'?'<span class="badge b-good">🔒 zatwierdzony</span>':cur.status==='open'?'<span class="badge b-acc">otwarty</span>':'<span class="badge">oczekuje</span>'}</span>
      <span style="display:flex;gap:6px">${canAdd?`<button class="btn sm" onclick="entryModal('${c.id}','${cur.id}')">+ Wpis</button>`:''}${(isAdmin()||f.approve)&&(cur.status!=='approved'||isAdmin())?`<button class="btn sm" onclick="stageEditModal('${cur.id}')" data-tip="Zmień nazwę etapu i listę kontrolną w tej sprawie">✏️</button><button class="btn sm" onclick="stageAddModal('${c.id}',${cur.order})" data-tip="Dodaj etap po tym">+ Etap</button>`:''}${canApproveStage?`<button class="btn sm pri" onclick="approveStage('${cur.id}')">Zatwierdź etap</button>`:''}</span></h3>
      <p class="mut small">Odpowiedzialny: ${esc(U(cur.responsible).name)}${cur.approvedAt?` · zatwierdził: ${esc(U(cur.approvedBy).name)}, ${fDT(cur.approvedAt)}`:''}${cur.conflict?` · wynik kontroli konfliktu: <b>${esc(cur.conflict)}</b>`:''}</p>
      ${stageChecklist(c,cur,f,canApproveStage)}
      ${cur.status==='approved'?'<div class="note info" style="margin-top:10px">Etap zatwierdzony — wpisy i załączniki są zablokowane. Zmiana tylko przez wniosek o korektę (decyduje Administrator).</div>':''}
      <div style="margin-top:14px">${entries.length?entries.map(e=>entryCard(e,c,cur)).join(''):'<div class="empty">Brak wpisów w tym etapie</div>'}</div>
      ${docs.length?`<h3 style="margin:14px 0 8px">Dokumenty etapu</h3>${docs.map(d=>`<span class="file">📎 ${esc(d.name)} · v${d.versions.length}</span>`).join('')}`:''}</div>
    <div class="card" style="margin-top:14px"><h3>Kto może usunąć lub zmienić wpis?</h3><div class="tw"><table><tr><th>Akcja</th><th>Aplikant / Pełnomocnik</th><th>Administrator</th></tr>
      <tr><td>Dodać wpis, dokument, zadanie</td><td class="st-done">TAK</td><td class="st-done">TAK</td></tr>
      <tr><td>Edytować własny wpis przed zatwierdzeniem</td><td class="st-done">TAK (zapis wersji)</td><td class="st-done">TAK</td></tr>
      <tr><td>Usunąć wpis po jego zapisaniu</td><td class="st-overdue">NIE</td><td class="st-done">TAK, z uzasadnieniem</td></tr>
      <tr><td>Zmienić / usunąć wpis po zatwierdzeniu etapu</td><td class="st-overdue">NIE — wniosek o korektę</td><td class="st-done">TAK, z uzasadnieniem</td></tr>
      <tr><td>Zmienić wpis w dzienniku audytu</td><td class="st-overdue">NIE</td><td class="st-overdue">NIE (nikt)</td></tr></table></div></div>
  </div></div>`;
};
function entryCard(e,c,stage){
  const locked=e.locked||stage.status==='approved',mine=e.performedBy===ME.id||e.author===ME.id,f=caseFlags(c);
  const pend=DB.corrections.find(k=>k.entryId===e.id&&k.status==='pending');
  const acts=[];
  if(!locked&&mine&&f.actionsChange)acts.push(`<button class="btn sm" onclick="entryModal('${c.id}','${stage.id}','${e.id}')">Edytuj (zapis wersji)</button>`);
  if(!locked&&(isAdmin()||f.approve))acts.push(`<button class="btn sm" onclick="approveEntry('${e.id}')">Zatwierdź wpis</button>`);
  if(locked&&!isAdmin()&&!pend&&f.actionsChange)acts.push(`<button class="btn sm" onclick="correctionModal('${e.id}')">Wniosek o korektę</button>`);
  if(locked&&isAdmin())acts.push(`<button class="btn sm" onclick="entryModal('${c.id}','${stage.id}','${e.id}',true)">Popraw (z uzasadnieniem)</button>`);
  if(isAdmin())acts.push(`<button class="btn sm del" onclick="deleteEntry('${e.id}')">Usuń</button>`);
  return `<div class="entry ${locked?'locked':'draft'}"><div class="eh"><div style="display:flex;gap:10px;align-items:center">${av(e.performedBy)}<div><b>${esc(e.title)}</b><br><small class="mut">${esc(U(e.performedBy).name)} · ${fD(e.performedOn)} · ${esc(e.type)}${e.kind?' / '+esc(e.kind):''}</small></div></div>
    <span class="badge ${locked?'b-good':'b-warn'}">${locked?'🔒 Zatwierdzone · zablokowane':'Roboczy · edytowalny'}</span></div>
    ${e.desc?`<p style="margin-top:8px;white-space:pre-wrap">${esc(e.desc)}</p>`:''}${(e.files||[]).map(x=>`<span class="file">📎 ${esc(x)}</span>`).join('')}
    ${e.next?`<div class="small" style="margin-top:6px">⏭ Kolejna czynność: <b>${fD(e.next)}</b> (w Terminach)</div>`:''}
    ${e.approvedBy?`<div class="small mut" style="margin-top:6px">Zatwierdził: ${esc(U(e.approvedBy).name)} · ${fDT(e.approvedAt)}</div>`:''}
    ${pend?`<div class="note" style="margin-top:8px">Wniosek o korektę czeka na decyzję Administratora: ${esc(pend.reason)}</div>`:''}
    ${e.versions?.length?`<details style="margin-top:8px"><summary class="small mut" style="cursor:pointer">Historia korekt (${e.versions.length})</summary>${e.versions.map(v=>`<div class="small" style="margin-top:6px;padding-left:10px;border-left:2px solid var(--line)">${fDT(v.at)} · ${esc(U(v.by).name)}${v.reason?` · <i>${esc(v.reason)}</i>`:''}<br><b>${esc(v.title)}</b> — ${esc(v.desc)}</div>`).join('')}</details>`:''}
    <div class="ea">${acts.join('')}</div></div>`;
}

/* --- Dokumenty z wersjami (§7) --- */
const ALLOWED_EXT=['pdf','doc','docx','odt','rtf','txt','xlsx','xls','ods','jpg','jpeg','png'],MAX_MB=25;

/* --- Zespół sprawy (§6) --- */
CTAB.zespol=c=>{
  const all=DB.members.filter(m=>m.caseId===c.id),act=teamOf(c),old=all.filter(m=>!act.includes(m));
  const flags=m=>[m.accessDocuments&&'dokumenty',m.accessActions&&'czynności',m.accessFinance&&'finanse'].filter(Boolean).join(', ')||'brak';
  return `<div class="grid g2" style="align-items:start"><div class="card"><h3>Zespół sprawy · ${esc(c.number)} ${isAdmin()?`<button class="btn sm pri" onclick="memberModal('${c.id}')">+ Dodaj osobę do sprawy</button>`:''}</h3>
    ${act.map(m=>`<div class="dl"><span>${av(m.userId,36)}</span><div class="what"><b>${esc(U(m.userId).name)}</b><small>${esc(MEMBER_ROLES[m.role])} · od ${fD(m.startDate)}${m.scope?' · '+esc(m.scope):''}</small><small>Dostęp: ${flags(m)}${m.canApprove?' · może zatwierdzać':''}</small></div>
      ${isAdmin()?`<div style="display:flex;gap:6px"><button class="btn sm" onclick="memberModal('${c.id}','${m.id}')">Zakres</button>${m.role!=='lead'?`<button class="btn sm del" onclick="revokeMember('${m.id}')">Odbierz dostęp</button>`:''}</div>`:''}</div>`).join('')}
    ${old.length?`<h3 style="margin:16px 0 6px" class="mut">Byli członkowie</h3>${old.map(m=>`<div class="small mut" style="padding:4px 0">${esc(U(m.userId).name)} · ${esc(MEMBER_ROLES[m.role])} · dostęp odebrał ${esc(U(m.revokedBy).name)} ${fDT(m.revokedAt)}</div>`).join('')}`:''}
    <div class="note" style="margin-top:14px">Przypisanie w CRM nie zastępuje formalnego umocowania procesowego. Zweryfikuj pełnomocnictwo przed występowaniem przed sądem.</div></div>
  <div class="card"><h3>Historia zmian zespołu</h3>${timeline(DB.history.filter(h=>h.caseId===c.id&&/zesp|dołącz|dostęp|zakres|Pełnomocnik prowadzący/i.test(h.text)).slice().reverse())}</div></div>`;
};

/* ===================== TERMINY (§5) ===================== */
let calMonth=null;
CTAB.terminy=c=>{
  const dls=DB.deadlines.filter(d=>d.caseId===c.id&&!d.deleted).sort((a,b)=>(a.status==='done')-(b.status==='done')||a.final.localeCompare(b.final));
  return `<div class="card"><h3>Terminy sprawy ${canChange('deadlines')?`<button class="btn sm pri" onclick="deadlineModal('${c.id}')">+ Dodaj termin</button>`:''}</h3>${dls.length?dls.map(d=>dlRow(d)+dlActions(d)).join(''):'<div class="empty">Brak terminów</div>'}</div>`;
};
function dlActions(d){
  if(d.status==='done')return `<div class="small mut" style="padding:0 0 10px 108px">✔ Wykonano ${fD(d.doneAt)} · ${esc(U(d.doneBy).name)} · dowód: 📎 ${esc(d.proof||'—')}</div>`;
  const a=[];
  if(d.type==='statutory'&&d.controller&&!d.controllerOk&&d.controller===ME.id&&canChange('deadlines'))a.push(`<button class="btn sm pri" onclick="confirmDl('${d.id}')">Potwierdzam poprawność daty</button>`);
  if(isAdmin()||canChange('deadlines')&&(can('deadlines_close')||d.responsible===ME.id&&d.type==='internal'))a.push(`<button class="btn sm" onclick="doneDl('${d.id}')">Wykonano</button>`);
  if(isAdmin()||d.responsible===ME.id&&canChange('deadlines'))a.push(`<button class="btn sm" onclick="changeDl('${d.id}')">Zmień datę</button>`);
  if(isAdmin())a.push(`<button class="btn sm del" onclick="delDl('${d.id}')">Usuń</button>`);
  return a.length?`<div style="display:flex;gap:6px;flex-wrap:wrap;padding:0 0 10px 108px">${a.join('')}${d.versions?.length?`<span class="small mut" style="align-self:center">zmiany daty: ${d.versions.length}</span>`:''}</div>`:'';
}
ROUTES.terminy=()=>{
  need(can('deadlines'),'Brak dostępu do terminów.');
  const t=today();calMonth=calMonth||new Date(t.getFullYear(),t.getMonth(),1);
  const cs=myCases(),dls=DB.deadlines.filter(d=>!d.deleted&&cs.some(c=>c.id===d.caseId));
  const open=dls.filter(d=>d.status!=='done').sort((a,b)=>a.final.localeCompare(b.final));
  const y=calMonth.getFullYear(),m=calMonth.getMonth(),first=new Date(y,m,1),start=addDays(first,-((first.getDay()+6)%7));
  const cells=Array.from({length:42},(_,i)=>addDays(start,i));const H=holidaySet(y);
  const mName=first.toLocaleDateString('pl-PL',{month:'long',year:'numeric'});
  return `<div class="ph"><div><h1>Terminy procesowe</h1><p>Kalkulator, kontrola drugiej osoby, przypomnienia T-14/7/3/1/0 i eskalacja po przekroczeniu.</p></div>
    <div style="display:flex;gap:8px"><button class="btn" onclick="exportIcs()">⬇ Eksport .ics</button>${canChange('deadlines')?'<button class="btn pri" onclick="deadlineModal()">+ Dodaj termin</button>':''}</div></div>
  <div class="grid" style="grid-template-columns:1.25fr 1fr;align-items:start">
  <div class="card"><h3><span style="text-transform:capitalize">${esc(mName)}</span><span><button class="btn sm" onclick="calMonth=new Date(${y},${m-1},1);rerender()">‹</button> <button class="btn sm" onclick="calMonth=null;rerender()">Dziś</button> <button class="btn sm" onclick="calMonth=new Date(${y},${m+1},1);rerender()">›</button></span></h3>
    <div class="cal">${['Pn','Wt','Śr','Cz','Pt','So','Nd'].map(d=>`<div class="dh">${d}</div>`).join('')}${cells.map(d=>{const di=iso(d),ev=dls.filter(x=>x.final===di),hol=holidaySet(d.getFullYear()).get(di);
      return `<div class="d ${d.getMonth()!==m?'out':''} ${di===iso(t)?'today':''} ${hol||d.getDay()===0?'hol':''}" title="${esc(hol||'')}"><b>${d.getDate()}</b>${hol?` <small class="mut">${esc(hol.split(' ')[0])}</small>`:''}${ev.map(x=>{const s=dlStatus(x),col={overdue:'var(--bad)',urgent:'var(--bad)',soon:'#d97706',open:'var(--info)',done:'var(--good)'}[s.k];return `<a class="ev" style="background:${col}" href="#/sprawa/${x.caseId}/terminy" title="${esc(x.title)}">${esc(x.time?x.time+' ':'')}${esc(x.title)}</a>`}).join('')}</div>`}).join('')}</div>
    <div class="chips" style="margin-top:10px"><span class="badge b-info">otwarty</span><span class="badge b-warn">zbliża się (≤7 dni)</span><span class="badge b-bad">pilny / przekroczony</span><span class="badge b-good">wykonany</span></div></div>
  <div class="card"><h3>Kalkulator terminu</h3>
    <div class="form"><label>Zdarzenie (np. doręczenie)<input class="f" type="date" id="kTrig" value="${iso(t)}"></label><label>Długość<input class="f" type="number" id="kLen" value="30" min="1"></label>
      <label>Jednostka<select class="f" id="kUnit"><option>dni</option><option>tygodnie</option><option>miesiące</option><option>lata</option></select></label></div>
    <div id="kOut" style="margin-top:12px"></div>
    <p class="hint">Dni liczone od dnia następnego po zdarzeniu. Koniec w sobotę lub dzień ustawowo wolny → następny dzień roboczy (art. 115 KC). Reguły liczenia zweryfikuje prawnik przed wdrożeniem.</p></div></div>
  <div class="card" style="margin-top:14px"><h3>Najbliższe terminy (${open.length})</h3>${open.length?open.map(d=>dlRow(d)+dlActions(d)).join(''):'<div class="empty">Brak otwartych terminów</div>'}</div>
  <div class="card" style="margin-top:14px"><h3>Harmonogram przypomnień i eskalacji</h3><div class="grid g3 small">
    <div><b>T-14 dni</b><br><span class="mut">odpowiedzialny</span></div><div><b>T-7 dni</b><br><span class="mut">+ kontroler (druga osoba)</span></div><div><b>T-3 dni</b><br><span class="mut">+ pełnomocnik prowadzący</span></div>
    <div><b>T-1 dzień</b><br><span class="mut">+ SMS (opcjonalnie)</span></div><div><b>Dzień terminu</b><br><span class="mut">8:00, wszyscy, priorytet pilne</span></div><div><b>Po terminie</b><br><span class="mut">codziennie do Administratora, aż do „wykonano”</span></div></div>
    <p class="hint">Powiadomień o terminach nie można wyciszyć. Każde przypomnienie generuje się dokładnie raz.</p></div>`;
};
ROUTES.terminy.after=()=>{const f=()=>{const r=computeDeadline($('#kTrig').value,+$('#kLen').value||0,$('#kUnit').value);$('#kOut').innerHTML=`<div class="small mut">${esc(r.formula)}</div><div style="font-size:1.35rem;font-weight:800;margin-top:4px">Termin upływa: ${fD(r.final)} <span class="mut" style="font-size:.9rem">(${DOW[parseD(r.final).getDay()]})</span></div><div class="small ${r.moved?'st-soon':'mut'}">${esc(r.why)}</div>`};['kTrig','kLen','kUnit'].forEach(i=>$('#'+i).oninput=f);f()};

/* ===================== POWIADOMIENIA (§10) ===================== */
let ntTab='all';
ROUTES.powiadomienia=()=>{
  need(ME.role!=='tech','Obsługa techniczna nie otrzymuje powiadomień o sprawach.');
  const all=DB.notifications.filter(n=>n.recipient===ME.id&&(!n.caseId||canCase(CASE(n.caseId)))); // po odebraniu dostępu starych nie można otworzyć
  const list=all.filter(n=>ntTab==='all'||(ntTab==='unread'&&!n.read)||(ntTab==='action'&&n.action&&!n.done));
  const icon={pilne:'!',wazne:'!',normalne:'i'},lab={pilne:'PILNE',wazne:'WAŻNE',normalne:'NORMALNE'};
  return `<div class="ph"><div><h1>Powiadomienia</h1><p>Odbiorcy wynikają z ról i przypisań do spraw.</p></div><button class="btn" onclick="markAllRead()">Oznacz wszystkie jako przeczytane</button></div>
  <div class="chips" style="margin-bottom:14px">${[['all',`Wszystkie (${all.length})`],['unread',`Do przeczytania (${all.filter(n=>!n.read).length})`],['action',`Wymagające działania (${all.filter(n=>n.action&&!n.done).length})`]].map(([k,l])=>`<span class="chip ${ntTab===k?'on':''}" onclick="ntTab='${k}';rerender()">${l}</span>`).join('')}</div>
  <div class="grid" style="grid-template-columns:1.4fr 1fr;align-items:start"><div>${list.length?list.map(n=>`<div class="nt ${n.read?'':'unread'}" onclick="openNt('${n.id}')"><span class="ic ${n.priority}">${icon[n.priority]}</span><div style="flex:1;min-width:0"><b>${esc(n.title)}</b><div class="small mut">${esc(n.body)} · ${fDT(n.created)}</div></div><div style="text-align:right"><span class="badge ${n.priority==='pilne'?'b-bad':n.priority==='wazne'?'b-warn':'b-info'}">${n.action&&!n.done?'WYMAGA DZIAŁANIA':lab[n.priority]}</span></div></div>`).join(''):'<div class="empty">Brak powiadomień</div>'}</div>
  <div class="card"><h3>Zdarzenia i odbiorcy</h3><div class="small">${[['Nowa sprawa','Administrator + zespół sprawy'],['Przydzielenie / zmiana zespołu','Osoby, których dotyczy'],['Nowy termin','Odpowiedzialny + kontroler'],['Zbliżający się termin','Właściciel + kontroler + pełnomocnik'],['Przekroczenie terminu','Właściciel + eskalacja do Administratora'],['Dodanie dokumentu','Zespół sprawy'],['Wniosek o korektę','Administrator'],['Nowa wpłata klienta','Administrator + uprawnieni do finansów'],['Zakończenie sprawy','Pełnomocnik prowadzący + Administrator']].map(([a,b])=>`<div style="display:flex;justify-content:space-between;gap:10px;padding:6px 0;border-bottom:1px solid var(--line)"><span>${a}</span><span class="mut" style="text-align:right">${b}</span></div>`).join('')}</div>
    <p class="hint">Kanały: w CRM (zawsze), e-mail (sam link, bez treści akt), SMS (terminy pilne, opcjonalnie).</p></div></div>`;
};

/* ===================== ZESPÓŁ ===================== */
ROUTES.zespol=()=>{
  need(ME.role!=='tech','Brak dostępu.');
  return `<div class="ph"><div><h1>Zespół kancelarii</h1><p>Role, przypisania i obciążenie</p></div>${isAdmin()?'<a class="btn pri" href="#/ustawienia/uzytkownicy">Uprawnienia →</a>':''}</div>
  <div class="grid g3">${DB.users.filter(u=>u.active!==false).map(u=>{const cs=DB.cases.filter(c=>c.status==='open'&&DB.members.some(m=>m.caseId===c.id&&m.userId===u.id&&!m.revokedAt)),dl=DB.deadlines.filter(d=>d.responsible===u.id&&d.status!=='done'&&!d.deleted);
    return `<div class="card"><div style="display:flex;gap:12px;align-items:center">${av(u.id,44)}<div><b>${esc(u.name)}</b><div class="small mut">${esc(ROLES[u.role])}</div></div></div>
      <div class="grid g2" style="margin-top:12px"><div><span class="mut small">Sprawy w toku</span><div style="font-size:1.4rem;font-weight:800">${u.role==='admin'?'wszystkie':cs.length}</div></div><div><span class="mut small">Otwarte terminy</span><div style="font-size:1.4rem;font-weight:800">${dl.length}</div></div></div>
      ${isAdmin()||u.id===ME.id?`<div class="small mut" style="margin-top:8px">${esc(u.email)}</div>`:''}</div>`}).join('')}</div>`;
};

/* ===================== FINANSE (§8) ===================== */
CTAB.finanse=c=>{
  const pays=DB.payments.filter(p=>p.caseId===c.id),fee=DB.fees.find(f=>f.caseId===c.id&&f.userId===ME.id);
  const showPays=isAdmin()||can('initial_fee');
  return `<div class="grid g2" style="align-items:start">
    ${showPays?`<div class="card"><h3>Wpływy w sprawie ${isAdmin()?`<button class="btn sm pri" onclick="paymentModal('${c.id}')">+ Wpływ</button>`:''}</h3>${pays.length?pays.map(p=>`<div class="dl"><div class="when">${fD(p.receivedOn)}</div><div class="what"><b>${money(p.amount)}</b><small>${esc(p.title)} · ${esc(p.payer)}</small></div>${isAdmin()?`<a class="btn sm" href="#/finanse/${p.id}">Podział →</a>`:''}</div>`).join(''):'<div class="empty">Brak wpływów</div>'}
      <p class="hint">Opłata wstępna: ${money(c.initialFee)} · success fee: ${c.successFee}%</p></div>`:''}
    ${fee&&can('attorney_fee')?ownFeeCard(fee):''}
    ${!isAdmin()&&!fee?'<div class="card mut">Nie jesteś odbiorcą wynagrodzenia w tej sprawie.</div>':''}</div>`;
};
function ownFeeCard(f){
  const c=CASE(f.caseId),mine=DB.allocations.filter(a=>a.type==='attorney'&&a.recipient===ME.id&&a.caseId===f.caseId);
  return `<div class="card"><h3>Moje wynagrodzenie · ${esc(c.number)}</h3><dl class="kv"><dt>Podstawowe</dt><dd>${money(mine.reduce((s,a)=>s+a.amount,0))}</dd>
    ${can('success_fee')?`<dt>Success fee</dt><dd>${f.sfType==='percent'?f.sfValue+' %':money(f.sfValue)} <span class="badge ${f.sfStatus==='spełniony'?'b-good':'b-warn'}">warunek ${esc(f.sfStatus)}</span></dd><dt>Podstawa</dt><dd>${esc(f.sfBasis||'—')}</dd><dt>Warunek</dt><dd>${esc(f.sfCondition||'—')}</dd>`:''}</dl>
    ${mine.map(a=>`<div class="dl"><div class="when">${fD(a.date)}</div><div class="what">${money(a.amount)}<small>${esc(a.basis)}</small></div><span class="badge ${a.status==='paid'?'b-good':a.status==='due'?'b-warn':'b-info'}">${ALLOC_ST[a.status]}</span></div>`).join('')}
    <p class="hint">Kwota success fee pojawia się po spełnieniu warunku. Nie widzisz podziału kancelarii (handlowiec, marketing, środki spółki).</p></div>`;
}
ROUTES.finanse=(pid)=>{
  need(isAdmin()||can('attorney_fee')||can('initial_fee'),'Aplikant nie ma dostępu do finansów (403).');
  if(!isAdmin()){
    // Pełnomocnik / uprawnieni: tylko własne pozycje i wpłaty ze spraw z dostępem
    const fees=DB.fees.filter(f=>f.userId===ME.id&&canCase(CASE(f.caseId)));
    const mine=DB.allocations.filter(a=>a.type==='attorney'&&a.recipient===ME.id);
    const sum=k=>mine.filter(a=>a.status===k).reduce((s,a)=>s+a.amount,0);
    const pays=can('initial_fee')?DB.payments.filter(p=>{const c=CASE(p.caseId);return canCase(c)&&caseFlags(c).finance}):[];
    return `<div class="ph"><div><h1>Moje rozliczenia</h1><p>Widzisz wyłącznie pozycje, w których jesteś odbiorcą.</p></div></div>
      ${can('attorney_fee')?`<div class="grid g4" style="margin-bottom:14px">${Object.entries(ALLOC_ST).map(([k,l])=>`<div class="tile"><span style="text-transform:capitalize">${l}</span><b>${money(sum(k))}</b></div>`).join('')}</div>
      <div class="grid g2">${fees.map(ownFeeCard).join('')||'<div class="empty">Brak rozliczeń</div>'}</div>`:''}
      ${pays.length?`<div class="card" style="margin-top:14px"><h3>Wpłaty klientów (uprawnienie: opłata wstępna)</h3>${pays.map(p=>`<div class="dl"><div class="when">${fD(p.receivedOn)}</div><div class="what"><b>${money(p.amount)}</b><small>${esc(CASE(p.caseId).number)} · ${esc(p.title)}</small></div></div>`).join('')}</div>`:''}`;
  }
  if(pid)return paymentDetail(pid);
  const pays=[...DB.payments].sort((a,b)=>b.receivedOn.localeCompare(a.receivedOn));
  const total=pays.reduce((s,p)=>s+p.amount,0),unbal=pays.filter(p=>Math.abs(balance(p))>.004);
  const byType=Object.keys(ALLOC_TYPES).map(k=>[k,DB.allocations.filter(a=>a.type===k).reduce((s,a)=>s+a.amount,0)]);
  return `<div class="ph"><div><h1>Finanse kancelarii</h1><p>Wpływ do kancelarii → podział → wynagrodzenie pełnomocnika → wypłata</p></div><button class="btn pri" onclick="paymentModal()">+ Wpływ</button></div>
  <div class="grid g4" style="margin-bottom:14px"><div class="tile"><span>Wpływy łącznie</span><b>${money(total)}</b></div><div class="tile"><span>Do wypłaty pełnomocnikom</span><b>${money(DB.allocations.filter(a=>a.type==='attorney'&&a.status==='due').reduce((s,a)=>s+a.amount,0))}</b></div>
    <div class="tile"><span>Wpływy z niepełnym podziałem</span><b class="${unbal.length?'st-overdue':''}">${unbal.length}</b></div><div class="tile"><span>Alokacja spółki</span><b>${money(byType.find(x=>x[0]==='company')[1])}</b><small class="mut">nie jest to zysk (VAT, koszty)</small></div></div>
  <div class="card"><h3>Wpływy</h3><div class="tw"><table><tr><th>Data</th><th>Sprawa</th><th>Tytuł</th><th>Kwota</th><th>Podział</th><th>Bilans</th></tr>${pays.map(p=>{const b=balance(p),al=DB.allocations.filter(a=>a.paymentId===p.id);return `<tr class="click" onclick="location.hash='#/finanse/${p.id}'"><td>${fD(p.receivedOn)}</td><td>${catBadge(CASE(p.caseId).category)} ${esc(CASE(p.caseId).number)}</td><td>${esc(p.title)}</td><td><b>${money(p.amount)}</b></td>
    <td style="min-width:160px"><div class="bar">${al.map(a=>`<i style="width:${a.amount/p.amount*100}%;background:${allocColor(a.type)}" title="${esc(ALLOC_TYPES[a.type])}: ${money(a.amount)}"></i>`).join('')}</div></td><td><span class="badge ${Math.abs(b)<.005?'b-good':'b-bad'}">${Math.abs(b)<.005?'Bilans 0 zł':'brakuje '+money(b)}</span></td></tr>`}).join('')}</table></div></div>
  <div class="note" style="margin-top:14px">Do ustalenia poza systemem: zgodność modelu podziału (handlowiec, marketing) z przepisami o wykonywaniu zawodu — sprawdzić z prawnikiem.</div>`;
};
const allocColor=t=>({sales:'#f59e0b',marketing:'#ec4899',attorney:'#7c5cff',company:'#2fd6a0',other:'#94a3b8'}[t]);
const balance=p=>Math.round((p.amount-DB.allocations.filter(a=>a.paymentId===p.id).reduce((s,a)=>s+a.amount,0))*100)/100;
function paymentDetail(pid){
  const p=DB.payments.find(x=>x.id===pid);need(p,'Nie znaleziono wpływu.');const c=CASE(p.caseId),al=DB.allocations.filter(a=>a.paymentId===p.id),b=balance(p);
  const recip=a=>a.type==='attorney'?esc(U(a.recipient).name):esc(a.recipient||'—');
  return `<a href="#/finanse" class="mut small">← Finanse</a><div class="ph" style="margin-top:8px"><div><h1>Wpływ ${money(p.amount)}</h1><p>${esc(c.number)} · ${esc(p.title)} · ${fD(p.receivedOn)} · ${esc(p.payer)}</p></div>
    <span class="bal ${Math.abs(b)<.005?'b-good':'b-bad'}">${Math.abs(b)<.005?'Bilans 0 zł':'Do rozdzielenia: '+money(b)}</span></div>
  <div class="grid" style="grid-template-columns:1.5fr 1fr;align-items:start"><div class="card"><h3>Podział środków <button class="btn sm pri" onclick="allocModal('${p.id}')">+ Pozycja</button></h3>
    ${al.length?`<div class="tw"><table><tr><th>Odbiorca</th><th>Kategoria</th><th>Kwota</th><th>%</th><th>Status</th><th></th></tr>${al.map(a=>`<tr><td><span class="dotc" style="background:${allocColor(a.type)}"></span> ${recip(a)}</td><td class="small">${esc(ALLOC_TYPES[a.type])}</td><td><b>${money(a.amount)}</b></td><td>${Math.round(a.amount/p.amount*100)}%</td>
      <td><select class="f" style="width:auto" onchange="allocStatus('${a.id}',this.value)">${Object.entries(ALLOC_ST).map(([k,l])=>`<option value="${k}" ${a.status===k?'selected':''}>${l}</option>`).join('')}</select></td><td><button class="btn sm" onclick="allocModal('${p.id}','${a.id}')">Zmień</button>${a.history?.length?` <span class="small mut">v${a.version}</span>`:''}</td></tr>`).join('')}</table></div>`:'<div class="empty">Brak podziału</div>'}
    <div class="bar" style="height:14px;margin-top:12px">${al.map(a=>`<i style="width:${a.amount/p.amount*100}%;background:${allocColor(a.type)}"></i>`).join('')}</div>
    <p class="hint">Suma alokacji musi równać się kwocie wpływu — niezgodny podział nie może dostać statusu „zatwierdzone”. Plan ≠ przelew: „wypłacone” to osobne zdarzenie z datą.</p></div>
  <div class="card"><h3>Historia zmian podziału</h3>${al.flatMap(a=>(a.history||[]).map(h=>({...h,a}))).sort((x,y)=>y.at.localeCompare(x.at)).map(h=>`<div class="tl"><time>${fDT(h.at)}</time><div><b>${esc(U(h.by).name)}</b> · ${esc(ALLOC_TYPES[h.a.type])}: <s>${money(h.from)}</s> → ${money(h.to)}<div class="small mut">${esc(h.reason)}</div></div></div>`).join('')||'<div class="empty">Brak zmian</div>'}
    <p class="hint">Edycja zatwierdzonego podziału tworzy nową wersję: data, autor, uzasadnienie, poprzednia wartość.</p></div></div>`;
}

/* ===================== RAPORTY (§11) ===================== */
let rep=null;
/* agregacje liczy baza (report_summary, migracja 006), wynik pamiętany 5 min (§11) */
const REPC={},REP_TTL=300000;
const repKey=()=>JSON.stringify([rep.from,rep.to,rep.cat||null,rep.att||null,rep.st||null]);
const repCached=()=>{const c=REPC[repKey()];return c&&Date.now()-c.t<REP_TTL?c:null};
async function repFetch(){const k=repKey();const r=await sb.rpc('report_summary',{p_from:rep.from,p_to:rep.to,p_cat:rep.cat||null,p_att:rep.att||null,p_status:rep.st||null});if(r.error)throw r.error;REPC[k]={t:Date.now(),d:r.data};return r.data}
ROUTES.raporty=()=>{
  need(can('reports'),'Brak dostępu do raportów.');
  const t=today();rep=rep||{from:iso(new Date(t.getFullYear(),t.getMonth(),1)),to:iso(new Date(t.getFullYear(),t.getMonth()+1,0)),cat:'',att:''};
  const inR=d=>d&&d>=rep.from&&d<=rep.to;
  const C=repCached(),S=C?.d,v=x=>S?x:'…';
  const st=k=>v(S?.by_status?.[k]||0),closedIn=v(S?.closed_in_range),over=S?.deadlines_over||0;
  const showFin=isAdmin()||can('initial_fee');
  const cats=[...DB.categories].sort((a,b)=>a.order-b.order),byCat=cats.map(c=>[c,S?.by_category?.[c.code]||0]),mx=Math.max(1,...byCat.map(x=>x[1]));
  const W=560,Hh=190,bw=W/cats.length;
  return `<div class="ph"><div><h1>Raporty i analizy</h1><p>${isAdmin()?'Całość kancelarii':ME.role==='att'?'Twoje sprawy i Twoje rozliczenia':'Raporty operacyjne wg uprawnień'}</p></div><span class="noprint" style="display:flex;gap:8px"><button class="btn" onclick="exportCsv()">⬇ CSV</button><button class="btn" onclick="exportXlsx()">⬇ XLSX</button><button class="btn" onclick="exportPdf()">⬇ PDF</button></span></div>
  <div class="toolbar"><label class="fl">Od<input class="f" type="date" value="${rep.from}" onchange="rep.from=this.value;rerender()"></label><label class="fl">Do<input class="f" type="date" value="${rep.to}" onchange="rep.to=this.value;rerender()"></label>
    <label class="fl">Kategoria<select class="f" onchange="rep.cat=this.value;rerender()"><option value="">wszystkie</option>${cats.map(c=>`<option ${rep.cat===c.code?'selected':''}>${c.code}</option>`).join('')}</select></label>
    <label class="fl">Status<select class="f" onchange="rep.st=this.value;rerender()"><option value="">wszystkie</option>${Object.entries(CASE_STATUS).map(([k,l])=>`<option value="${k}" ${rep.st===k?'selected':''}>${l}</option>`).join('')}</select></label>
    ${isAdmin()?`<label class="fl">Pełnomocnik<select class="f" onchange="rep.att=this.value;rerender()"><option value="">wszyscy</option>${DB.users.filter(u=>u.role==='att').map(u=>`<option value="${u.id}" ${rep.att===u.id?'selected':''}>${esc(u.name)}</option>`).join('')}</select></label>`:''}</div>
  <div class="grid g4" style="margin-bottom:14px"><div class="tile"><span>Liczba spraw</span><b>${v(S?.cases)}</b></div><div class="tile"><span>Zakończone w okresie</span><b>${closedIn}</b></div>
    <div class="tile"><span>Wpłaty klientów</span><b>${showFin?(S?money(+S.payments):'…'):'—'}</b>${showFin?'':'<small class="mut">brak uprawnienia</small>'}</div><div class="tile"><span>Terminy przekroczone</span><b class="${over?'st-overdue':''}">${v(over)}</b></div></div>
  <div class="grid" style="grid-template-columns:1.5fr 1fr">
    <div class="card"><h3>Sprawy według kategorii</h3><svg class="svgchart" viewBox="0 0 ${W} ${Hh+30}" style="width:100%;height:auto">${byCat.map(([c,n],i)=>{const h=n/mx*(Hh-24);return `<rect x="${i*bw+bw*.18}" y="${Hh-h}" width="${bw*.64}" height="${h}" rx="5" fill="${c.color}"><title>${c.code}: ${n}</title></rect><text x="${i*bw+bw/2}" y="${Hh-h-6}" text-anchor="middle" style="fill:var(--txt);font-weight:700">${n}</text><text x="${i*bw+bw/2}" y="${Hh+18}" text-anchor="middle">${c.code}</text>`}).join('')}</svg></div>
    <div class="card"><h3>Status spraw</h3>${Object.entries(CASE_STATUS).map(([k,l])=>`<div style="display:flex;justify-content:space-between;padding:7px 0;border-bottom:1px solid var(--line)"><span>${l}</span><b>${st(k)}</b></div>`).join('')}
      <h3 style="margin-top:16px">Terminy w okresie</h3><p>${v(S?.deadlines)} łącznie · <span class="st-done">${v(S?.deadlines_ok)} w terminie</span> · <span class="st-overdue">${v(over)} przekroczone</span> · ${v(S?.deadlines_open)} otwarte</p>
      <p class="hint">${isAdmin()?'Raport finansowy kancelarii (alokacje): w module Finanse.':'Raport finansowy kancelarii: tylko Administrator.'}</p>
      <p class="hint" id="repAt">${C?`Policzone w bazie o ${new Date(C.t).toLocaleTimeString('pl-PL',{hour:'2-digit',minute:'2-digit'})} · wynik pamiętany 5 min`:'Liczenie w bazie…'}</p></div></div>${ME.role==='app'?ownReport(inR):''}`;
};

ROUTES.raporty.after=()=>{if(!repCached())repFetch().then(()=>{if(location.hash.startsWith('#/raporty'))rerender()}).catch(e=>{const h=$('#repAt');if(h)h.textContent='Błąd raportu: '+errMsg(e)})};

/* ===================== ANALIZA (kalkulatory na danych sprawy) ===================== */
let CALCS=null;
CTAB.analiza=c=>{
  const l=c.leadData;
  return `${l?`<div class="card" style="margin-bottom:14px"><h3>Wynik kalkulatora ze zgłoszenia klienta</h3><div class="grid g2"><div><div class="mut small">${esc(l.name)}</div>${l.outputs.map(o=>`<div class="sub" style="display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid var(--line)"><span>${esc(o.label)}</span><b>${(+o.value).toLocaleString('pl-PL')} ${esc(o.unit||'')}</b></div>`).join('')}</div>
    <div><div class="mut small">Dane wpisane przez klienta</div>${l.inputs.map(i=>`<div class="small">${esc(i.label)}: <b>${(+i.value).toLocaleString('pl-PL')} ${esc(i.unit||'')}</b></div>`).join('')}</div></div></div>`:''}
  <div class="card"><h3>Kalkulatory <span class="mut small">te same wzory co na stronie — zespół może przeliczyć na danych z umowy</span></h3><div id="calcArea"><div class="empty">Wczytywanie kalkulatorów…</div></div></div>`;
};
async function loadCalcs(c){
  try{if(!CALCS){const d=await siteContent();CALCS=d.calculators}}catch(e){$('#calcArea').innerHTML='<div class="empty">Nie udało się wczytać kalkulatorów strony.</div>';return}
  const pref=CALCS.find(x=>x.crmCategory===c.category)||CALCS[0];
  $('#calcArea').innerHTML=`<div class="toolbar"><select class="f" id="caSel">${CALCS.map(x=>`<option value="${x.id}" ${x.id===pref.id?'selected':''}>${esc(x.icon||'')} ${esc(x.name)}</option>`).join('')}</select></div><div id="caBox"></div>`;
  const draw=()=>{const k=CALCS.find(x=>x.id===$('#caSel').value),pre=c.leadData&&k.name===c.leadData.name?Object.fromEntries(c.leadData.inputs.map(i=>[i.label,i.value])):{};
    $('#caBox').innerHTML=`<div class="calcbox"><div class="form">${k.inputs.map(i=>`<label>${esc(i.label)} (${esc(i.unit||'')})<input class="f" type="number" step="any" data-k="${esc(i.key)}" value="${pre[i.label]??i.default}"></label>`).join('')}</div><div class="card res" id="caRes" style="background:var(--bg2)"></div></div>${k.note?`<p class="hint">${window.PRAWO?PRAWO.linkify(esc(k.note)):esc(k.note)}</p>`:''}
      ${caseFlags(c).actionsChange&&c.status==='open'?'<button class="btn pri" id="caSave" style="margin-top:12px">Zapisz wynik jako czynność „analiza”</button>':''}`;
    const run=()=>{const vals=Object.fromEntries($$('#caBox [data-k]').map(i=>[i.dataset.k,parseFloat(i.value)||0])),scope={...(window.PRAWO?PRAWO.odsScope():{}),...vals};
      const out=k.outputs.map(o=>{let v=NaN;try{v=Number(new Function(...Object.keys(scope),'with(Math){return ('+o.formula+')}')(...Object.values(scope)))}catch(e){}scope[o.key]=v;return{...o,v}});
      const main=out.find(o=>o.main)||out[0],f=(v,d)=>Number.isFinite(v)?v.toLocaleString('pl-PL',{minimumFractionDigits:d||0,maximumFractionDigits:d||0}):'—';
      const OL=x=>window.PRAWO?PRAWO.odsLabel(x):x;$('#caRes').innerHTML=`<span class="mut">${esc(OL(main.label))}</span><div class="main">${f(main.v,main.decimals)} ${esc(main.unit||'')}</div>${out.filter(o=>o!==main).map(o=>`<div class="sub"><span>${esc(OL(o.label))}</span><b>${f(o.v,o.decimals)} ${esc(o.unit||'')}</b></div>`).join('')}`;
      return{vals,out,main,f}};
    $$('#caBox [data-k]').forEach(i=>i.oninput=run);run();
    const sv=$('#caSave');if(sv)sv.onclick=()=>{const r=run(),st=DB.stages.find(s=>s.caseId===c.id&&s.status==='open');if(!st)return toast('Brak otwartego etapu',true);
      const desc=`${window.PRAWO?PRAWO.odsLabel(r.main.label):r.main.label}: ${r.f(r.main.v,r.main.decimals)} ${r.main.unit||''}\n`+k.inputs.map(i=>`${i.label}: ${r.vals[i.key]} ${i.unit||''}`).join('\n');
      actSafe(async()=>chk(await sb.from('case_entries').insert({case_id:c.id,stage_id:st.id,type:'czynność',kind:'analiza',title:`Kalkulacja: ${k.name}`,description:desc,performed_on:iso(today())})),`Zapisano w etapie „${st.name}”`)}};
  $('#caSel').onchange=draw;draw();
}

/* ===================== USTAWIENIA ===================== */
const SET_TABS=[['kategorie','Kategorie',()=>isAdmin()],['procesy','Procesy spraw',()=>isAdmin()],['uzytkownicy','Użytkownicy i uprawnienia',()=>can('users')],['swieta','Święta',()=>isAdmin()],['system','System',()=>can('config')],['audyt','Dziennik audytu',()=>can('audit')],['konto','Moje konto',()=>true]];
ROUTES.ustawienia=sub=>{
  const ord=SET_GROUPS.flatMap(g=>g.k),tabs=SET_TABS.filter(t=>t[2]()).sort((a,b)=>(ord.indexOf(a[0])+99*(ord.indexOf(a[0])<0))-(ord.indexOf(b[0])+99*(ord.indexOf(b[0])<0)));sub=sub||tabs[0][0];
  const t=SET_TABS.find(x=>x[0]===sub);need(t&&t[2](),'Ta część ustawień wymaga uprawnień Administratora.');
  return `<div class="ph"><div><h1>Ustawienia</h1></div></div>${groupTabs(tabs,SET_GROUPS,sub,k=>'#/ustawienia/'+k)}${SET[sub]()}`;
};
const SET={};
/* --- Kategorie (§1) --- */
SET.kategorie=()=>{
  const cats=[...DB.categories].sort((a,b)=>a.order-b.order);
  return `<div class="card"><h3>Kategorie spraw <button class="btn sm pri" onclick="catModal()">+ Kategoria</button></h3><div class="tw"><table><tr><th>#</th><th>Kolor</th><th>Kod</th><th>Nazwa</th><th>Szablon procesu</th><th>Spraw</th><th>Status</th><th></th></tr>
  ${cats.map((c,i)=>{const n=DB.cases.filter(x=>x.category===c.code).length;return `<tr style="${c.active?'':'opacity:.5'}"><td>${c.order}</td><td><span class="dotc" style="background:${c.color};width:18px;height:18px"></span></td><td><b>${esc(c.code)}</b></td><td>${esc(c.name)}${c.currency?' <span class="badge">+ waluta</span>':''}</td><td>${c.template==='rst'?'Restrukturyzacja':'Standardowy (10 etapów)'}</td><td>${n}</td><td>${c.active?'<span class="badge b-good">aktywna</span>':'<span class="badge">nieaktywna</span>'}</td>
    <td style="white-space:nowrap"><button class="btn sm" ${i===0?'disabled':''} onclick="moveCat('${c.code}',-1)">↑</button> <button class="btn sm" ${i===cats.length-1?'disabled':''} onclick="moveCat('${c.code}',1)">↓</button> <button class="btn sm" onclick="catModal('${c.code}')">Edytuj</button> <button class="btn sm" onclick="toggleCat('${c.code}')">${c.active?'Dezaktywuj':'Aktywuj'}</button></td></tr>`}).join('')}</table></div>
  <p class="hint">Kategorii z istniejącymi sprawami nie usuwa się — dezaktywowana znika z formularza nowej sprawy. Numeracja: KOD-ROK-NNNN, osobny licznik dla kodu i roku.</p></div>
  <div class="grid g2" style="margin-top:14px;align-items:start"><div class="card"><h3>Waluty (kategoria FX)</h3><div class="chips">${DB.currencies.map(x=>`<span class="chip">${esc(x)} <a onclick="DB.currencies=DB.currencies.filter(y=>y!=='${esc(x)}');save();rerender()" style="cursor:pointer;color:var(--bad)">✕</a></span>`).join('')}</div>
    <form onsubmit="event.preventDefault();const v=this.c.value.trim().toUpperCase();if(v&&!DB.currencies.includes(v)){DB.currencies.push(v);audit('konfiguracja.waluta',v,'dodano');save();rerender()}" style="display:flex;gap:8px;margin-top:12px"><input class="f" name="c" placeholder="np. CZK" maxlength="8"><button class="btn">Dodaj</button></form>
    <p class="hint">Jedna kategoria + pole „waluta” — bez osobnego procesu dla każdej waluty.</p></div>
</div>`;
};

/* --- Użytkownicy i uprawnienia (§9) --- */
let selUser=null;
SET.uzytkownicy=()=>{
  const users=DB.users;selUser=selUser&&U(selUser).id?selUser:users.find(u=>u.role==='app')?.id;
  const u=U(selUser),ov=DB.overrides[u.id]||{};
  const mark=v=>v===2?'<span class="m-full">●</span>':v===1?'<span class="m-lim">◐</span>':'<span class="m-none">—</span>';
  return `<div class="card" style="margin-bottom:14px"><h3>Role i uprawnienia (domyślne)</h3><div class="tw"><table class="mx"><tr><th>Funkcja</th>${Object.values(ROLES).map(r=>`<th>${r}</th>`).join('')}</tr>
    ${PERMS.map(([k,l])=>`<tr><td>${l}</td>${Object.keys(ROLES).map(r=>`<td>${mark(ROLE_DEF[r][k]||0)}</td>`).join('')}</tr>`).join('')}</table></div>
    <p class="hint"><span class="m-full">●</span> pełny dostęp · <span class="m-lim">◐</span> zakres ograniczony: przypisane sprawy / własne dane / wg uprawnienia · <span class="m-none">—</span> brak dostępu. Dostęp końcowy = rola + nadania + przypisanie do sprawy.</p></div>
  <div class="grid" style="grid-template-columns:300px 1fr;align-items:start">
    <div class="card"><h3>Użytkownicy <button class="btn sm pri" onclick="userModal()">+ Dodaj</button></h3>${users.map(x=>`<div class="stg ${x.id===u.id?'on':''}" onclick="selUser='${x.id}';rerender()" style="${x.active===false?'opacity:.5':''}">${av(x.id)}<div><b style="font-size:.88rem">${esc(x.name)}</b><br><small class="mut">${esc(ROLES[x.role])}${x.active===false?' · nieaktywny':''}</small></div></div>`).join('')}</div>
    <div class="card"><h3><span style="display:flex;gap:10px;align-items:center">${av(u.id,36)} Nadawanie uprawnień · ${esc(u.name)}</span><span><button class="btn sm" onclick="userModal('${u.id}')">Rola / konto</button></span></h3>
      <form id="permForm"><div class="tw"><table><tr><th>Uprawnienie</th><th>Z roli (${esc(ROLES[u.role])})</th><th>Nadanie indywidualne</th><th>Ważne do</th></tr>
      ${PERMS.map(([k,l])=>{const o=ov[k],rv=ROLE_DEF[u.role]?.[k]||0,exp=o&&o.until&&o.until<iso(today());return `<tr><td>${l}</td><td>${mark(rv)}</td>
        <td><select class="f" name="p_${k}" style="width:auto"><option value="">wg roli</option><option value="2" ${o?.value===2?'selected':''}>nadaj — pełny</option><option value="1" ${o?.value===1?'selected':''}>nadaj — ograniczony</option><option value="0" ${o&&o.value===0?'selected':''}>odbierz</option></select>${exp?' <span class="badge b-bad">wygasło</span>':''}</td>
        <td><input class="f" type="date" name="u_${k}" value="${o?.until||''}" style="width:auto"></td></tr>`}).join('')}</table></div>
      <label class="fl" style="margin-top:12px">Uzasadnienie (wymagane przy każdej zmianie)<textarea class="f" name="reason" placeholder="np. Aplikantka przygotowuje rozliczenie sprawy SKD-2026-0001"></textarea></label>
      <div class="mfoot"><button class="btn pri">Zapisz uprawnienia</button></div></form>
      <p class="hint">Zmiana działa od razu (od następnego żądania) i trafia do audytu: kto, komu, co, kiedy, dlaczego. Puste „Ważne do” = bezterminowo. Zmiana uprawnień Administratora wymaga hasła i 2FA.</p></div></div>`;
};
ROUTES.ustawienia.after=sub=>{
  const f=$('#permForm');if(f)f.onsubmit=e=>{e.preventDefault();
    const u=U(selUser),v=Object.fromEntries(new FormData(f)),ch=[];DB.overrides[u.id]=DB.overrides[u.id]||{};const ov=DB.overrides[u.id];
    PERMS.forEach(([k])=>{const nv=v['p_'+k]===''?null:+v['p_'+k],until=v['u_'+k]||null,o=ov[k];
      if(nv===null&&o){delete ov[k];ch.push(`${PERM_NAME[k]}: wg roli`)}
      else if(nv!==null&&(!o||o.value!==nv||(o.until||null)!==until)){ov[k]={value:nv,until,by:ME.id,at:nowISO()};ch.push(`${PERM_NAME[k]}: ${nv===0?'odebrano':nv===2?'nadano (pełny)':'nadano (ograniczony)'}${until?' do '+fD(until):' bezterminowo'}`)}});
    if(!ch.length)return toast('Brak zmian');
    if((v.reason||'').trim().length<5)return toast('Podaj uzasadnienie zmiany',true);
    const fin=()=>{ch.forEach(x=>audit('uprawnienia.zmiana',u.name,`${x} · ${v.reason.trim()}`));notify('perm.change',null,'Zmieniono Twoje uprawnienia',ch.join('; '),[u.id]);save();rerender();toast(`Zapisano ${ch.length} zmian — działa od razu`)};
    if(u.role==='admin')modal('Potwierdź hasłem i 2FA',`<div class="form"><label>Hasło<input class="f" type="password" name="pw" required></label><label>Kod 2FA<input class="f" name="code" ${MFA_ON?'required':'disabled placeholder="2FA wyłączone"'} pattern="\\d{6}" placeholder="6 cyfr"></label></div><p class="hint">Prototyp: dowolne hasło i 6 cyfr.</p>`,{ok:'Potwierdź',onOk:fin});else fin();
  };
};

/* --- Święta --- */
SET.swieta=()=>{
  const y=today().getFullYear(),H=[...holidaySet(y)].sort();
  return `<div class="grid g2" style="align-items:start"><div class="card"><h3>Dni ustawowo wolne ${y}</h3>${H.map(([d,n])=>`<div style="display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid var(--line)"><span>${fD(d)} · ${DOW[parseD(d).getDay()]}</span><span class="mut">${esc(n)}</span></div>`).join('')}</div>
  <div class="card"><h3>Edycja listy</h3>${DB.holidays.map((h,i)=>`<div style="display:flex;gap:8px;align-items:center;margin-bottom:6px"><span style="width:90px">${h.fixed?esc(h.date.split('-').reverse().join('.')):fD(h.date)}</span><span style="flex:1">${esc(h.name)} ${h.fixed?'<span class="badge">co roku</span>':''}</span><button class="btn sm del" onclick="DB.holidays.splice(${i},1);audit('konfiguracja.swieta','${esc(h.name)}','usunięto');save();rerender()">✕</button></div>`).join('')}
    <form onsubmit="event.preventDefault();const f=this;DB.holidays.push({date:f.fixed.checked?f.d.value.slice(5):f.d.value,name:f.n.value,fixed:f.fixed.checked});audit('konfiguracja.swieta',f.n.value,'dodano');save();rerender()" class="form" style="margin-top:12px"><label>Data<input class="f" type="date" name="d" required></label><label>Nazwa<input class="f" name="n" required></label><label class="chk"><input type="checkbox" name="fixed">Co roku</label><button class="btn">Dodaj</button></form>
    <p class="hint">Święta ruchome (Wielkanoc, Poniedziałek Wielkanocny, Zielone Świątki, Boże Ciało) liczone automatycznie. Lista i reguły liczenia terminów — weryfikacja prawnika przed wdrożeniem.</p></div></div>`;
};

/* --- System (obsługa techniczna) --- */
/* --- Dziennik audytu --- */
let audQ='';
/* --- porcje: długie listy pokazują po N pozycji z przyciskiem „Pokaż więcej” --- */
const PG={};
function pageOf(key,list,size=50){const n=PG[key]||size;return{items:list.slice(0,n),more:list.length>n?`<div style="text-align:center;margin:12px 0"><button class="btn" onclick="PG['${key}']=${n+size};rerender()">Pokaż więcej — ${Math.min(size,list.length-n)} z ${list.length-n} pozostałych</button></div>`:''}}
/* dziennik audytu z bazy: na żądanie, od najnowszych, po 200 wpisów */
const AUD={rows:[],loaded:false,all:false,busy:false};
async function auditLoad(more){
  if(AUD.busy)return;AUD.busy=true;
  try{let q=sb.from('audit_log').select('*').order('id',{ascending:false}).limit(200);if(more&&AUD.rows.length)q=q.lt('id',AUD.rows[0].i);
    const a=chk(await q),R=(a||[]).reverse().map(x=>({i:x.id,ts:x.at,user:x.user_id,action:x.action,target:x.target,details:x.details,hash:x.hash,prev:x.prev_hash}));
    AUD.rows=more?[...R,...AUD.rows]:R;AUD.all=(a||[]).length<200;AUD.loaded=true;DB.audit=AUD.rows}
  catch(e){toast('Nie udało się wczytać dziennika: '+errMsg(e),true)}
  AUD.busy=false;if(location.hash.startsWith('#/ustawienia/audyt')||location.hash.startsWith('#/logi/wszystko'))rerender();
}
const auditRefresh=()=>{AUD.loaded=false;AUD.rows=[];auditLoad()};
SET.audyt=()=>{
  if(!AUD.loaded){auditLoad();return '<div class="empty">Wczytywanie dziennika audytu…</div>'}
  const P=pageOf('audyt',DB.audit.filter(e=>!audQ||[e.action,e.target,e.details,U(e.user).name].join(' ').toLowerCase().includes(audQ.toLowerCase())).slice().reverse(),100),list=P.items;
  return `<div class="card"><h3>Dziennik audytu (${DB.audit.length}) <span style="display:flex;gap:8px"><button class="btn sm" onclick="const r=verifyAudit();toast(r.ok?'Łańcuch skrótów poprawny ('+r.n+' wpisów)':'Wykryto manipulację przy wpisie #'+r.at,!r.ok)">Sprawdź łańcuch skrótów</button><button class="btn sm" onclick="toast('UPDATE/DELETE odrzucone: tabela audytu przyjmuje tylko INSERT (dla każdej roli, także Administratora).',true);audit('odmowa.dostepu','audit_log','próba edycji dziennika');save()">Test: edytuj wpis</button></span></h3>
  <input class="f" placeholder="Filtruj: akcja, osoba, sprawa" value="${esc(audQ)}" oninput="audQ=this.value;clearTimeout(this._t);this._t=setTimeout(()=>{rerender();const i=$('.content input.f');i.focus();i.setSelectionRange(i.value.length,i.value.length)},300)" style="margin-bottom:10px">
  <div class="tw"><table><tr><th>#</th><th>Czas</th><th>Kto</th><th>Akcja</th><th>Obiekt</th><th>Szczegóły</th><th>Skrót</th></tr>${list.map(e=>`<tr><td class="mut">${e.i}</td><td class="small" style="white-space:nowrap">${fDT(e.ts)}</td><td class="small">${esc(U(e.user).name||e.user)}</td><td><span class="badge ${/odmowa|usuniety|odsloniecie/.test(e.action)?'b-warn':''}">${esc(e.action)}</span></td><td class="small">${esc(e.target)}</td><td class="small mut">${esc(e.details)}</td><td class="small mut" style="font-family:monospace">${e.hash.slice(0,10)}</td></tr>`).join('')}</table></div>
  ${P.more}<div style="display:flex;gap:8px;justify-content:center;margin:10px 0">${AUD.all?'<span class="mut small">To wszystkie wpisy w dzienniku.</span>':'<button class="btn sm" onclick="auditLoad(true)">Wczytaj starsze wpisy z bazy (200)</button>'}<button class="btn sm" onclick="auditRefresh()">↻ Odśwież</button></div>
  <p class="hint">Dziennik wczytuje się z bazy na żądanie, od najnowszych wpisów. Tylko dopisywanie — bez edycji i usuwania dla nikogo. Rejestrowane: logowania, odczyt akt, zmiany, usunięcia, uprawnienia, eksporty. Każdy wpis zawiera skrót poprzedniego (łańcuch wykrywa manipulację).</p></div>`;
};
SET.konto=()=>`<div class="card" style="max-width:560px"><h3>Moje konto</h3><dl class="kv"><dt>Imię i nazwisko</dt><dd>${esc(ME.name)}</dd><dt>Rola</dt><dd>${esc(ROLES[ME.role])}</dd><dt>E-mail</dt><dd>${esc(ME.email)}</dd><dt>2FA</dt><dd>${['admin','att','tech'].includes(ME.role)?'obowiązkowe':'zalecane'} <span class="mut">(w produkcji)</span></dd></dl>
  <h3 style="margin-top:16px">Moje uprawnienia</h3>${PERMS.filter(([k])=>can(k)).map(([k,l])=>`<span class="badge ${permLevel(k)===2?'b-good':'b-warn'}" style="margin:0 6px 6px 0">${l}</span>`).join('')||'<span class="mut">—</span>'}</div>`;

/* =====================================================================
   CRM NA ŻYWO — Supabase
   Dane i reguły w bazie (RLS + funkcje).
   Każda operacja idzie do bazy, po niej odświeżamy dane (reload).
   ===================================================================== */
const SB_URL='https://eamobnucjsavahpxilrt.supabase.co';
const SB_KEY='sb_publishable_jwyxht3egYyB_dAPrWHkRw_68bmBctB';               // klucz publiczny (publishable) — może być jawny
const sb=window.supabase.createClient(SB_URL,SB_KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
const NEED_2FA=['admin','att','tech'];let MFA_ON=true;
const errMsg=e=>{const m=e?.message||String(e||'Błąd');return m.replace(/^.*?ERROR:\s*/,'').replace(/\s*\(SQLSTATE.*$/,'')};
// operacje serwera robią same: historia, audyt, powiadomienia, przypomnienia
function audit(){} function hist(){} function notify(){} function runJobs(){} function importLeads(){}
// modal obsługuje operacje asynchroniczne (okno zostaje otwarte, gdy baza odrzuci zmianę)
function modal(title,body,{ok='Zapisz',wide=false,onOk,cancel='Anuluj',danger=false}={}){
  const M=$('#modal');$('#mbox').className='mbox'+(wide?' wide':'');
  $('#mbox').innerHTML=`<div class="mhead"><h2>${esc(title)}</h2><button class="icon-btn" data-x>✕</button></div><form id="mform">${body}<div class="mfoot">${cancel?`<button type="button" class="btn" data-x>${esc(cancel)}</button>`:''}${ok?`<button class="btn ${danger?'del':'pri'}">${esc(ok)}</button>`:''}</div></form>`;
  M.classList.add('show');$$('[data-x]',M).forEach(b=>b.onclick=closeModal);
  $('#mform').onsubmit=async e=>{e.preventDefault();const btn=$('#mform button.pri,#mform button.del');if(btn)btn.disabled=true;
    try{const r=await onOk?.(Object.fromEntries(new FormData(e.target)),e.target);if(r!==false)closeModal()}
    catch(err){console.error(err);toast(errMsg(err),true)}finally{if(btn)btn.disabled=false}};
  setTimeout(()=>$('#mform input:not([type=hidden]),#mform select,#mform textarea')?.focus(),30);
}
const chk=r=>{if(r?.error)throw r.error;return r?.data};
async function act(fn,okMsg){const tr=TRACK=new Set();try{const d=await fn();TRACK=null;await reload(touchedTables(tr));rerender();if(okMsg)toast(okMsg);return d}catch(e){TRACK=null;console.error(e);toast(errMsg(e),true);throw e}}
const actSafe=(fn,m)=>act(fn,m).catch(()=>{});

/* --- pobranie danych (RLS zwraca tylko to, co wolno) --- */
const TABLES=['profiles','role_permissions','permission_overrides','case_categories','currencies','process_templates','process_template_stages','holidays','clients','cases','case_finance','case_members','case_stages','case_entries','entry_versions','correction_requests','documents','document_versions','deadlines','deadline_versions','payments','allocations','allocation_versions','attorney_fees','case_history','notifications','leads','emergency_access'];
let RAW={};
/* pobieranie tabeli stronami po 1000 wierszy (serwer i tak zwraca najwyżej 1000 naraz) — bez cichego ucinania */
const EXTRA_TABLES=['notification_rules','user_substitutes','deadline_reminder_rules'];  // wczytywane dodatkowo (migracja 004)
const TABLE_KEY={notification_rules:['event_type'],deadline_reminder_rules:['type'],role_permissions:['role','perm','action'],permission_overrides:['user_id','perm','action'],case_categories:['code'],currencies:['code'],case_finance:['case_id'],process_templates:['code']};
async function fetchAll(t){const keys=TABLE_KEY[t]||['id'],out=[],N=1000;
  for(let i=0;i<200000;i+=N){let q=sb.from(t).select('*');keys.forEach(k=>q=q.order(k,{ascending:true}));const r=await q.range(i,i+N-1);
    if(r.error){console.warn('reload',t,r.error.message);return RAW[t]||[]}out.push(...r.data);if(r.data.length<N)break}
  return out}
/* po zapisie pobieramy tylko tabele, które mogły się zmienić (zapis + skutki wyzwalaczy w bazie) */
const TABLE_DEPS={cases:['case_history','case_stages','case_finance','case_members','clients','leads'],clients:['case_history'],case_finance:['case_history'],case_members:['case_history'],case_stages:['case_history','case_entries'],
  case_entries:['entry_versions','case_history','deadlines'],correction_requests:['case_entries','entry_versions','case_history'],documents:['document_versions','case_history'],document_versions:['documents','case_history'],
  deadlines:['deadline_versions','case_history'],payments:['allocations','case_history'],allocations:['allocation_versions','attorney_fees','case_history'],attorney_fees:['case_history'],leads:['cases'],
  emergency_access:[],permission_overrides:['profiles'],profiles:['permission_overrides']};
const RPC_TABLES={stage_check:['case_stages','case_history'],stage_edit:['case_stages','case_history'],stage_add:['case_stages','case_history'],approve_stage:['case_stages','case_entries','case_history'],decide_correction:['correction_requests','case_entries','entry_versions','case_history'],reveal_pesel:[],log_event:[],report_summary:[],site_publish:[]};
let TRACK=null;
{const f=sb.from.bind(sb),r=sb.rpc.bind(sb);sb.from=t=>{TRACK?.add(t);return f(t)};sb.rpc=(n,a)=>{if(TRACK)RPC_TABLES[n]?RPC_TABLES[n].forEach(t=>TRACK.add(t)):TRACK.add('*');return r(n,a)}}
function touchedTables(set){if(!set||!set.size||set.has('*'))return null;const out=new Set(['notifications']);
  set.forEach(t=>{if(TABLES.includes(t)||EXTRA_TABLES.includes(t)){out.add(t);(TABLE_DEPS[t]||[]).forEach(x=>out.add(x))}});return [...out]}
async function reload(only){  // only = lista tabel do pobrania; bez listy (albo przy pierwszym wczytaniu) — wszystkie
  const list=only&&TABLES.every(t=>RAW[t])?only.filter(t=>TABLES.includes(t)):TABLES;
  const rows=await Promise.all(list.map(t=>fetchAll(t)));list.forEach((t,i)=>RAW[t]=rows[i]);
  const by=(arr,k)=>arr.reduce((m,x)=>((m[x[k]]=m[x[k]]||[]).push(x),m),{});
  const d={version:'live'};
  d.users=RAW.profiles.map(p=>({id:p.id,name:p.full_name||p.email,role:p.role,email:p.email,color:p.color,active:p.active}));
  Object.keys(ROLE_DEF).forEach(r=>{Object.keys(ROLE_DEF[r]).forEach(k=>delete ROLE_DEF[r][k])});
  RAW.role_permissions.forEach(r=>{(ROLE_DEF[r.role]=ROLE_DEF[r.role]||{})[r.perm+(r.action==='change'?':change':'')]=r.level});
  d.overrides={};RAW.permission_overrides.forEach(o=>{(d.overrides[o.user_id]=d.overrides[o.user_id]||{})[o.perm+(o.action==='change'?':change':'')]={value:o.level,until:o.valid_until,reason:o.reason}});
  d.categories=RAW.case_categories.map(c=>({code:c.code,name:c.name,color:c.color_hex,order:c.sort_order,active:c.is_active,template:c.process_template,currency:c.has_currency}));
  d.currencies=RAW.currencies.map(c=>c.code);
  d.procs=(RAW.process_templates||[]).map(p=>({code:p.code,name:p.name}));if(!d.procs.length)d.procs=[{code:'std',name:'Standardowy (sądowy)'},{code:'rst',name:'Restrukturyzacja'}];
  d.templates={};d.procs.forEach(p=>d.templates[p.code]=[]);RAW.process_template_stages.sort((a,b)=>a.sort_order-b.sort_order).forEach(s=>(d.templates[s.template]||(d.templates[s.template]=[])).push({id:s.id,name:s.name,conflict:s.is_conflict_check,order:s.sort_order,checklist:Array.isArray(s.checklist)?s.checklist:[]}));
  d.holidays=RAW.holidays.map(h=>({id:h.id,date:h.month_day||h.day,name:h.name,fixed:!!h.month_day}));
  d.clients=RAW.clients.map(c=>({id:c.id,first:c.first_name,last:c.last_name,pesel:null,peselMasked:c.pesel_masked,address:c.address,phone:c.phone,email:c.email}));
  const fin=Object.fromEntries(RAW.case_finance.map(f=>[f.case_id,f]));
  d.cases=RAW.cases.map(c=>({id:c.id,number:c.case_number,category:c.category_code,status:c.status,clientId:c.client_id,court:c.court||'',signature:c.court_signature||'',value:+c.subject_value||0,
    initialFee:fin[c.id]?+fin[c.id].initial_fee:null,successFee:fin[c.id]?+fin[c.id].success_fee_pct:null,currency:c.currency||'',openedAt:c.opened_at,closedAt:c.closed_at,source:c.source,leadId:c.lead_id,leadData:c.lead_data}));
  d.members=RAW.case_members.map(m=>({id:m.id,caseId:m.case_id,userId:m.user_id,role:m.role,startDate:m.start_date,endDate:m.end_date,accessDocuments:m.access_documents,accessActions:m.access_actions,accessFinance:m.access_finance,scope:m.responsibility_scope||'',canApprove:m.can_approve,grantedBy:m.granted_by,grantedAt:m.granted_at,revokedAt:m.revoked_at,revokedBy:m.revoked_by}));
  d.stages=RAW.case_stages.map(s=>({id:s.id,caseId:s.case_id,stageId:s.template_stage_id,order:s.sort_order,name:s.name,status:s.status,checklist:Array.isArray(s.checklist)?s.checklist:[],responsible:s.responsible_user_id||leadOfRaw(s.case_id),approvedBy:s.approved_by,approvedAt:s.approved_at,conflict:s.is_conflict_check?(s.conflict_result||null):undefined}));
  const dv=by(RAW.document_versions,'document_id');
  d.documents=RAW.documents.map(x=>({id:x.id,caseId:x.case_id,stage:x.stage_id,entryId:x.entry_id,name:x.name,deleted:x.deleted_at?{at:x.deleted_at,by:x.deleted_by,reason:x.delete_reason}:false,
    versions:(dv[x.id]||[]).sort((a,b)=>a.version-b.version).map(v=>({v:v.version,at:v.uploaded_at,by:v.uploaded_by,size:v.size_bytes>1048576?(v.size_bytes/1048576).toFixed(1)+' MB':Math.max(1,Math.round((v.size_bytes||0)/1024))+' KB',sha:v.sha256,path:v.storage_path}))}));
  const ev=by(RAW.entry_versions,'entry_id'),docsByEntry=by(d.documents.filter(x=>x.entryId),'entryId');
  d.entries=RAW.case_entries.map(e=>({id:e.id,caseId:e.case_id,stage:e.stage_id,type:e.type,kind:e.kind,title:e.title,desc:e.description,performedOn:e.performed_on,performedBy:e.performed_by,approvedBy:e.approved_by,approvedAt:e.approved_at,next:e.next_action_date,
    status:e.locked?'approved':'draft',locked:e.locked,files:(docsByEntry[e.id]||[]).map(x=>x.name),created:e.created_at,deleted:e.deleted_at?{at:e.deleted_at,by:e.deleted_by,reason:e.delete_reason}:false,
    versions:(ev[e.id]||[]).sort((a,b)=>a.edited_at.localeCompare(b.edited_at)).map(v=>({at:v.edited_at,by:v.edited_by,title:v.title,desc:v.description,reason:v.reason}))}));
  d.corrections=RAW.correction_requests.map(k=>({id:k.id,entryId:k.entry_id,caseId:k.case_id,by:k.requested_by,at:k.created_at,reason:k.reason,title:k.proposed_title,desc:k.proposed_description,status:k.status,decidedBy:k.decided_by,decidedAt:k.decided_at}));
  const dlv=by(RAW.deadline_versions,'deadline_id'),docName=id=>d.documents.find(x=>x.id===id)?.name;
  d.deadlines=RAW.deadlines.map(x=>({id:x.id,caseId:x.case_id,type:x.type,title:x.title,trigger:x.trigger_date,len:x.term_length,unit:x.term_unit||'dni',computed:x.computed_due_date||x.final_due_date,final:x.final_due_date,override:x.override_reason,
    time:x.due_time?String(x.due_time).slice(0,5):'',responsible:x.responsible_user_id,controller:x.second_controller_id,controllerOk:x.controller_confirmed_at,status:x.status,doneAt:x.completed_at,doneBy:x.completed_by,proof:docName(x.proof_document_id)||(x.proof_document_id?'załącznik':null),
    versions:(dlv[x.id]||[]).map(v=>({at:v.changed_at,by:v.changed_by,from:v.old_date,to:v.new_date,reason:v.reason})),deleted:x.deleted_at?{at:x.deleted_at,reason:x.delete_reason}:false,created:x.created_at}));
  d.payments=RAW.payments.map(p=>({id:p.id,caseId:p.case_id,amount:+p.amount,currency:p.currency,receivedOn:p.received_on,payer:p.payer||'',title:p.title,status:p.status}));
  const av_=by(RAW.allocation_versions,'allocation_id');
  d.allocations=RAW.allocations.map(a=>({id:a.id,paymentId:a.payment_id,caseId:a.case_id,type:a.recipient_type,recipient:a.recipient_type==='attorney'?a.recipient_user_id:(a.recipient_name||''),amount:+a.amount,status:a.status,date:a.allocation_date,paidOn:a.paid_on,basis:a.basis||'',version:a.version,
    history:(av_[a.id]||[]).map(h=>({at:h.changed_at,by:h.changed_by,from:+h.amount,to:+a.amount,reason:h.reason}))}));
  d.fees=RAW.attorney_fees.map(f=>({id:f.id,caseId:f.case_id,userId:f.user_id,base:+f.base_amount,sfType:f.sf_type,sfValue:+f.sf_value,sfBasis:f.sf_basis||'',sfCondition:f.sf_condition||'',sfStatus:f.sf_status}));
  d.history=RAW.case_history.sort((a,b)=>a.id-b.id).map(h=>({id:h.id,caseId:h.case_id,ts:h.at,user:h.user_id,text:h.text,field:h.field,before:h.before_value,after:h.after_value}));
  d.notifications=RAW.notifications.sort((a,b)=>b.created_at.localeCompare(a.created_at)).map(n=>({id:n.id,recipient:n.recipient_id,type:n.event_type,caseId:n.case_id,title:n.title,body:n.body||'',priority:n.priority,action:n.requires_action,created:n.created_at,read:n.read_at,done:n.action_done_at,key:n.dedupe_key}));
  d.leads=RAW.leads.map(l=>({id:l.id,created:l.created_at,category:l.category,calc:l.calc||{},client:{name:l.client_name,phone:l.phone,email:l.email||''},message:l.message||'',status:l.status,reason:l.reason,caseId:l.case_id,fromSite:true}));
  const em=RAW.emergency_access.sort((a,b)=>b.created_at.localeCompare(a.created_at));
  const e0=em.find(e=>e.status==='pending')||em.find(e=>e.status==='granted'&&new Date(e.valid_until)>new Date());
  d.emergency=e0?{id:e0.id,by:e0.user_id,reason:e0.reason,status:e0.status,until:e0.valid_until?new Date(e0.valid_until).getTime():0}:null;
  d.audit=[];
  DB=d;
  ME=d.users.find(u=>u.id===SESSION_UID)||ME;
  d.audit=AUD.rows;   // dziennik audytu wczytywany na żądanie (Ustawienia → Dziennik audytu), porcjami po 200
}
const leadOfRaw=cid=>RAW.case_members?.find(m=>m.case_id===cid&&m.role==='lead'&&!m.revoked_at)?.user_id;

/* --- logowanie: e-mail + hasło, potem 2FA (TOTP) --- */
let SESSION_UID=null;
function loginView(step,extra={}){
  const L=$('#login .lbox');
  const head=`<div style="text-align:center;font-size:2rem">⚖️</div><h1>CRM Kancelarii</h1>`;
  const box=c=>`<div class="card" style="max-width:420px;margin:18px auto 0">${c}</div>`;
  if(step==='password')L.innerHTML=head+`<p>Zaloguj się kontem nadanym przez Administratora.</p>`+box(`<form id="lf" class="form" style="grid-template-columns:1fr">
    <label>E-mail<input class="f" type="email" name="email" required autocomplete="username" value="${esc(extra.email||'')}"></label>
    <label>Hasło<input class="f" type="password" name="password" required autocomplete="current-password"></label>
    <button class="btn pri" style="justify-content:center">Zaloguj</button><div id="lerr" class="small" style="color:var(--bad)"></div>
    <a href="#" id="lforgot" class="small" style="color:var(--accent);text-align:center">Nie pamiętam hasła</a></form>`)+`<p class="hint" style="text-align:center;margin-top:16px"><a href="index.html" style="color:var(--accent)">← Strona dla klientów</a></p>`;
  if(step==='enroll')L.innerHTML=head+`<p>Twoja rola wymaga logowania dwuskładnikowego (2FA).</p>`+box(`<ol class="small" style="padding-left:18px;line-height:1.7"><li>Zainstaluj aplikację z kodami (np. Google Authenticator, Microsoft Authenticator).</li><li>Zeskanuj kod QR albo wpisz klucz ręcznie.</li><li>Wpisz 6-cyfrowy kod z aplikacji.</li></ol>
    <div style="text-align:center;margin:12px 0"><img src="${esc(extra.qr)}" alt="Kod QR do aplikacji 2FA" style="width:200px;height:200px;background:#fff;border-radius:12px;padding:8px"></div>
    <div class="small mut" style="text-align:center;word-break:break-all">Klucz: <code>${esc(extra.secret)}</code></div>
    <form id="lf" class="form" style="grid-template-columns:1fr;margin-top:12px"><label>Kod z aplikacji<input class="f" name="code" required pattern="\\d{6}" inputmode="numeric" autocomplete="one-time-code" maxlength="6"></label><button class="btn pri" style="justify-content:center">Potwierdź</button><div id="lerr" class="small" style="color:var(--bad)"></div></form>`);
  if(step==='verify')L.innerHTML=head+`<p>Wpisz kod z aplikacji 2FA.</p>`+box(`<form id="lf" class="form" style="grid-template-columns:1fr"><label>Kod (6 cyfr)<input class="f" name="code" required pattern="\\d{6}" inputmode="numeric" autocomplete="one-time-code" maxlength="6"></label><button class="btn pri" style="justify-content:center">Zaloguj</button><div id="lerr" class="small" style="color:var(--bad)"></div><a href="#" id="lback" class="small" style="color:var(--accent);text-align:center">Wyloguj</a></form>`);
  if(step==='newpass')L.innerHTML=head+`<p>${extra?.first?'Pierwsze logowanie — ustaw własne hasło w miejsce tymczasowego.':'Ustaw nowe hasło.'}</p>`+box(`<form id="lf" class="form" style="grid-template-columns:1fr"><label>Nowe hasło (min. 12 znaków)<input class="f" type="password" name="p1" required minlength="12" autocomplete="new-password"></label><label>Powtórz<input class="f" type="password" name="p2" required minlength="12" autocomplete="new-password"></label><button class="btn pri" style="justify-content:center">Zapisz hasło</button><div id="lerr" class="small" style="color:var(--bad)"></div></form>`);
  if(step==='inactive')L.innerHTML=head+box(`<p>Konto <b>${esc(extra.email||'')}</b> nie jest jeszcze aktywne. Poproś Administratora o nadanie roli i aktywację.</p><button class="btn" id="lback" style="margin-top:12px">Wyloguj</button>`);
  if(step==='loading')L.innerHTML=head+`<p>Wczytywanie danych…</p>`;
  const f=$('#lf'),err=m=>{const x=$('#lerr');if(x)x.textContent=m};
  $('#lback')&&($('#lback').onclick=async e=>{e.preventDefault();await sb.auth.signOut();loginView('password')});
  $('#lforgot')&&($('#lforgot').onclick=async e=>{e.preventDefault();const em=$('#lf [name=email]').value.trim();if(!em)return err('Wpisz e-mail, potem kliknij ponownie.');
    const r=await sb.auth.resetPasswordForEmail(em,{redirectTo:location.origin+location.pathname});err(r.error?errMsg(r.error):'Jeśli konto istnieje, wysłaliśmy link do ustawienia hasła.')});
  if(!f)return;
  f.onsubmit=async e=>{e.preventDefault();const v=Object.fromEntries(new FormData(f)),b=f.querySelector('button');b.disabled=true;
    try{
      if(step==='password'){const r=await sb.auth.signInWithPassword({email:v.email.trim(),password:v.password});if(r.error)throw r.error;await afterSignIn()}
      if(step==='enroll'){const r=await sb.auth.mfa.challengeAndVerify({factorId:extra.factorId,code:v.code});if(r.error)throw r.error;await sb.rpc('log_login',{p_action:'logowanie.2fa_konfiguracja'});await afterSignIn()}
      if(step==='verify'){const r=await sb.auth.mfa.challengeAndVerify({factorId:extra.factorId,code:v.code});if(r.error)throw r.error;await afterSignIn()}
      if(step==='newpass'){if(v.p1!==v.p2)throw new Error('Hasła się różnią');const r=await sb.auth.updateUser({password:v.p1});if(r.error)throw r.error;try{await sb.rpc('password_changed')}catch(e){}sessionStorage.setItem('crm_pw_ok',1);toast('Hasło zmienione');await afterSignIn()}
    }catch(x){err(/Invalid login/i.test(x.message)?'Nieprawidłowy e-mail lub hasło.':/invalid totp|Invalid TOTP/i.test(x.message)?'Nieprawidłowy kod — sprawdź czas w telefonie i spróbuj ponownie.':errMsg(x))}finally{b.disabled=false}};
}
async function afterSignIn(){
  const {data:{user}}=await sb.auth.getUser();if(!user)return loginView('password');
  SESSION_UID=user.id;
  const p=(await sb.from('profiles').select('*').eq('id',user.id).single()).data;
  if(!p||!p.active)return loginView('inactive',{email:user.email});
  const aal=(await sb.auth.mfa.getAuthenticatorAssuranceLevel()).data;
  MFA_ON=await sb.rpc('mfa_required').then(r=>r.error?true:r.data!==false,()=>true);   // przełącznik w bazie (migracja 013); błąd = wymagaj
  if(MFA_ON&&NEED_2FA.includes(p.role)&&aal?.currentLevel!=='aal2'){
    const f=(await sb.auth.mfa.listFactors()).data;const tot=(f?.totp||[]).find(x=>x.status==='verified');
    if(tot)return loginView('verify',{factorId:tot.id});
    (f?.all||[]).filter(x=>x.factor_type==='totp'&&x.status!=='verified').forEach(x=>sb.auth.mfa.unenroll({factorId:x.id}));
    const en=await sb.auth.mfa.enroll({factorType:'totp',friendlyName:'CRM '+new Date().toISOString().slice(0,10)});
    if(en.error){loginView('password');return toast(errMsg(en.error),true)}
    return loginView('enroll',{factorId:en.data.id,qr:en.data.totp.qr_code,secret:en.data.totp.secret});
  }
  if(p.must_change_password&&!sessionStorage.getItem('crm_pw_ok'))return loginView('newpass',{first:true});
  loginView('loading');
  ME={id:p.id,name:p.full_name||p.email,role:p.role,email:p.email,color:p.color};
  try{await reload()}catch(e){console.error(e);return toast('Nie udało się wczytać danych: '+errMsg(e),true)}
  if(!sessionStorage.getItem('crm_logged_'+p.id)){sessionStorage.setItem('crm_logged_'+p.id,1);sb.rpc('log_login',{p_action:'logowanie'})}
  $('#login').style.display='none';$('#app').style.display='grid';
  if(!location.hash||location.hash==='#'||/access_token|type=/.test(location.hash))location.hash=ME.role==='tech'?'#/ustawienia/system':'#/pulpit';else route();
  if(ME.role==='admin')setTimeout(()=>{window.stPubCheck?.().catch(()=>{});window.grPubCheck?.().catch(()=>{})},1200);   // zielone kropki publikacji w menu
}
function renderLogin(){loginView('password')}
$('#logout').onclick=async()=>{try{await sb.rpc('log_login',{p_action:'wylogowanie'})}catch(e){}await sb.auth.signOut();sessionStorage.clear();ME=null;DB=null;RAW={};REPC&&Object.keys(REPC).forEach(k=>delete REPC[k]);$('#app').style.display='none';$('#login').style.display='grid';loginView('password');history.replaceState(null,'',location.pathname)};

/* --- odczyt akt do audytu --- */
{const orig=ROUTES.sprawa,after=orig.after;ROUTES.sprawa=(id,tab)=>{const h=orig(id,tab);const k='crm_read_'+id;if(!sessionStorage.getItem(k)){sessionStorage.setItem(k,1);sb.rpc('log_case_open',{p_case:id})}return h};ROUTES.sprawa.after=after}

/* --- sprawy i zgłoszenia --- */
function newCaseModal(pre={}){
  need(canCreateCase(),'Zakładanie spraw: Administrator lub Biuro.');
  const cats=DB.categories.filter(c=>c.active).sort((a,b)=>a.order-b.order),atts=DB.users.filter(u=>u.role==='att'&&u.active!==false);
  if(!atts.length)return toast('Najpierw aktywuj co najmniej jednego pełnomocnika (Ustawienia → Użytkownicy)',true);
  const [first='',...rest]=(pre.client?.name||'').split(' ');
  modal('Nowa sprawa',`<div class="form">
    <label>Kategoria<select class="f" name="category" id="ncCat">${cats.map(c=>`<option value="${c.code}" ${pre.category===c.code?'selected':''}>${esc(c.code)} — ${esc(c.name)}</option>`).join('')}</select></label>
    <label id="ncCur" style="display:none">Waluta<select class="f" name="currency">${DB.currencies.map(x=>`<option>${esc(x)}</option>`).join('')}</select></label>
    <label>Pełnomocnik prowadzący<select class="f" name="lead">${atts.map(u=>`<option value="${u.id}">${esc(u.name)}</option>`).join('')}</select></label>
    <label>Imię<input class="f" name="first" required value="${esc(first)}"></label><label>Nazwisko<input class="f" name="last" required value="${esc(rest.join(' '))}"></label>
    <label>PESEL<input class="f" name="pesel" pattern="\\d{11}" placeholder="11 cyfr (opcjonalnie)"></label>
    <label>Telefon<input class="f" name="phone" value="${esc(pre.client?.phone||'')}"></label><label>E-mail<input class="f" name="email" type="email" value="${esc(pre.client?.email||'')}"></label>
    <label class="full">Adres<input class="f" name="address"></label>
    <label>Wartość sporu (zł)<input class="f" type="number" name="value" min="0" step="0.01" value="${esc(pre.value||'')}"></label>
    <label>Opłata wstępna (zł)<input class="f" type="number" name="fee" min="0" step="0.01"></label>
    <label>Success fee (%)<input class="f" type="number" name="sf" min="0" max="50" step="0.5" value="10"></label></div>
    <p class="hint">Numer nadaje baza: KOD-ROK-NNNN, bez duplikatów. PESEL zapisuje się zaszyfrowany.</p>`,{ok:'Załóż sprawę',onOk:async f=>{
    const id=await act(async()=>chk(await sb.rpc('create_case',{p_category:f.category,p_first:f.first.trim(),p_last:f.last.trim(),p_lead:f.lead,p_pesel:f.pesel||null,p_phone:f.phone||null,p_email:f.email||null,p_address:f.address||null,
      p_value:+f.value||0,p_initial_fee:+f.fee||0,p_success_fee:+f.sf||0,p_currency:CAT(f.category).currency?f.currency:null,p_lead_id:pre.leadId||null})));
    const c=CASE(id);toast(`Założono sprawę ${c?.number||''}`);location.hash=`#/sprawa/${id}`;
  }});
  const sync=()=>$('#ncCur').style.display=CAT($('#ncCat').value).currency?'':'none';$('#ncCat').onchange=sync;sync();
}
function leadToCase(id){const l=DB.leads.find(x=>x.id===id);const v=l.calc?.inputs?.find(i=>/kwota/i.test(i.label));newCaseModal({leadId:id,category:DB.categories.some(c=>c.code===l.category)?l.category:'INNE',client:l.client,value:v?.value})}
function rejectLead(id){askReason('Odrzuć zgłoszenie','Powód (np. poza zakresem, brak kontaktu)',r=>act(async()=>chk(await sb.from('leads').update({status:'odrzucone',reason:r,handled_by:ME.id}).eq('id',id)),'Zgłoszenie odrzucone'),{ok:'Odrzuć'})}
async function revealPesel(id){const c=CASE(id);try{const p=chk(await sb.rpc('reveal_pesel',{p_client:c.clientId}));CLIENT(c.clientId).pesel=p;shownPesel.add(id);rerender();setTimeout(()=>{shownPesel.delete(id);const k=CLIENT(c.clientId);if(k)k.pesel=null;if(location.hash.includes(id))rerender()},30000);toast('PESEL widoczny przez 30 s · zapisano w audycie')}catch(e){toast(errMsg(e),true)}}
function editClient(id){
  const c=CASE(id),k=CLIENT(c.clientId);
  modal('Edytuj dane klienta',`<div class="form">${[['first','Imię'],['last','Nazwisko'],['phone','Telefon'],['email','E-mail']].map(([f,l])=>`<label>${l}<input class="f" name="${f}" value="${esc(k[f]||'')}"></label>`).join('')}<label class="full">Adres<input class="f" name="address" value="${esc(k.address||'')}"></label></div><p class="hint">Każda zmiana pola zapisze się w „Historii działań” z wartością przed i po.</p>`,
  {onOk:f=>act(async()=>chk(await sb.from('clients').update({first_name:f.first.trim(),last_name:f.last.trim(),phone:f.phone||null,email:f.email||null,address:f.address||null}).eq('id',k.id)),'Zapisano zmiany')});
}
function editCaseInfo(id){
  const c=CASE(id);
  modal('Podstawowe informacje',`<div class="form"><label>Sąd<input class="f" name="court" value="${esc(c.court)}"></label><label>Sygnatura<input class="f" name="signature" value="${esc(c.signature)}"></label>
    <label>Wartość sporu (zł)<input class="f" type="number" step="0.01" name="value" value="${c.value}"></label><label>Opłata wstępna (zł)<input class="f" type="number" step="0.01" name="initialFee" value="${c.initialFee??0}"></label><label>Success fee (%)<input class="f" type="number" step="0.5" name="successFee" value="${c.successFee??0}"></label></div>`,
  {onOk:f=>act(async()=>{chk(await sb.from('cases').update({court:f.court||null,court_signature:f.signature||null,subject_value:+f.value||0}).eq('id',id));
    chk(await sb.from('case_finance').update({initial_fee:+f.initialFee||0,success_fee_pct:+f.successFee||0}).eq('case_id',id))},'Zapisano')});
}
function caseAdminModal(id){
  const c=CASE(id);need(isAdmin(),'Zmiana statusu i kategorii: tylko Administrator.');
  modal('Status i kategoria sprawy',`<div class="form"><label>Status<select class="f" name="status">${Object.entries(CASE_STATUS).map(([k,v])=>`<option value="${k}" ${c.status===k?'selected':''}>${v}</option>`).join('')}</select></label>
    <label>Kategoria<select class="f" name="category">${DB.categories.map(k=>`<option value="${k.code}" ${c.category===k.code?'selected':''}>${k.code} — ${esc(k.name)}</option>`).join('')}</select></label></div><p class="hint">Zmiana trafia do historii sprawy i audytu. Numer sprawy (${esc(c.number)}) się nie zmienia.</p>`,
  {onOk:f=>act(async()=>chk(await sb.from('cases').update({status:f.status,category_code:f.category}).eq('id',id)),'Zapisano')});
}

/* --- wpisy, etapy, korekty --- */
async function sha256File(file){const b=await crypto.subtle.digest('SHA-256',await file.arrayBuffer());return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('')}
const safeName=n=>n.normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/ł/g,'l').replace(/Ł/g,'L').replace(/[^\w.\-]+/g,'_').slice(-120);
async function storeFile(caseId,file,{docId,stageId,entryId,name}={}){
  const ext=file.name.split('.').pop().toLowerCase();
  if(!ALLOWED_EXT.includes(ext))throw new Error('Niedozwolony typ pliku: .'+ext);
  if(file.size>MAX_MB*1048576)throw new Error(`Plik większy niż ${MAX_MB} MB`);
  const sha=await sha256File(file),id=docId||crypto.randomUUID(),path=`${caseId}/${id}/${Date.now()}-${safeName(file.name)}`;
  chk(await sb.storage.from('akta').upload(path,file,{upsert:false,contentType:file.type||'application/octet-stream'}));
  if(!docId)chk(await sb.from('documents').insert({id,case_id:caseId,stage_id:stageId||null,entry_id:entryId||null,name:name||file.name}));
  chk(await sb.from('document_versions').insert({document_id:id,version:0,storage_path:path,size_bytes:file.size,sha256:sha}));
  return id;
}
function entryModal(caseId,stageId,entryId,adminFix){
  const c=CASE(caseId),e=entryId&&DB.entries.find(x=>x.id===entryId);
  need(caseFlags(c).actionsChange,'Brak uprawnienia do dodawania i edycji czynności w tej sprawie.');
  modal(e?(adminFix?'Korekta zatwierdzonego wpisu':'Edytuj wpis'):'Nowy wpis',`<div class="form">
    <label>Typ<select class="f" name="type"><option ${e?.type==='czynność'?'selected':''}>czynność</option><option ${e?.type==='notatka'?'selected':''}>notatka</option></select></label>
    <label>Rodzaj<select class="f" name="kind">${ENTRY_KINDS.map(k=>`<option ${e?.kind===k?'selected':''}>${k}</option>`).join('')}</select></label>
    <label class="full">Nazwa czynności<input class="f" name="title" required value="${esc(e?.title||'')}"></label>
    <label class="full">Opis wykonanej pracy<textarea class="f" name="desc">${esc(e?.desc||'')}</textarea></label>
    <label>Data wykonania<input class="f" type="date" name="performedOn" value="${e?.performedOn||iso(today())}"></label>
    <label>Termin kolejnej czynności<input class="f" type="date" name="next" value="${e?.next||''}"></label>
    ${e?'':`<label class="full">Załączniki<input class="f" type="file" name="files" multiple accept="${ALLOWED_EXT.map(x=>'.'+x).join(',')}"></label>`}
    ${adminFix?'<label class="full">Uzasadnienie korekty<textarea class="f" name="reason" required minlength="5"></textarea></label>':''}</div>
    <p class="hint">${e?'Poprzednia treść zostanie zachowana w „Historii korekt”.':'Wpis jest roboczy do zatwierdzenia etapu. Usunąć zapisany wpis może tylko Administrator.'} Termin kolejnej czynności tworzy zadanie w Terminach.</p>`,{onOk:(v,form)=>act(async()=>{
    const row={type:v.type,kind:v.kind,title:v.title.trim(),description:v.desc||'',performed_on:v.performedOn,next_action_date:v.next||null};
    if(e){chk(await sb.from('case_entries').update({...row,...(adminFix?{edit_reason:v.reason}:{})}).eq('id',e.id))}
    else{const ins=chk(await sb.from('case_entries').insert({...row,case_id:c.id,stage_id:stageId}).select('id').single());
      for(const file of [...(form.files?.files||[])])await storeFile(c.id,file,{stageId,entryId:ins.id})}
  },'Zapisano')});
}
function approveEntry(id){actSafe(async()=>chk(await sb.from('case_entries').update({locked:true}).eq('id',id)),'Wpis zatwierdzony')}
function deleteEntry(id){
  const e=DB.entries.find(x=>x.id===id);
  if(!isAdmin()){actSafe(async()=>{const r=await sb.from('case_entries').update({deleted_at:new Date().toISOString(),delete_reason:'próba usunięcia'}).eq('id',id).select('id');chk(r);if(!r.data?.length)throw new Error('Brak uprawnień (RLS)')});return}
  askReason('Usuń wpis',`Uzasadnienie usunięcia „${e.title}”`,r=>act(async()=>chk(await sb.from('case_entries').update({deleted_at:new Date().toISOString(),delete_reason:r}).eq('id',id)),'Wpis ukryty — zostaje w archiwum i audycie'),{ok:'Usuń'});
}
function correctionModal(id){
  const e=DB.entries.find(x=>x.id===id);
  modal('Wniosek o korektę',`<div class="note info" style="margin-bottom:12px">Wpis jest zatwierdzony. Proponowana zmiana trafi do Administratora; oryginał zostaje w historii.</div><div class="form">
    <label class="full">Nazwa<input class="f" name="title" value="${esc(e.title)}"></label><label class="full">Opis<textarea class="f" name="desc">${esc(e.desc)}</textarea></label>
    <label class="full">Uzasadnienie<textarea class="f" name="reason" required minlength="5"></textarea></label></div>`,{ok:'Wyślij wniosek',onOk:v=>act(async()=>chk(await sb.from('correction_requests').insert({entry_id:id,case_id:e.caseId,reason:v.reason,proposed_title:v.title,proposed_description:v.desc||''})),'Wysłano wniosek do Administratora')});
}
function decideCorrection(id,ok){actSafe(async()=>chk(await sb.rpc('decide_correction',{p_id:id,p_approve:ok})),ok?'Korekta zatwierdzona':'Korekta odrzucona')}
function approveStage(id){
  const s=DB.stages.find(x=>x.id===id),c=CASE(s.caseId);
  const go=res=>act(async()=>{chk(await sb.rpc('approve_stage',{p_stage:id,p_conflict_result:res||null}));selStage[c.id]=DB.stages.find(x=>x.caseId===c.id&&x.order===s.order+1)?.id},'Etap zatwierdzony i zablokowany');
  if(s.conflict!==undefined)modal('Kontrola konfliktu interesów',`<p class="mut" style="margin-bottom:12px">Bez wyniku sprawdzenia klienta i strony przeciwnej nie można przejść dalej.</p><div class="form"><label class="full">Strona przeciwna<input class="f" name="opp" required placeholder="np. Bank X S.A."></label>
    <label class="full">Wynik<select class="f" name="res"><option>brak konfliktu</option><option>konflikt — odmowa prowadzenia</option></select></label></div>`,{ok:'Zatwierdź etap',onOk:v=>go(`${v.res} (strona przeciwna: ${v.opp})`)});
  else if(confirm(`Zatwierdzić etap „${s.name}”? Wpisy i załączniki zostaną zablokowane.`))go().catch(()=>{});
}

/* --- dokumenty (Supabase Storage, prywatny kubełek „akta”) --- */
async function uploadDoc(caseId,file,docId){
  if(!file)return;need(caseFlags(CASE(caseId)).docsChange,'Brak uprawnienia do dodawania dokumentów.');
  const open=DB.stages.find(s=>s.caseId===caseId&&s.status==='open');
  actSafe(()=>storeFile(caseId,file,{docId,stageId:open?.id}),docId?'Zapisano nową wersję':'Zapisano dokument');
}
async function downloadDoc(id,v){
  const d=DB.documents.find(x=>x.id===id),ver=d.versions.find(x=>x.v===v)||d.versions[d.versions.length-1];
  try{const r=chk(await sb.storage.from('akta').createSignedUrl(ver.path,60,{download:d.name}));sb.rpc('log_event',{p_action:'dokument.pobranie',p_target:CASE(d.caseId).number,p_details:`${d.name} v${ver.v}`});location.href=r.signedUrl}catch(e){toast(errMsg(e),true)}
}
function deleteDoc(id){const d=DB.documents.find(x=>x.id===id);askReason('Usuń dokument',`Uzasadnienie usunięcia „${d.name}”`,r=>act(async()=>chk(await sb.from('documents').update({deleted_at:new Date().toISOString(),delete_reason:r}).eq('id',id)),'Dokument ukryty'),{ok:'Usuń'})}
CTAB.dokumenty=c=>{
  const docs=DB.documents.filter(d=>d.caseId===c.id&&!d.deleted),dch=caseFlags(c).docsChange;
  return `<div class="card"><h3>Dokumenty (${docs.length}) ${dch?`<label class="btn sm pri">+ Dodaj plik<input type="file" hidden onchange="uploadDoc('${c.id}',this.files[0])" accept="${ALLOWED_EXT.map(x=>'.'+x).join(',')}"></label>`:''}</h3>
  ${docs.length?`<div class="tw"><table><tr><th>Plik</th><th>Etap</th><th>Wersja</th><th>Dodał</th><th>SHA-256</th><th></th></tr>${docs.map(d=>{const v=d.versions[d.versions.length-1];if(!v)return '';const s=d.stage&&DB.stages.find(x=>x.id===d.stage);return `<tr><td>📎 <b>${esc(d.name)}</b><br><small class="mut">${esc(v.size)}</small></td><td class="small">${s?esc(s.order+'. '+s.name):'—'}</td>
    <td><details><summary style="cursor:pointer">v${v.v}</summary>${d.versions.slice().reverse().map(x=>`<div class="small mut">v${x.v} · ${fDT(x.at)} · ${esc(U(x.by).name)} · <a href="#" onclick="event.preventDefault();downloadDoc('${d.id}',${x.v})" style="color:var(--accent)">pobierz</a></div>`).join('')}</details></td><td>${av(v.by,26)}</td><td class="small mut" style="font-family:monospace">${esc(v.sha.slice(0,12))}…</td>
    <td style="white-space:nowrap"><button class="btn sm" onclick="downloadDoc('${d.id}')">Pobierz</button> ${dch?`<label class="btn sm">Nowa wersja<input type="file" hidden onchange="uploadDoc('${c.id}',this.files[0],'${d.id}')"></label>`:''} ${isAdmin()?`<button class="btn sm del" onclick="deleteDoc('${d.id}')">Usuń</button>`:''}</td></tr>`}).join('')}</table></div>`:'<div class="empty">Brak dokumentów</div>'}
  <p class="hint">Pliki w prywatnym, szyfrowanym magazynie akt. Dozwolone: ${ALLOWED_EXT.join(', ')} · maks. ${MAX_MB} MB. Podmiana pliku = nowa wersja; poprzednie zostają do pobrania. Pobranie trafia do audytu.</p></div>`;
};

/* --- zespół sprawy --- */
function memberModal(caseId,mid){
  need(isAdmin(),'Dodawać i odbierać dostęp może tylko Administrator.');
  const c=CASE(caseId),m=mid&&DB.members.find(x=>x.id===mid),inTeam=teamOf(c).map(x=>x.userId);
  const users=DB.users.filter(u=>['att','app','office'].includes(u.role)&&u.active!==false&&(m||!inTeam.includes(u.id)));
  if(!m&&!users.length)return toast('Brak aktywnych pracowników do dodania (Ustawienia → Użytkownicy)');
  modal(m?`Zakres dostępu — ${U(m.userId).name}`:'Dodaj osobę do sprawy',`<div class="form">
    ${m?'':`<label>Osoba<select class="f" name="user" id="mmU">${users.map(u=>`<option value="${u.id}" data-r="${u.role}">${esc(u.name)} (${ROLES[u.role]})</option>`).join('')}</select></label>`}
    <label>Rola w sprawie<select class="f" name="role" id="mmR">${Object.entries(MEMBER_ROLES).map(([k,v])=>`<option value="${k}" ${m?.role===k?'selected':''}>${v}</option>`).join('')}</select></label>
    <label>Data rozpoczęcia<input class="f" type="date" name="start" value="${m?.startDate||iso(today())}"></label><label>Data zakończenia (opcjonalnie)<input class="f" type="date" name="end" value="${m?.endDate||''}"></label>
    <div class="full fl">Zakres dostępu<div style="display:flex;gap:18px;flex-wrap:wrap;padding:6px 0">
      <label class="chk"><input type="checkbox" name="docs" ${m?(m.accessDocuments?'checked':''):'checked'}>Dokumenty</label>
      <label class="chk"><input type="checkbox" name="acts" ${m?(m.accessActions?'checked':''):'checked'}>Czynności</label>
      <label class="chk"><input type="checkbox" name="fin" id="mmF" ${m?.accessFinance?'checked':''}>Finanse</label>
      <label class="chk"><input type="checkbox" name="appr" id="mmP" ${m?.canApprove?'checked':''}>Może zatwierdzać czynności</label></div></div>
    <label class="full">Zakres odpowiedzialności<input class="f" name="scope" value="${esc(m?.scope||'')}"></label></div>
    <div class="note" style="margin-top:12px">Przypisanie w CRM nie zastępuje formalnego umocowania procesowego.</div>`,{onOk:v=>act(async()=>{
    const row={role:v.role,start_date:v.start,end_date:v.end||null,access_documents:!!v.docs,access_actions:!!v.acts,access_finance:!!v.fin,can_approve:!!v.appr,responsibility_scope:v.scope||null};
    if(m)chk(await sb.from('case_members').update(row).eq('id',m.id));else chk(await sb.from('case_members').insert({...row,case_id:c.id,user_id:v.user}));
  },'Zapisano zespół')});
  if(!m){const sync=()=>{const r=$('#mmU').selectedOptions[0].dataset.r;$('#mmR').value=r==='app'?'app':r==='office'?'assist':'second';$('#mmF').checked=r==='att';$('#mmP').checked=false};$('#mmU').onchange=sync;sync()}
}
function revokeMember(mid){const m=DB.members.find(x=>x.id===mid),c=CASE(m.caseId);if(!confirm(`Odebrać dostęp do ${c.number}: ${U(m.userId).name}? Dostęp wygaśnie natychmiast.`))return;
  actSafe(async()=>chk(await sb.from('case_members').update({revoked_at:new Date().toISOString(),revoked_by:ME.id,end_date:iso(today())}).eq('id',mid)),'Dostęp odebrany')}

/* --- terminy --- */
function deadlineModal(caseId){
  const cs=myCases().filter(c=>c.status==='open'),staff=DB.users.filter(u=>['admin','att','app','office'].includes(u.role)&&u.active!==false);
  if(!cs.length)return toast('Brak spraw w toku',true);
  modal('Nowy termin',`<div class="form">
    <label class="full">Sprawa<select class="f" name="case">${cs.map(c=>`<option value="${c.id}" ${c.id===caseId?'selected':''}>${esc(c.number)} · ${esc(clientName(c))}</option>`).join('')}</select></label>
    <label>Rodzaj<select class="f" name="type" id="dType">${Object.entries(DL_TYPES).map(([k,v])=>`<option value="${k}">${v}</option>`).join('')}</select></label>
    <label>Nazwa<input class="f" name="title" required placeholder="np. Odpowiedź na pozew"></label>
    <label>Zdarzenie (doręczenie)<input class="f" type="date" name="trigger" id="dTrig" value="${iso(today())}"></label>
    <label>Długość terminu<span style="display:flex;gap:6px"><input class="f" type="number" name="len" id="dLen" value="14" min="0"><select class="f" name="unit" id="dUnit"><option>dni</option><option>tygodnie</option><option>miesiące</option><option>lata</option></select></span></label>
    <div class="full" id="dCalc"></div>
    <label class="chk full"><input type="checkbox" name="manual" id="dMan">Ręczne nadpisanie daty (wymaga uzasadnienia)</label>
    <label id="dManBox" style="display:none">Data końcowa<input class="f" type="date" name="final"></label><label id="dWhy" style="display:none">Uzasadnienie<input class="f" name="why"></label>
    <label>Godzina (opcjonalnie)<input class="f" type="time" name="time"></label>
    <label>Odpowiedzialny<select class="f" name="resp">${staff.map(u=>`<option value="${u.id}" ${u.id===ME.id?'selected':''}>${esc(u.name)}</option>`).join('')}</select></label>
    <label id="dCtrl">Kontroler — druga osoba (wymagany dla ustawowych)<select class="f" name="ctrl"><option value="">—</option>${staff.map(u=>`<option value="${u.id}">${esc(u.name)}</option>`).join('')}</select></label></div>`,{onOk:v=>{
    const r=computeDeadline(v.trigger,+v.len,v.unit),man=!!v.manual;
    if(v.type==='statutory'&&!v.ctrl){toast('Termin procesowy ustawowy wymaga drugiej osoby kontrolującej',true);return false}
    if(v.ctrl&&v.ctrl===v.resp){toast('Kontroler musi być inną osobą niż odpowiedzialny',true);return false}
    if(man&&(!v.final||(v.why||'').trim().length<5)){toast('Podaj datę i uzasadnienie nadpisania',true);return false}
    return act(async()=>chk(await sb.from('deadlines').insert({case_id:v.case,type:v.type,title:v.title.trim(),trigger_date:v.trigger,term_length:+v.len,term_unit:v.unit,computed_due_date:r.final,final_due_date:man?v.final:r.final,override_reason:man?v.why.trim():null,
      due_time:v.time||null,responsible_user_id:v.resp,second_controller_id:v.ctrl||null})),'Dodano termin');
  }});
  const f=()=>{const r=computeDeadline($('#dTrig').value,+$('#dLen').value||0,$('#dUnit').value);$('#dCalc').innerHTML=`<div class="note info">${esc(r.formula)} → <b>termin upływa ${fD(r.final)} (${DOW[parseD(r.final).getDay()]})</b>${r.moved?`<br><small>${esc(r.why)}</small>`:''}</div>`;
    const man=$('#dMan').checked;$('#dManBox').style.display=$('#dWhy').style.display=man?'':'none';$('#dCtrl').style.opacity=$('#dType').value==='statutory'?1:.6};
  ['dTrig','dLen','dUnit','dMan','dType'].forEach(i=>$('#'+i).oninput=f);$('#dMan').onchange=f;f();
}
function confirmDl(id){actSafe(async()=>chk(await sb.from('deadlines').update({controller_confirmed_at:new Date().toISOString()}).eq('id',id)),'Potwierdzono poprawność daty')}
function doneDl(id){
  const d=DB.deadlines.find(x=>x.id===id);
  modal(`Wykonano: ${d.title}`,`<div class="form"><label>Data wykonania<input class="f" type="date" name="at" required value="${iso(today())}"></label><label>Potwierdzenie (np. UPO, prezentata)<input class="f" type="file" name="proof" required></label></div><p class="hint">„Wykonano” wymaga daty i załącznika potwierdzającego.</p>`,{ok:'Zamknij termin',onOk:(v,form)=>{
    const file=form.proof.files[0];if(!file){toast('Dodaj załącznik potwierdzający',true);return false}
    return act(async()=>{const doc=await storeFile(d.caseId,file,{});chk(await sb.from('deadlines').update({status:'done',completed_at:v.at,proof_document_id:doc}).eq('id',id))},'Termin zamknięty');
  }});
}
function changeDl(id){
  const d=DB.deadlines.find(x=>x.id===id);
  modal(`Zmień datę: ${d.title}`,`<div class="form"><label>Nowa data<input class="f" type="date" name="final" required value="${d.final}"></label><label>Godzina<input class="f" type="time" name="time" value="${esc(d.time)}"></label><label class="full">Dlaczego?<textarea class="f" name="reason" required minlength="5"></textarea></label></div><p class="hint">Zmiana daty = nowa wersja. Termin ustawowy wymaga ponownego potwierdzenia przez kontrolera.</p>`,
  {onOk:v=>act(async()=>chk(await sb.from('deadlines').update({final_due_date:v.final,due_time:v.time||null,change_reason:v.reason}).eq('id',id)),'Zmieniono datę')});
}
function delDl(id){const d=DB.deadlines.find(x=>x.id===id);askReason('Usuń termin',`Uzasadnienie usunięcia „${d.title}”`,r=>act(async()=>chk(await sb.from('deadlines').update({deleted_at:new Date().toISOString(),delete_reason:r}).eq('id',id)),'Termin usunięty'),{ok:'Usuń'})}
function exportIcs(){
  const cs=myCases(),dls=DB.deadlines.filter(d=>!d.deleted&&d.status!=='done'&&cs.some(c=>c.id===d.caseId));
  const ev=dls.map(d=>{const c=CASE(d.caseId),dt=d.final.replace(/-/g,'');return ['BEGIN:VEVENT',`UID:${d.id}@crm-kancelarii`,`DTSTAMP:${new Date().toISOString().replace(/[-:]/g,'').slice(0,15)}Z`,d.time?`DTSTART:${dt}T${d.time.replace(':','')}00`:`DTSTART;VALUE=DATE:${dt}`,`SUMMARY:${d.title} (${c.number})`,'DESCRIPTION:'+DL_TYPES[d.type]+' — szczegóły w CRM','END:VEVENT'].join('\r\n')});
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//CRM Kancelarii//PL',...ev,'END:VCALENDAR'].join('\r\n')],{type:'text/calendar'}));a.download='terminy.ics';a.click();
  sb.rpc('log_event',{p_action:'eksport.ics',p_target:'Terminy',p_details:`${ev.length} terminów`});
}
function exportCsv(){
  const rows=reportRows();
  const csv='\ufeff'+rows.map(r=>r.map(x=>`"${String(x??'').replace(/"/g,'""')}"`).join(';')).join('\r\n');
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv'}));a.download=`raport-spraw-${rep.from}_${rep.to}.csv`;a.click();
  sb.rpc('log_event',{p_action:'eksport.raport',p_target:'CSV',p_details:`${rows.length-1} spraw · ${rep.from}–${rep.to}`});toast('Eksport zapisany w audycie');
}

/* --- powiadomienia --- */
function openNt(id){const n=DB.notifications.find(x=>x.id===id);if(!n.read)sb.from('notifications').update({read_at:new Date().toISOString()}).eq('id',id).then(()=>{n.read=nowISO();renderShell()});
  if(n.caseId)location.hash=`#/sprawa/${n.caseId}${/termin/i.test(n.title)?'/terminy':/korekt/i.test(n.title)?'/etapy':''}`;else if(n.type==='lead.new')location.hash='#/nowe';else rerender()}
function markAllRead(){actSafe(async()=>chk(await sb.from('notifications').update({read_at:new Date().toISOString()}).eq('recipient_id',ME.id).is('read_at',null)))}

/* --- finanse --- */
function paymentModal(caseId){
  need(isAdmin(),'Wpływy wprowadza Administrator.');
  modal('Nowy wpływ do kancelarii',`<div class="form"><label class="full">Sprawa<select class="f" name="case">${DB.cases.map(c=>`<option value="${c.id}" ${c.id===caseId?'selected':''}>${esc(c.number)} · ${esc(clientName(c))}</option>`).join('')}</select></label>
    <label>Kwota (zł)<input class="f" type="number" step="0.01" min="0.01" name="amount" required></label><label>Data wpływu<input class="f" type="date" name="date" value="${iso(today())}"></label>
    <label>Tytuł<input class="f" name="title" value="Wpłata klienta"></label><label>Wpłacający<input class="f" name="payer"></label></div>`,{onOk:async v=>{
    const p=await act(async()=>chk(await sb.from('payments').insert({case_id:v.case,amount:+v.amount,received_on:v.date,title:v.title||'Wpłata klienta',payer:v.payer||clientName(CASE(v.case))}).select('id').single()),'Zapisano wpływ');
    location.hash='#/finanse/'+p.id;
  }});
}
function allocModal(pid,aid){
  need(isAdmin(),'Podział środków: tylko Administrator.');
  const p=DB.payments.find(x=>x.id===pid),a=aid&&DB.allocations.find(x=>x.id===aid),atts=DB.users.filter(u=>u.role==='att');
  modal(a?'Zmień pozycję podziału':'Nowa pozycja podziału',`<div class="form"><label>Kategoria<select class="f" name="type" id="alT">${Object.entries(ALLOC_TYPES).map(([k,v])=>`<option value="${k}" ${a?.type===k?'selected':''}>${v}</option>`).join('')}</select></label>
    <label id="alA">Pełnomocnik<select class="f" name="att">${atts.map(u=>`<option value="${u.id}" ${a?.recipient===u.id?'selected':''}>${esc(u.name)}</option>`).join('')}</select></label>
    <label id="alR">Odbiorca<input class="f" name="rec" value="${esc(a&&a.type!=='attorney'?a.recipient:'')}"></label>
    <label>Kwota (zł)<input class="f" type="number" step="0.01" min="0" name="amount" required value="${a?.amount??Math.max(0,balance(p))}"></label>
    <label>Status<select class="f" name="status">${Object.entries(ALLOC_ST).map(([k,l])=>`<option value="${k}" ${(a?.status||'planned')===k?'selected':''}>${l}</option>`).join('')}</select></label>
    <label>Podstawa<input class="f" name="basis" value="${esc(a?.basis||'Umowa współpracy')}"></label>
    ${a&&a.status!=='planned'?'<label class="full">Uzasadnienie zmiany<textarea class="f" name="reason" required minlength="5"></textarea></label>':''}</div><p class="hint">Baza pilnuje bilansu: suma nie może przekroczyć wpływu, a status inny niż „planowane” wymaga pełnego podziału.</p>`,{onOk:v=>act(async()=>{
    const row={recipient_type:v.type,recipient_user_id:v.type==='attorney'?v.att:null,recipient_name:v.type==='attorney'?null:(v.rec||null),amount:Math.round(+v.amount*100)/100,status:v.status,basis:v.basis||null,paid_on:v.status==='paid'?(a?.paidOn||iso(today())):null,change_reason:v.reason||null};
    if(a)chk(await sb.from('allocations').update(row).eq('id',a.id));else chk(await sb.from('allocations').insert({...row,payment_id:pid,case_id:p.caseId}));
  },'Zapisano podział')});
  const s=()=>{const t=$('#alT').value;$('#alA').style.display=t==='attorney'?'':'none';$('#alR').style.display=t==='attorney'?'none':''};$('#alT').onchange=s;s();
}
function allocStatus(aid,st){actSafe(async()=>chk(await sb.from('allocations').update({status:st,paid_on:st==='paid'?iso(today()):null,change_reason:'zmiana statusu'}).eq('id',aid)),'Zmieniono status').catch(()=>rerender())}

/* --- ustawienia → Procesy spraw: etapy i listy kontrolne dla nowych spraw (Administrator) --- */
let procSel='std';
SET.procesy=()=>{
  if(!DB.templates[procSel])procSel=DB.procs[0]?.code||'std';
  const T=DB.templates[procSel]||[],cats=DB.categories.filter(c=>c.template===procSel);
  return `<div class="toolbar" style="flex-wrap:wrap">${DB.procs.map(p=>`<button class="btn sm${p.code===procSel?' pri':''}" onclick="procSel='${p.code}';rerender()">${esc(p.name)} <span class="mut small">${(DB.templates[p.code]||[]).length}</span></button>`).join('')}<button class="btn sm" onclick="procNew()">+ Nowy proces</button></div>
  <div class="card"><h3>${esc(DB.procs.find(p=>p.code===procSel)?.name||procSel)} <button class="btn sm pri" onclick="procStageAdd()">+ Etap</button></h3>
    <p class="mut small" style="margin-bottom:10px">Kategorie spraw z tym procesem: ${cats.length?cats.map(c=>catBadge(c.code)).join(' '):'<i>żadna — przypisz w zakładce Kategorie</i>'}</p>
    ${T.map((st,i)=>`<div style="border:1px solid var(--line);border-radius:12px;padding:10px 12px;margin-bottom:8px"><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
      <b style="width:24px">${i+1}.</b><input class="f" style="flex:1;min-width:200px" value="${esc(st.name)}" onchange="procStageSave('${st.id}',{name:this.value})">
      <label class="chk small"><input type="checkbox" ${st.conflict?'checked':''} onchange="procStageSave('${st.id}',{is_conflict_check:this.checked})">kontrola konfliktu</label>
      <button class="btn sm" ${i?'':'disabled'} onclick="procStageMove(${i},-1)">↑</button><button class="btn sm" ${i<T.length-1?'':'disabled'} onclick="procStageMove(${i},1)">↓</button><button class="btn sm del" onclick="procStageDel('${st.id}')">Usuń</button></div>
      <details style="margin-top:6px"><summary class="small mut" style="cursor:pointer">Lista kontrolna (${(st.checklist||[]).length})</summary><textarea class="f" rows="4" style="margin-top:6px" onchange="procStageSave('${st.id}',{checklist:chkFromText(this.value)})">${esc(chkToText(st.checklist))}</textarea></details></div>`).join('')||'<div class="empty">Brak etapów.</div>'}
    <p class="hint">${CHK_HINT} Zmiany dotyczą <b>nowych spraw</b>; w istniejącej sprawie etap zmienisz w jej karcie (Etapy → ✏️). Proces idzie jak dotąd: zatwierdzenie etapu otwiera następny, lista kontrolna podpowiada, co zrobić, ale nie blokuje.</p></div>`;
};
const procStageSave=(id,row)=>actSafe(async()=>chk(await sb.from('process_template_stages').update(row).eq('id',id)),'Zapisano');
function procStageAdd(){const T=DB.templates[procSel]||[],n=Math.max(0,...T.map(s=>s.order))+1;actSafe(async()=>chk(await sb.from('process_template_stages').insert({template:procSel,sort_order:n,name:'Nowy etap'})),'Dodano etap')}
function procStageDel(id){if(!confirm('Usunąć etap z procesu? Dotyczy tylko nowych spraw (istniejące sprawy zachowują swoje etapy).'))return;
  actSafe(async()=>{const r=await sb.from('process_template_stages').delete().eq('id',id);if(r.error&&/foreign key|violates/i.test(r.error.message))throw new Error('Etap jest użyty w istniejących sprawach — zamiast usuwać, zmień jego nazwę albo przenieś na koniec');chk(r)},'Usunięto etap')}
function procStageMove(i,d){const T=DB.templates[procSel],a=T[i],b=T[i+d];if(!a||!b)return;
  actSafe(async()=>{chk(await sb.from('process_template_stages').update({sort_order:-1}).eq('id',a.id));chk(await sb.from('process_template_stages').update({sort_order:a.order}).eq('id',b.id));chk(await sb.from('process_template_stages').update({sort_order:b.order}).eq('id',a.id))},'Zmieniono kolejność')}
function procNew(){modal('Nowy proces spraw',`<div class="form"><label>Kod (małe litery, 2–10)<input class="f" name="code" required pattern="[a-z]{2,10}" placeholder="np. rodo"></label><label>Nazwa<input class="f" name="name" required placeholder="np. Ochrona danych"></label></div><p class="hint">Potem dodaj etapy i przypisz proces kategorii spraw (zakładka Kategorie).</p>`,
  {onOk:v=>act(async()=>{chk(await sb.from('process_templates').insert({code:v.code.toLowerCase(),name:v.name}));procSel=v.code.toLowerCase()},'Dodano proces')})}

/* --- ustawienia: kategorie, waluty, święta --- */
function catModal(code){
  const c=code&&CAT(code);
  modal(c?`Kategoria ${c.code}`:'Nowa kategoria',`<div class="form"><label>Kod<input class="f" name="code" required maxlength="6" pattern="[A-Za-z]{2,6}" value="${esc(c?.code||'')}"></label><label>Kolor<input class="f" type="color" name="color" value="${c?.color||'#7c5cff'}" style="height:38px;padding:3px"></label>
    <label class="full">Nazwa<input class="f" name="name" required value="${esc(c?.name||'')}"></label><label>Proces<select class="f" name="template">${DB.procs.map(p=>`<option value="${p.code}" ${(c?.template||'std')===p.code?'selected':''}>${esc(p.name)}</option>`).join('')}</select></label>
    <label class="chk" style="align-self:end"><input type="checkbox" name="currency" ${c?.currency?'checked':''}>Pole „waluta”</label></div>`,{onOk:v=>act(async()=>{
    const row={code:v.code.toUpperCase(),name:v.name,color_hex:v.color,process_template:v.template,has_currency:!!v.currency};
    if(c)chk(await sb.from('case_categories').update(row).eq('code',c.code));else chk(await sb.from('case_categories').insert({...row,sort_order:DB.categories.length+1}));
  },'Zapisano kategorię')});
}
function moveCat(code,d){const cs=[...DB.categories].sort((a,b)=>a.order-b.order),i=cs.findIndex(c=>c.code===code),j=i+d;
  actSafe(async()=>{chk(await sb.from('case_categories').update({sort_order:cs[j].order}).eq('code',cs[i].code));chk(await sb.from('case_categories').update({sort_order:cs[i].order}).eq('code',cs[j].code))})}
function toggleCat(code){actSafe(async()=>chk(await sb.from('case_categories').update({is_active:!CAT(code).active}).eq('code',code)))}
function addCurrency(v){v=(v||'').trim().toUpperCase();if(v&&!DB.currencies.includes(v))actSafe(async()=>chk(await sb.from('currencies').insert({code:v})))}
function delCurrency(v){actSafe(async()=>chk(await sb.from('currencies').delete().eq('code',v)))}
function renameRst(id,name){actSafe(async()=>chk(await sb.from('process_template_stages').update({name}).eq('id',id)),'Zapisano')}
function delRst(id){if(confirm('Usunąć etap z szablonu? Dotyczy tylko nowych spraw.'))actSafe(async()=>chk(await sb.from('process_template_stages').delete().eq('id',id)))}
function addRst(){const n=Math.max(0,...DB.templates.rst.map(s=>s.order))+1;actSafe(async()=>chk(await sb.from('process_template_stages').insert({template:'rst',sort_order:n,name:'Nowy etap'})))}
function addHoliday(f){const fixed=f.fixed.checked;actSafe(async()=>chk(await sb.from('holidays').insert(fixed?{month_day:f.d.value.slice(5),name:f.n.value}:{day:f.d.value,name:f.n.value})),'Dodano')}
function delHoliday(id){actSafe(async()=>chk(await sb.from('holidays').delete().eq('id',id)))}
{const orig=SET.kategorie;SET.kategorie=()=>orig().replace(/onclick="DB\.currencies=DB\.currencies\.filter\(y=>y!=='([^']*)'\);save\(\);rerender\(\)"/g,`onclick="delCurrency('$1')"`)
  .replace(/<form onsubmit="event\.preventDefault\(\);const v=this\.c\.value[^"]*"/,`<form onsubmit="event.preventDefault();addCurrency(this.c.value)"`)
  .replace(/onchange="DB\.templates\.rst\[(\d+)\]\.name=this\.value;[^"]*"/g,(m,i)=>`onchange="renameRst('${DB.templates.rst[+i].id}',this.value)"`)
  .replace(/onclick="if\(confirm\('Usunąć etap z szablonu\? Dotyczy tylko nowych spraw\.'\)\)\{DB\.templates\.rst\.splice\((\d+),1\);[^"]*"/g,(m,i)=>`onclick="delRst('${DB.templates.rst[+i].id}')"`)
  .replace(/onclick="DB\.templates\.rst\.push\([^"]*"/,`onclick="addRst()"`)}
{const orig=SET.swieta;SET.swieta=()=>orig().replace(/onclick="DB\.holidays\.splice\((\d+),1\);[^"]*"/g,(m,i)=>`onclick="delHoliday('${DB.holidays[+i].id}')"`)
  .replace(/<form onsubmit="event\.preventDefault\(\);const f=this;DB\.holidays\.push[^"]*"/,`<form onsubmit="event.preventDefault();addHoliday(this)"`)}

/* --- użytkownicy i uprawnienia --- */
/* nowe konto pracownika z CRM — funkcja serwera „konta” (klucz serwisowy tylko w Supabase) */
const genPass=()=>{const A='ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789',S='!#%+=?@';const r=crypto.getRandomValues(new Uint32Array(16));let p=[...r].slice(0,13).map(x=>A[x%A.length]).join('');return p.slice(0,6)+S[r[14]%S.length]+p.slice(6)+(r[15]%10)};
function newAccountModal(){
  modal('Nowe konto pracownika',`<div class="form"><label>Imię i nazwisko<input class="f" name="name" required></label><label>E-mail<input class="f" type="email" name="email" required></label>
    <label>Rola<select class="f" name="role">${Object.entries(ROLES).map(([k,l])=>`<option value="${k}" ${k==='office'?'selected':''}>${l}</option>`).join('')}</select></label>
    <label class="chk" style="align-self:end"><input type="checkbox" name="active" checked>Konto aktywne od razu</label>
    <label class="full">Hasło tymczasowe<input class="f code" name="password" required minlength="12" value="${genPass()}"></label></div>
    <p class="hint">Pracownik zmieni hasło przy pierwszym logowaniu; Administrator, pełnomocnik i obsługa techniczna skonfigurują też 2FA. Hasło przekaż osobno (np. telefonicznie), nie tym samym kanałem co adres CRM. Utworzenie konta trafia do audytu.</p>`,
  {ok:'Utwórz konto',onOk:async v=>{if(v.role==='admin'&&!await reauth())return false;
    const r=await sb.functions.invoke('konta',{body:{email:v.email,full_name:v.name,role:v.role,active:!!v.active,password:v.password}});
    let err=r.error?((await r.error.context?.json?.().catch(()=>null))?.error||errMsg(r.error)):r.data?.error;
    if(err){toast(err,true);return false}
    await reload();rerender();selUser=r.data.id;
    setTimeout(()=>modal('Konto utworzone',`<p>Konto <b>${esc(v.email)}</b> (${esc(ROLES[v.role])}) jest gotowe${v.active?'':' — nieaktywne, aktywuj je, gdy pracownik ma zacząć'}.</p>
      <div class="card" style="background:var(--bg2);margin-top:10px"><div class="mut small">Hasło tymczasowe</div><b class="code" style="font-size:1.1rem">${esc(v.password)}</b> <button class="btn sm" type="button" onclick="navigator.clipboard.writeText('${esc(v.password)}').then(()=>toast('Skopiowano'))">Kopiuj</button></div>
      <p class="hint">Adres logowania: ${esc(location.origin+location.pathname)}. Hasło zobaczysz tylko teraz.</p>`,{ok:'Zamknij',cancel:''}),50)}});
}
function userModal(id){
  const u=id&&U(id);
  if(!u)return newAccountModal();
  modal(`Konto — ${u.name}`,`<div class="form"><label>Imię i nazwisko<input class="f" name="name" required value="${esc(u.name||'')}"></label><label>E-mail<input class="f" value="${esc(u.email||'')}" disabled></label>
    <label>Rola<select class="f" name="role">${Object.entries(ROLES).map(([k,l])=>`<option value="${k}" ${u.role===k?'selected':''}>${l}</option>`).join('')}</select></label>
    <label class="chk" style="align-self:end"><input type="checkbox" name="active" ${u.active!==false?'checked':''}>Konto aktywne</label></div><p class="hint">W systemie musi zostać co najmniej jeden aktywny Administrator (pilnuje tego baza). Zmiana trafia do audytu.</p>`,
  {onOk:async v=>{if((u.role==='admin'||v.role==='admin')&&(v.role!==u.role||!!v.active!==(u.active!==false))&&!await reauth())return false;return act(async()=>chk(await sb.from('profiles').update({full_name:v.name.trim(),role:v.role,active:!!v.active}).eq('id',u.id)),'Zapisano konto')}});
}
{const after=ROUTES.ustawienia.after;ROUTES.ustawienia.after=sub=>{after?.(sub);const f=$('#permForm');if(!f)return;
  f.onsubmit=async e=>{e.preventDefault();const u=U(selUser),v=Object.fromEntries(new FormData(f)),ov=DB.overrides[u.id]||{},ups=[],dels=[];
    PERMS.forEach(([k])=>{const nv=v['p_'+k]===''?null:+v['p_'+k],until=v['u_'+k]||null,o=ov[k];
      if(nv===null&&o)dels.push(k);else if(nv!==null&&(!o||o.value!==nv||(o.until||null)!==until))ups.push({user_id:u.id,perm:k.split(':')[0],action:k.includes(':')?'change':'view',level:nv,valid_until:until,reason:(v.reason||'').trim(),granted_by:ME.id,granted_at:new Date().toISOString()})});
    if(!ups.length&&!dels.length)return toast('Brak zmian');
    if((v.reason||'').trim().length<5)return toast('Podaj uzasadnienie zmiany',true);
    if(u.role==='admin'&&!await reauth())return;
    actSafe(async()=>{if(ups.length)chk(await sb.from('permission_overrides').upsert(ups));for(const k of dels)chk(await sb.from('permission_overrides').delete().eq('user_id',u.id).eq('perm',k.split(':')[0]).eq('action',k.includes(':')?'change':'view'))},`Zapisano ${ups.length+dels.length} zmian — działa od razu`)}}}

/* --- system i audyt (wersja na żywo) --- */
window.mfaSet=on=>{if(!confirm(on?'Włączyć ponownie 2FA? Przy następnym logowaniu wszyscy z rolą Administrator, Pełnomocnik i IT podadzą kod z aplikacji (kto nie ma — skonfiguruje).':'Wyłączyć 2FA? Do CRM wystarczy wtedy samo hasło — to osłabia ochronę danych klientów. Używaj tylko tymczasowo.'))return;
  act(async()=>{chk(await sb.rpc('mfa_set',{p_on:on}));MFA_ON=on;renderShell()},on?'2FA włączone':'2FA wyłączone')};
SET.system=()=>{
  const em=DB.emergency;
  return `${isAdmin()?`<div class="card" style="margin-bottom:14px;${MFA_ON?'':'border:1px solid #ff5b5b'}"><h3>🔐 Logowanie dwuetapowe (2FA)</h3><p>${MFA_ON?'<b style="color:var(--good)">Włączone</b> — Administrator, Pełnomocnik i IT logują się hasłem i kodem z aplikacji.':'<b style="color:#ff7b7b">Wyłączone</b> — do CRM wystarczy hasło. Włącz ponownie, gdy tylko problem z logowaniem zostanie rozwiązany.'}</p>
    <button class="btn ${MFA_ON?'del':'pri'}" style="margin-top:8px" onclick="mfaSet(${!MFA_ON})">${MFA_ON?'Wyłącz tymczasowo':'Włącz 2FA'}</button><p class="hint">Zmiana trafia do dziennika audytu. Gdy ktoś stracił telefon z aplikacją, lepiej usunąć tylko jego klucz 2FA (skonfiguruje nowy przy logowaniu) niż wyłączać 2FA wszystkim.</p></div>`:''}<div class="grid g3" style="margin-bottom:14px"><div class="tile"><span>Baza</span><b style="color:var(--good);font-size:1.3rem">Supabase · UE</b><small class="mut">PostgreSQL 17 · RLS · 2FA</small></div>
    <div class="tile"><span>Kopie zapasowe</span><b style="font-size:1.1rem">wg planu Supabase</b><small><a href="https://supabase.com/dashboard/project/eamobnucjsavahpxilrt/database/backups/scheduled" target="_blank" style="color:var(--accent)">Database → Backups</a></small></div>
    <div class="tile"><span>Przypomnienia o terminach</span><b style="font-size:1.1rem">co 15 min</b><small class="mut">pg_cron · run_deadline_reminders()</small></div></div>
  <div class="grid g2" style="align-items:start"><div class="card"><h3>Dostęp awaryjny</h3>${ME.role==='tech'?(em&&em.status==='granted'&&em.until>Date.now()?`<div class="note info">Aktywny do ${fDT(new Date(em.until).toISOString())}</div>`:em&&em.status==='pending'?'<div class="note">Wniosek czeka na zgodę Administratora</div>':`<button class="btn" onclick="askReason('Wniosek o dostęp awaryjny','Powód (np. awaria, której nie da się zdiagnozować bez wglądu)',r=>act(async()=>chk(await sb.from('emergency_access').insert({reason:r})),'Wniosek wysłany'),{ok:'Wyślij',danger:false})">Złóż wniosek</button>`):
      em&&em.status==='pending'?`<div class="note">${esc(U(em.by).name)}: ${esc(em.reason)}</div><div style="margin-top:10px;display:flex;gap:8px"><button class="btn pri sm" onclick="actSafe(async()=>chk(await sb.from('emergency_access').update({status:'granted',decided_by:ME.id,valid_until:new Date(Date.now()+59*60000).toISOString()}).eq('id','${em.id}')),'Zgoda na 60 min')">Zgoda na 60 min</button><button class="btn sm del" onclick="actSafe(async()=>chk(await sb.from('emergency_access').update({status:'rejected',decided_by:ME.id}).eq('id','${em.id}')),'Odmówiono')">Odmów</button></div>`:'<p class="mut">Brak wniosków.</p>'}
    <p class="hint">Wniosek → zgoda Administratora → dostęp czasowy (60 min) → zapis w audycie. Poza tym obsługa techniczna nie odczyta żadnej sprawy, dokumentu ani rozliczenia — pilnuje tego baza.</p></div>
  <div class="card"><h3>Konfiguracja</h3><div class="small" style="line-height:1.9">
    <a href="https://supabase.com/dashboard/project/eamobnucjsavahpxilrt/auth/users" target="_blank" style="color:var(--accent)">Użytkownicy (Supabase Auth)</a><br>
    <a href="https://supabase.com/dashboard/project/eamobnucjsavahpxilrt/logs/explorer" target="_blank" style="color:var(--accent)">Logi techniczne</a><br>
    <a href="https://supabase.com/dashboard/project/eamobnucjsavahpxilrt/storage/buckets/akta" target="_blank" style="color:var(--accent)">Magazyn akt</a></div>
    <p class="hint">Test odtwarzania kopii: co kwartał na osobnym projekcie testowym (procedura w SUPABASE.md).</p></div></div>`;
};
{const orig=SET.audyt;SET.audyt=()=>orig().replace(/onclick="const r=verifyAudit\(\);[^"]*"/,`onclick="verifyAuditLive()"`).replace(/<button class="btn sm" onclick="toast\('UPDATE\/DELETE odrzucone[^"]*">Test: edytuj wpis<\/button>/,`<button class="btn sm" onclick="tryEditAudit()">Test: edytuj wpis</button>`)}
async function verifyAuditLive(){try{const r=chk(await sb.rpc('verify_audit_chain'))[0];toast(r.ok?`Łańcuch skrótów poprawny (${r.checked} wpisów)`:`Wykryto manipulację przy wpisie #${r.broken_at}`,!r.ok)}catch(e){toast(errMsg(e),true)}}
async function tryEditAudit(){const r=await sb.from('audit_log').update({details:'test'}).eq('id',1).select('id');toast(r.error?'Baza odrzuciła zmianę: '+errMsg(r.error):(r.data?.length?'UWAGA: zmiana przeszła!':'Baza odrzuciła zmianę — dziennik przyjmuje tylko dopisywanie'),!r.error&&r.data?.length)}

/* =====================================================================
   UZUPEŁNIENIA SPECYFIKACJI (migracja 004): reguły powiadomień, zastępstwa,
   harmonogram przypomnień, potwierdzenie hasłem i 2FA, raporty, wylogowanie
   po bezczynności, kolejność kategorii przeciąganiem
   ===================================================================== */
{const base=reload;reload=async o=>{await base(o);const need=EXTRA_TABLES.filter(t=>!o||!RAW[t]||o.includes(t));(await Promise.all(need.map(t=>fetchAll(t)))).forEach((r,i)=>RAW[need[i]]=r);
  DB.notifRules=RAW.notification_rules;DB.substitutes=RAW.user_substitutes;DB.reminderRules=RAW.deadline_reminder_rules}}
SET_TABS.splice(SET_TABS.findIndex(t=>t[0]==='system'),0,['powiadomienia','Powiadomienia',()=>isAdmin()],['przypomnienia','Przypomnienia o terminach',()=>isAdmin()]);
const NR_ORDER=['case.new','lead.new','team.change','deadline.new','deadline.approaching','deadline.overdue','document.new','correction.request','correction.decided','payment.new','fee.success','fee.change','case.closed','perm.change'];
const NR_GROUPS={admin:'Administrator',team:'Zespół sprawy',lead:'Pełnomocnik prowadzący',finance:'Uprawnieni do finansów',new_cases:'Obsługa zgłoszeń'};
SET.powiadomienia=()=>{
  const L=(DB.notifRules||[]).slice().sort((a,b)=>NR_ORDER.indexOf(a.event_type)-NR_ORDER.indexOf(b.event_type));
  return `<div class="card"><h3>Reguły powiadomień</h3>${L.length?`<div class="tw"><table><tr><th>Zdarzenie</th><th>Odbiorcy z ról i przypisań</th><th>Dodatkowi odbiorcy</th><th>Kanały</th><th>Włączone</th></tr>
    ${L.map(r=>`<tr><td><b>${esc(r.label)}</b><br><small class="mut">${esc(r.event_type)}</small></td><td class="small">${esc(r.default_recipients)}</td>
      <td>${Object.entries(NR_GROUPS).map(([g,l])=>`<label class="chk" style="font-size:.8rem!important;margin:2px 0"><input type="checkbox" ${r.extra_groups.includes(g)?'checked':''} onchange="nrGroup('${r.event_type}','${g}',this.checked)">${l}</label>`).join('')}</td>
      <td class="small">w CRM<br><span class="mut">e-mail / SMS: po wyborze dostawcy</span></td>
      <td>${r.locked?'<span class="badge b-good" title="Powiadomień o terminach nie można wyłączyć">zawsze</span>':`<label class="chk"><input type="checkbox" ${r.enabled?'checked':''} onchange="nrToggle('${r.event_type}',this.checked)">tak</label>`}</td></tr>`).join('')}</table></div>`
    :'<div class="note">Brak reguł w bazie — wdróż migrację 004.</div>'}
    <p class="hint">Odbiorca dostaje tylko powiadomienia ze spraw, do których ma dostęp. Powiadomień o terminach nie można wyłączyć. Każda zmiana reguły trafia do audytu.</p></div>`;
};
const nrGroup=(ev,g,on)=>{const r=DB.notifRules.find(x=>x.event_type===ev),gs=on?[...new Set([...r.extra_groups,g])]:r.extra_groups.filter(x=>x!==g);actSafe(async()=>chk(await sb.from('notification_rules').update({extra_groups:gs}).eq('event_type',ev)),'Zapisano regułę')};
const nrToggle=(ev,on)=>actSafe(async()=>chk(await sb.from('notification_rules').update({enabled:on}).eq('event_type',ev)),on?'Włączono powiadomienia':'Wyłączono powiadomienia');
SET.przypomnienia=()=>`<div class="card" style="max-width:900px"><h3>Harmonogram przypomnień o terminach</h3>${(DB.reminderRules||[]).length?`<form id="rrForm"><div class="tw"><table><tr><th>Typ terminu</th><th>Przypomnienia (dni przed terminem)</th><th>Kontroler od</th><th>Pełnomocnik prowadzący od</th></tr>
  ${['statutory','court','internal'].map(t=>{const r=DB.reminderRules.find(x=>x.type===t)||{offsets:[14,7,3,1,0],controller_from:7,lead_from:3};return `<tr><td><b>${DL_TYPES[t]}</b></td><td><input class="f" name="o_${t}" value="${r.offsets.join(', ')}" required></td><td><input class="f" type="number" min="0" max="60" name="c_${t}" value="${r.controller_from}" style="width:80px"> dni</td><td><input class="f" type="number" min="0" max="60" name="l_${t}" value="${r.lead_from}" style="width:80px"> dni</td></tr>`}).join('')}</table></div>
  <div class="mfoot"><button class="btn pri">Zapisz harmonogram</button></div></form>`:'<div class="note">Brak harmonogramu w bazie — wdróż migrację 004.</div>'}
  <p class="hint">Liczby oddzielone przecinkami, np. 14, 7, 3, 1, 0 (0 = dzień terminu). Odpowiedzialny dostaje każde przypomnienie, kontroler i pełnomocnik prowadzący — od wskazanego progu. Po terminie: codzienna eskalacja do odpowiedzialnego, prowadzącego i Administratora, aż do oznaczenia „Wykonano”. Zmiana działa od następnego sprawdzenia (co 15 min).</p></div>`;
{const orig=SET.uzytkownicy;SET.uzytkownicy=()=>{const h=orig();if(!isAdmin()||!DB.substitutes)return h;const u=U(selUser),list=DB.substitutes.filter(x=>x.user_id===u.id||x.substitute_id===u.id).sort((a,b)=>b.date_from.localeCompare(a.date_from));
  return h+`<div class="card" style="margin-top:14px"><h3>Zastępstwa · ${esc(u.name)} <button class="btn sm" onclick="subModal('${u.id}')">+ Zastępstwo</button></h3>
    ${list.map(x=>`<div class="dl"><div class="when">${fD(x.date_from)} – ${fD(x.date_to)}</div><div class="what"><b>${x.user_id===u.id?'Zastępca: '+esc(U(x.substitute_id).name):'Zastępuje: '+esc(U(x.user_id).name)}</b><small>${esc(x.reason||'')}${x.date_to<iso(today())?' · zakończone':''}</small></div><button class="btn sm del" onclick="subDel('${x.id}')">✕</button></div>`).join('')||'<p class="mut small">Brak zastępstw.</p>'}
    <p class="hint">W okresie zastępstwa powiadomienia tej osoby trafiają też do zastępcy (z dopiskiem „Zastępstwo za”). Zastępca otwiera sprawy tylko z własnym dostępem — w razie potrzeby dodaj go do zespołu sprawy.</p></div>`}}
function subModal(uid){modal('Nowe zastępstwo · '+U(uid).name,`<div class="form"><label>Zastępca<select class="f" name="s" required>${DB.users.filter(x=>x.id!==uid&&x.active!==false&&x.role!=='tech').map(x=>`<option value="${x.id}">${esc(x.name)} (${esc(ROLES[x.role]||x.role)})</option>`).join('')}</select></label>
  <label>Od<input class="f" type="date" name="f" value="${iso(today())}" required></label><label>Do<input class="f" type="date" name="t" required></label><label class="full">Powód<input class="f" name="r" placeholder="np. urlop"></label></div>`,
  {onOk:v=>act(async()=>chk(await sb.from('user_substitutes').insert({user_id:uid,substitute_id:v.s,date_from:v.f,date_to:v.t,reason:v.r||''})),'Dodano zastępstwo')})}
const subDel=id=>{if(confirm('Usunąć zastępstwo?'))actSafe(async()=>chk(await sb.from('user_substitutes').delete().eq('id',id)),'Usunięto zastępstwo')};
/* ponowne potwierdzenie hasłem i 2FA (zmiana uprawnień Administratora; baza sprawdza świeżość) */
function reauth(){return new Promise(res=>{modal('Potwierdź hasłem i 2FA',`<p class="small mut" style="margin-bottom:10px">Zmiana uprawnień Administratora wymaga ponownego potwierdzenia hasłem i kodem z aplikacji (ważne 5 minut).</p>
  <div class="form"><label>Hasło<input class="f" type="password" name="pw" required autocomplete="current-password"></label><label>Kod 2FA<input class="f" name="code" required pattern="\\d{6}" inputmode="numeric" maxlength="6" autocomplete="one-time-code"></label></div>`,
  {ok:'Potwierdź',onOk:async v=>{const r=await sb.auth.signInWithPassword({email:ME.email,password:v.pw});if(r.error)throw new Error('Nieprawidłowe hasło');
    if(!MFA_ON){setTimeout(()=>res(true),30);return}
    const f=(await sb.auth.mfa.listFactors()).data,t=(f?.totp||[]).find(x=>x.status==='verified');if(!t)throw new Error('Brak skonfigurowanego 2FA');
    const m=await sb.auth.mfa.challengeAndVerify({factorId:t.id,code:v.code});if(m.error)throw new Error('Nieprawidłowy kod 2FA');setTimeout(()=>res(true),30)}})})}
/* raporty: wiersze, XLSX, PDF, widok aplikanta */
function reportRows(){return [['Nr sprawy','Kategoria','Klient','Status','Pełnomocnik','Data przyjęcia','Wartość sporu']].concat(myCases().filter(c=>(!rep.cat||c.category===rep.cat)&&(!rep.att||leadOf(c)?.userId===rep.att)&&(!rep.st||c.status===rep.st)).map(c=>[c.number,c.category,clientName(c),CASE_STATUS[c.status],U(leadOf(c)?.userId).name,c.openedAt,c.value]))}
async function exportXlsx(){try{
  if(!window.XLSX)await new Promise((ok,no)=>{const x=document.createElement('script');x.src='https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';x.integrity='sha384-vtjasyidUo0kW94K5MXDXntzOJpQgBKXmE7e2Ga4LG0skTTLeBi97eFAXsqewJjw';x.crossOrigin='anonymous';x.onload=ok;x.onerror=()=>no(new Error('Nie udało się wczytać biblioteki XLSX'));document.head.appendChild(x)});
  const rows=reportRows(),wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet(rows),'Sprawy');
  const dl=[['Termin','Sprawa','Typ','Data','Status']].concat(DB.deadlines.filter(d=>!d.deleted&&d.final>=rep.from&&d.final<=rep.to&&canCase(CASE(d.caseId))).map(d=>[d.title,CASE(d.caseId)?.number||'',DL_TYPES[d.type],d.final,dlStatus(d).label]));
  XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet(dl),'Terminy');XLSX.writeFile(wb,`raport-${rep.from}_${rep.to}.xlsx`);
  sb.rpc('log_event',{p_action:'eksport.raport',p_target:'XLSX',p_details:`${rows.length-1} spraw · ${rep.from}–${rep.to}`});toast('Eksport zapisany w audycie')}catch(e){toast(errMsg(e),true)}}
function exportPdf(){sb.rpc('log_event',{p_action:'eksport.raport',p_target:'PDF',p_details:`${rep.from}–${rep.to}`});toast('W oknie drukowania wybierz „Zapisz jako PDF”');setTimeout(()=>window.print(),400)}
function ownReport(inR){
  const es=DB.entries.filter(e=>!e.deleted&&e.performedBy===ME.id&&inR(String(e.performedOn||e.created||'').slice(0,10))),ds=DB.deadlines.filter(d=>!d.deleted&&d.responsible===ME.id&&inR(d.final));
  return `<div class="grid g2" style="margin-top:14px;align-items:start"><div class="card"><h3>Moje czynności w okresie (${es.length})</h3>${es.map(e=>`<div class="dl"><div class="when">${fD(e.performedOn||e.created)}</div><div class="what"><b>${esc(e.title)}</b><small>${esc(CASE(e.caseId)?.number||'')} · ${esc(e.kind||e.type||'')}</small></div></div>`).join('')||'<p class="mut small">brak</p>'}</div>
    <div class="card"><h3>Moje terminy w okresie (${ds.length})</h3>${ds.map(dlRow).join('')||'<p class="mut small">brak</p>'}</div></div>`;
}
/* ustawienia: zapis harmonogramu, przeciąganie kategorii */
{const after=ROUTES.ustawienia.after;ROUTES.ustawienia.after=sub=>{after?.(sub);
  const f=$('#rrForm');if(f)f.onsubmit=e=>{e.preventDefault();const v=Object.fromEntries(new FormData(f)),ups=[];
    for(const t of ['statutory','court','internal']){const o=[...new Set(String(v['o_'+t]).split(/[\s,;]+/).filter(Boolean).map(Number))].filter(n=>Number.isInteger(n)&&n>=0&&n<=60).sort((a,b)=>b-a);
      if(!o.length)return toast('Podaj co najmniej jedno przypomnienie: '+DL_TYPES[t],true);ups.push([t,{offsets:o,controller_from:+v['c_'+t]||0,lead_from:+v['l_'+t]||0}])}
    actSafe(async()=>{for(const [t,r] of ups)chk(await sb.from('deadline_reminder_rules').update(r).eq('type',t))},'Zapisano harmonogram')};
  if((sub||'kategorie')==='kategorie'&&isAdmin())$$('.content tr').forEach(tr=>{const b=tr.querySelector('[onclick^="catModal(\'"]');if(!b)return;const code=b.getAttribute('onclick').match(/catModal\('([^']+)'/)[1];
    tr.draggable=true;tr.style.cursor='grab';tr.title='Przeciągnij, aby zmienić kolejność';tr.ondragstart=e=>e.dataTransfer.setData('text/plain',code);tr.ondragover=e=>e.preventDefault();tr.ondrop=e=>{e.preventDefault();catDrop(e.dataTransfer.getData('text/plain'),code)}});
}}
function catDrop(from,to){if(!from||from===to)return;const cs=[...DB.categories].sort((a,b)=>a.order-b.order).map(c=>c.code),i=cs.indexOf(from),j=cs.indexOf(to);cs.splice(i,1);cs.splice(cs.indexOf(to)+(i<j?1:0),0,from);
  actSafe(async()=>{for(const [k,code] of cs.entries())if(CAT(code).order!==k+1)chk(await sb.from('case_categories').update({sort_order:k+1}).eq('code',code))},'Zmieniono kolejność kategorii')}
/* wylogowanie po bezczynności (§12: wygasanie sesji) */
const IDLE_MIN=30;let idleAt=Date.now();['mousemove','keydown','click','scroll','touchstart'].forEach(ev=>addEventListener(ev,()=>{idleAt=Date.now()},{passive:true}));
setInterval(()=>{if(ME&&Date.now()-idleAt>IDLE_MIN*60000){idleAt=Date.now();$('#logout').click();setTimeout(()=>toast(`Wylogowano po ${IDLE_MIN} min bezczynności`),500)}},30000);

/* --- start --- */
let startedOnce=false;
sb.auth.onAuthStateChange((ev)=>{if(ev==='PASSWORD_RECOVERY'){$('#login').style.display='grid';$('#app').style.display='none';loginView('newpass')}});
addEventListener('DOMContentLoaded',async()=>{   // po wczytaniu wszystkich skryptów
  if(/type=recovery/.test(location.hash))return; // obsłuży onAuthStateChange
  const {data:{session}}=await sb.auth.getSession();
  if(session)await afterSignIn();else loginView('password');
});
setInterval(async()=>{if(ME&&DB&&document.visibilityState==='visible'){const r=await sb.from('notifications').select('id').eq('recipient_id',ME.id).is('read_at',null);if(!ME||!DB)return;const n=r.data?.length||0;if(n!==DB.notifications.filter(x=>x.recipient===ME.id&&!x.read).length){await reload();if(ME&&DB)renderShell()}}},30000); // liczniki „na żywo”

