/* =====================================================================
   WNIOSEK O DOFINANSOWANIE — karta sprawy → 📑 Wniosek (sprawy z procesem „Dotacje i granty”).
   Sekcje: Nabór i tryb · Opis zadania · Harmonogram i rezultaty · Budżet · Kontrola i przegląd · Dokumenty.
   • Budżet: pozycje w PLN albo EUR — przeliczenie po kursie średnim NBP (tabela A) z wybranego dnia,
     z numerem tabeli i datą; zapasowo średnia miesięczna z prawo/kursy.json (tylko orientacyjnie).
   • Kontrola formalna (automatycznie): braki, daty, sumy budżetu, limity naboru, wkład własny,
     koszty administracyjne, termin naboru, limity art. 19a (od 1.09.2026: 20 000 zł; wcześniej 10 000 zł / 90 dni).
   • Przegląd okiem oceniającego: lista do odklikania + 5 najpoważniejszych słabości (błędy formalne na górze).
   • Dokumenty: wzory urzędowe — oferta (zał. 1 do rozp. Dz.U. 2018 poz. 2057), oferta uproszczona
     (zał. 1 do rozp. Dz.U. 2018 poz. 2055), sprawozdanie (zał. 5 do 2057) i sprawozdanie uproszczone
     (zał. 2 do 2055) — DOCX / wydruk / zapis w dokumentach sprawy (silnik crm/pisma.js).
   • Punkty listy kontrolnej etapów: [kontrola] i [przeglad] zaznaczają się same (migracja 020).
   Dane: tabela grant_apps (migracja 020); bez migracji — szkic tylko w tej przeglądarce.
   ===================================================================== */
(()=>{
const LIMIT19A_OD='2026-09-01';   // Dz.U. 2026 poz. 1040: nowe brzmienie art. 19a
const SEC=[['nabor','Nabór i tryb'],['opis','Opis zadania'],['harm','Harmonogram i rezultaty'],['budzet','Budżet'],['kontrola','Kontrola i przegląd'],['dok','Dokumenty']];
const PRZ=[['cel','Problem i cel są jasno opisane i poparte danymi o grupie docelowej'],['logika','Działania logicznie prowadzą do rezultatów — harmonogram, rezultaty i budżet są spójne'],
  ['rezultaty','Rezultaty są mierzalne: wartość docelowa i sposób sprawdzenia'],['koszty','Każdy koszt wynika z działania, ceny są rynkowe, brak kosztów niekwalifikowalnych'],
  ['kryteria','Treść odpowiada na każde kryterium oceny z regulaminu / ogłoszenia'],['potencjal','Doświadczenie i zasoby oferenta pasują do skali zadania'],
  ['trwalosc','Opisana trwałość rezultatów po zakończeniu zadania'],['zalaczniki','Załączniki i oświadczenia kompletne; podpisują osoby uprawnione według KRS / ewidencji']];
const WN={sec:{},st:{},brak:false};   // st[caseId] = {W, at, by, dirty, loaded, err}
const today=()=>new Date().toISOString().slice(0,10);
const n2=v=>Math.round((+v||0)*100)/100;
const zl2=v=>(+v||0).toLocaleString('pl-PL',{minimumFractionDigits:2,maximumFractionDigits:2});
const pct=(a,b)=>b?Math.round(a/b*10000)/100:0,pf=(a,b)=>String(pct(a,b)).replace('.',',');
const dotCase=c=>DB.categories.find(k=>k.code===c.category)?.template==='dot'||c.category==='DOT';
const canEdit=c=>isAdmin()||caseFlags(c).actionsChange;

/* --- zakładka w karcie sprawy --- */
TABS.push(['wniosek','Wniosek']);
CASE_GROUPS.find(g=>g.k.includes('analiza'))?.k.push('wniosek');
TAB_EXT.wniosek=(c,f)=>f.actions&&dotCase(c);
Object.assign(TAB_TIPS,{wniosek:'Wniosek o dofinansowanie / oferta: budżet z kursem NBP, kontrola formalna, przegląd, wzory urzędowe (DOCX).'});
RPC_TABLES.grant_app_save=['case_history'];
Object.assign(AUTO_CHK,{kontrola:'kontrola formalna wniosku bez błędów',przeglad:'przegląd wniosku zakończony'});
AUTO_EXT.kontrola=c=>{const s=WN.st[c.id];return !!(s?.loaded&&s.at&&(s.W.koszty||[]).length&&!checks(s.W,c).some(x=>x.l==='err'))};
AUTO_EXT.przeglad=c=>{const s=WN.st[c.id];return !!(s?.loaded&&s.W.prz?.at&&PRZ.every(([k])=>s.W.prz.c?.[k]))};

const blank=c=>{const k=CLIENT(c.clientId)||{},d=c.leadData?.dotacje||{};
  return {tryb:(d.sciezki||[]).some(p=>p.id==='a19a'&&p.st==='tak')?'19a':'konkurs',organ:'',rodzaj:'',nabor:{},
    oferent:{nazwa:`${k.first||''} ${k.last||''}`.trim(),adres:k.address||'',email:k.email||'',tel:k.phone||''},
    tytul:'',od:'',do:'',miejsce:'',opis:d.opis||'',grupa:'',harm:[],rezOpis:'',rez:[],dosw:'',zasoby:'',inne:'',
    koszty:[],zrodla:{wf:0,wn:0,odb:0},kurs:{reg:'dzien'},prz:{c:{},sl:['','','','','']}}};
const LP={};   // wczytywanie w toku (jedno na sprawę)
function load(c,force){
  if(WN.st[c.id]?.loaded&&!force)return Promise.resolve(WN.st[c.id]);
  if(!LP[c.id])LP[c.id]=load1(c).finally(()=>{delete LP[c.id]});
  return LP[c.id];
}
async function load1(c){
  const st={W:blank(c),loaded:false,dirty:false};
  try{const r=await sb.from('grant_apps').select('data,updated_at,updated_by').eq('case_id',c.id).maybeSingle();if(r.error)throw r.error;
    if(r.data){st.W={...blank(c),...r.data.data};st.at=r.data.updated_at;st.by=r.data.updated_by}WN.brak=false}
  catch(e){WN.brak=/grant_apps|relation|schema cache|does not exist/i.test(e.message||'');st.err=WN.brak?'':errMsg(e);
    try{const l=JSON.parse(localStorage.getItem('crm.wniosek.'+c.id));if(l)st.W={...blank(c),...l}}catch(_){}}
  st.loaded=true;WN.st[c.id]=st;return st;
}
/* wczytanie przy otwarciu sprawy dotacyjnej — punkty [kontrola] / [przeglad] w etapach */
const origAfter=ROUTES.sprawa.after;
ROUTES.sprawa.after=(id,tab)=>{origAfter?.(id,tab);const c=CASE(id);if(!c||!dotCase(c)||!caseFlags(c).actions)return;
  if(!WN.st[id]?.loaded)load(c).then(()=>{if(location.hash.startsWith('#/sprawa/'+id))rerender()})};

/* --- obliczenia --- */
function line(k,W){const il=+k.il||0,cena=+k.cena||0,kurs=k.wal==='EUR'?(+W.kurs?.mid||0):1,raz=n2(il*cena*kurs),dot=k.dot===''||k.dot==null?raz:Math.min(n2(k.dot),raz);return{raz,dot,inne:n2(raz-dot)}}
function sums(W){const L=(W.koszty||[]).map(k=>({k,...line(k,W)}));
  const tot=n2(L.reduce((s,x)=>s+x.raz,0)),dot=n2(L.reduce((s,x)=>s+x.dot,0)),adm=n2(L.filter(x=>x.k.typ==='adm').reduce((s,x)=>s+x.raz,0));
  const Z=W.zrodla||{},wf=n2(Z.wf),wn=n2(Z.wn),odb=n2(Z.odb),inne=n2(tot-dot);
  return{L,tot,dot,adm,wf,wn,odb,inne,wklad:n2(wf+wn),roz:n2(inne-(wf+wn+odb))}}
const days=(a,b)=>Math.round((new Date(b)-new Date(a))/864e5)+1;

/* kontrola formalna: l = err | warn | ok */
function checks(W,c){
  const R=[],E=t=>R.push({l:'err',t}),Wn=t=>R.push({l:'warn',t}),O=t=>R.push({l:'ok',t}),S=sums(W),N=W.nabor||{},u=W.tryb==='19a',T=today();
  if(!W.organ)E('Brak organu, do którego kierowana jest oferta / wniosek (sekcja „Nabór i tryb”).');
  if(!W.tytul)E('Brak tytułu zadania.');
  if(!W.od||!W.do)E('Brak terminu realizacji (data rozpoczęcia i zakończenia).');else if(W.od>W.do)E('Data rozpoczęcia jest późniejsza niż data zakończenia.');
  if(!(W.opis||'').trim())E('Brak syntetycznego opisu zadania.');
  if(!u&&!(W.harm||[]).length)E('Brak planu i harmonogramu działań.');
  if(!(W.rez||[]).length)E('Brak rezultatów z wartością docelową.');
  if(!(W.koszty||[]).length)E('Brak pozycji budżetu.');
  (W.koszty||[]).forEach((k,i)=>{if(!(k.n||'').trim())E(`Budżet, poz. ${i+1}: brak nazwy kosztu.`);if(!(+k.il>0)||!(+k.cena>0))E(`Budżet, poz. ${i+1}${k.n?` („${k.n}”)`:''}: liczba jednostek i koszt jednostkowy muszą być większe od zera.`);
    if(k.dot!==''&&k.dot!=null&&+k.dot>line(k,W).raz)E(`Budżet, poz. ${i+1}: kwota z dotacji większa niż wartość pozycji.`)});
  if((W.koszty||[]).some(k=>k.wal==='EUR')&&!(+W.kurs?.mid>0))E('Pozycje w EUR bez kursu NBP — pobierz kurs w sekcji „Budżet”.');
  if(Math.abs(S.roz)>=0.01)E(`Źródła finansowania nie sumują się: koszty poza dotacją ${zl2(S.inne)} zł, wpisane wkłady i świadczenia ${zl2(S.wf+S.wn+S.odb)} zł (różnica ${zl2(S.roz)} zł).`);
  if(+N.kwotaMax&&S.dot>+N.kwotaMax)E(`Wnioskowana dotacja ${zl2(S.dot)} zł przekracza maksimum naboru (${zl2(N.kwotaMax)} zł).`);
  if(+N.kwotaMin&&S.dot<+N.kwotaMin)E(`Wnioskowana dotacja ${zl2(S.dot)} zł jest niższa niż minimum naboru (${zl2(N.kwotaMin)} zł).`);
  if(+N.wkladMin&&pct(S.wklad,S.tot)<+N.wkladMin)E(`Wkład własny ${pf(S.wklad,S.tot)}% — regulamin wymaga co najmniej ${N.wkladMin}%.`);
  if(+N.adminMax&&pct(S.adm,S.tot)>+N.adminMax)E(`Koszty administracyjne ${pf(S.adm,S.tot)}% — limit naboru to ${N.adminMax}%.`);
  if(N.termin){const d=days(T,N.termin)-1;if(d<0&&!W.zlozono)E(`Termin naboru minął (${N.termin}).`);else if(d<=7&&!W.zlozono)Wn(`Do końca naboru ${d===0?'zostaje dziś':d===1?'został 1 dzień':`zostało ${d} dni`} (${N.termin}).`)}
  if(u){const stary=(N.dataZlozenia||T)<LIMIT19A_OD,lim=stary?10000:20000;
    if(S.dot>lim)E(`Tryb art. 19a: dofinansowanie ${zl2(S.dot)} zł przekracza limit ${lim.toLocaleString('pl-PL')} zł${stary?' (oferta złożona przed 1.09.2026 — dawne brzmienie)':''}.`);
    if(stary&&W.od&&W.do&&days(W.od,W.do)>90)E('Tryb art. 19a w dawnym brzmieniu (oferta przed 1.09.2026): zadanie nie może trwać dłużej niż 90 dni.');
    Wn('Art. 19a: zlecić może tylko organ wykonawczy JST; łącznie do 40 000 zł rocznie od tej samej JST dla tej samej organizacji — sprawdź wcześniejsze zlecenia w tym roku.');
    if(!stary&&W.od&&W.do&&days(W.od,W.do)>90)Wn('Uproszczony wzór oferty (Dz.U. 2018 poz. 2055) nadal zawiera przypis o 90 dniach, choć ustawa od 1.09.2026 tego limitu nie przewiduje — warto to wyjaśnić z urzędem.');}
  if(W.tryb==='konkurs'&&S.tot&&!S.wn)Wn('Od 1.09.2026 przy wsparciu realizacji zadania organizacja zapewnia wkład rzeczowy lub osobowy (art. 5 ust. 4a) — chyba że ogłoszenie pozwala zastąpić go środkami finansowymi.');
  if(W.od&&W.od<T&&!W.zlozono)Wn('Data rozpoczęcia zadania jest w przeszłości.');
  if(!W.oferent?.krs)Wn('Brak numeru KRS lub innej ewidencji oferenta.');
  if(W.kurs?.mid&&W.kurs.eff&&days(W.kurs.eff,T)>31)Wn(`Kurs EUR z ${W.kurs.eff} — sprawdź, z jakiego dnia wymaga go regulamin.`);
  if(W.kurs?.src==='miesieczny')Wn('Kurs EUR to średnia miesięczna (tylko orientacyjnie) — pobierz kurs dzienny NBP.');
  if(!R.some(x=>x.l==='err'))O('Kontrola formalna bez błędów.');
  if(S.tot)O(`Budżet: ${zl2(S.tot)} zł, dotacja ${zl2(S.dot)} zł (${pf(S.dot,S.tot)}%), wkład własny ${zl2(S.wklad)} zł (${pf(S.wklad,S.tot)}%).`);
  return R;
}

/* --- kurs NBP --- */
const addD=(d,n)=>{const x=new Date(d+'T12:00:00Z');x.setUTCDate(x.getUTCDate()+n);return x.toISOString().slice(0,10)};
async function nbpRate(date,reg){
  const end=reg==='poprzedni'?addD(date,-1):date,start=addD(end,-10);
  try{const r=await fetch(`https://api.nbp.pl/api/exchangerates/rates/a/eur/${start}/${end}/?format=json`,{cache:'no-store'});if(!r.ok)throw new Error('NBP '+r.status);
    const j=await r.json(),x=j.rates[j.rates.length-1];return{mid:x.mid,no:x.no,eff:x.effectiveDate,src:'nbp'}}
  catch(e){const k=await fetch('prawo/kursy.json',{cache:'no-cache'}).then(r=>r.ok?r.json():null).catch(()=>null),m=k?.waluty?.EUR?.[end.slice(0,7)];
    if(m)return{mid:m[0],no:'średnia miesięczna '+end.slice(0,7),eff:end,src:'miesieczny'};throw new Error('Nie udało się pobrać kursu NBP: '+e.message)}
}

/* --- pola formularza --- */
const get=(o,p)=>p.split('.').reduce((a,k)=>a==null?a:a[k],o);
function set(o,p,v){const ks=p.split('.');let x=o;ks.slice(0,-1).forEach((k,i)=>{if(x[k]==null)x[k]=/^\d+$/.test(ks[i+1])?[]:{};x=x[k]});x[ks[ks.length-1]]=v}
const ro=c=>canEdit(c)?'':'disabled';
function F(c,W,p,l,o={}){const v=get(W,p)??'',t=o.type||'text',cls=o.full?'full':'';
  const ctl=o.rows?`<textarea class="f" data-k="${p}" rows="${o.rows}" ${ro(c)} placeholder="${esc(o.ph||'')}">${esc(v)}</textarea>`
    :o.opts?`<select class="f" data-k="${p}" ${ro(c)}>${o.opts.map(([k,n])=>`<option value="${k}" ${String(v)===k?'selected':''}>${esc(n)}</option>`).join('')}</select>`
    :`<input class="f" type="${t}" data-k="${p}" value="${esc(v)}" ${t==='number'?'step="any" min="0"':''} ${ro(c)} placeholder="${esc(o.ph||'')}">`;
  return `<label class="${cls}">${l}${o.hint?` <span class="mut small">${o.hint}</span>`:''}${ctl}</label>`}

/* --- widok --- */
CTAB.wniosek=c=>{
  const s=WN.st[c.id];
  if(!s?.loaded){load(c).then(()=>{if(location.hash.startsWith('#/sprawa/'+c.id))rerender()});return '<div class="empty">Wczytywanie wniosku…</div>'}
  const W=s.W,sec=WN.sec[c.id]||'nabor',E=canEdit(c),ch=checks(W,c),ne=ch.filter(x=>x.l==='err').length;
  const nav=`<div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px">${SEC.map(([k,l])=>`<button class="btn sm${k===sec?' pri':''}" onclick="wnSec('${c.id}','${k}')">${l}${k==='kontrola'?` <span class="badge ${ne?'b-bad':'b-good'}" id="wnNe">${ne||'✓'}</span>`:''}</button>`).join('')}</div>`;
  const bar=`<div class="card" style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;padding:10px 14px"><b>📑 Wniosek o dofinansowanie</b>
    <span class="mut small" id="wnState">${s.dirty?'<span class="badge b-warn">niezapisane zmiany</span>':s.at?`zapisano ${fDT(s.at)}${s.by?' · '+esc(U(s.by).name):''}`:'jeszcze nie zapisano'}</span><span style="flex:1"></span>
    ${E?`<button class="btn sm pri" onclick="wnSave('${c.id}')" ${WN.brak?'title="Bez migracji 020 — zapis tylko w tej przeglądarce"':''}>💾 Zapisz</button>`:'<span class="mut small">tylko do odczytu</span>'}</div>
    ${WN.brak?'<div class="note" style="margin-bottom:12px">⚠️ Brak tabeli wniosków w bazie (migracja 020) — wniosek zapisuje się tylko w tej przeglądarce.</div>':''}${s.err?`<div class="note" style="margin-bottom:12px">⚠️ ${esc(s.err)}</div>`:''}`;
  return bar+nav+`<div id="wnBody">${VW[sec](c,W,s)}</div>`;
};
const VW={};
VW.nabor=(c,W)=>`<div class="card"><h3>Tryb i adresat</h3><div class="form">
    ${F(c,W,'tryb','Tryb',{opts:[['konkurs','Otwarty konkurs ofert / nabór wniosków'],['19a','Mały grant bez konkursu (art. 19a)'],['inny','Inny program (np. fundusze UE, fundacja)']]})}
    ${F(c,W,'organ','Organ / instytucja, do której składamy',{ph:'np. Prezydent Miasta …, NIW-CRSO, urząd marszałkowski'})}
    ${F(c,W,'rodzaj','Rodzaj zadania publicznego',{full:true,ph:'z ogłoszenia konkursu albo sfera z art. 4 ustawy o pożytku',hint:'(w konkursie — jak w ogłoszeniu)'})}
    ${F(c,W,'zlozono','Data złożenia (gdy już złożony)',{type:'date'})}</div></div>
  <div class="card"><h3>Nabór — warunki z regulaminu</h3><div class="form">
    ${F(c,W,'nabor.nazwa','Nazwa naboru / programu',{full:true})}${F(c,W,'nabor.url','Link do ogłoszenia / regulaminu',{full:true,type:'url',ph:'https://…'})}
    ${F(c,W,'nabor.termin','Termin składania (do)',{type:'date'})}${F(c,W,'nabor.dataZlozenia','Planowana data złożenia',{type:'date',hint:'(dla art. 19a: przed / po 1.09.2026)'})}
    ${F(c,W,'nabor.kwotaMin','Dotacja minimum (zł)',{type:'number'})}${F(c,W,'nabor.kwotaMax','Dotacja maksimum (zł)',{type:'number'})}
    ${F(c,W,'nabor.wkladMin','Wkład własny minimum (%)',{type:'number'})}${F(c,W,'nabor.adminMax','Koszty administracyjne maksimum (%)',{type:'number'})}
    ${F(c,W,'nabor.uwagi','Inne warunki z regulaminu (cytaty)',{full:true,rows:3})}</div>
    <p class="hint">Te pola zasilają kontrolę formalną. W trybie art. 19a limit sprawdza się sam: 20 000 zł (oferty od 1.09.2026), 10 000 zł i 90 dni (oferty wcześniejsze).</p></div>
  <div class="card"><h3>Oferent</h3><div class="form">
    ${F(c,W,'oferent.nazwa','Nazwa oferenta',{full:true})}${F(c,W,'oferent.forma','Forma prawna',{ph:'fundacja / stowarzyszenie / spółka…'})}${F(c,W,'oferent.krs','Numer KRS lub innej ewidencji')}
    ${F(c,W,'oferent.adres','Adres siedziby',{full:true})}${F(c,W,'oferent.www','Strona www')}${F(c,W,'oferent.email','E-mail')}${F(c,W,'oferent.tel','Telefon')}
    ${F(c,W,'oferent.osoba','Osoba do wyjaśnień (imię, nazwisko, telefon, e-mail)',{full:true})}</div></div>`;
VW.opis=(c,W)=>`<div class="card"><h3>Opis zadania</h3><div class="form">
    ${F(c,W,'tytul','Tytuł zadania',{full:true})}${F(c,W,'od','Data rozpoczęcia',{type:'date'})}${F(c,W,'do','Data zakończenia',{type:'date'})}
    ${F(c,W,'miejsce','Miejsce realizacji',{full:true})}${F(c,W,'grupa','Grupa docelowa',{full:true,rows:2})}
    ${F(c,W,'opis','Syntetyczny opis zadania',{full:true,rows:6,hint:'(miejsce, grupa docelowa, sposób rozwiązania problemu, komplementarność z innymi działaniami)'})}
    ${F(c,W,'dosw','Wcześniejsza działalność / doświadczenie oferenta',{full:true,rows:3})}${F(c,W,'zasoby','Zasoby kadrowe, rzeczowe i finansowe',{full:true,rows:3})}
    ${F(c,W,'inne','Inne informacje (np. deklaracja odpłatności, działania partnerów)',{full:true,rows:2})}</div></div>`;
const rowBtn=(c,arr,i)=>canEdit(c)?`<button class="btn sm del" onclick="wnDel('${c.id}','${arr}',${i})" title="Usuń">✕</button>`:'';
VW.harm=(c,W)=>`<div class="card"><h3>Plan i harmonogram działań ${canEdit(c)?`<button class="btn sm" onclick="wnAdd('${c.id}','harm')">+ Działanie</button>`:''}</h3>
    ${(W.harm||[]).length?`<div class="tw"><table><tr><th>Lp.</th><th>Nazwa działania</th><th>Opis</th><th>Grupa docelowa</th><th>Termin</th><th title="Realizuje podmiot niebędący stroną umowy (art. 16 ust. 4)">Podzlecenie</th><th></th></tr>
    ${W.harm.map((h,i)=>`<tr><td>${i+1}</td><td><input class="f" data-k="harm.${i}.n" value="${esc(h.n||'')}" ${ro(c)}></td><td><textarea class="f" rows="2" data-k="harm.${i}.o" ${ro(c)}>${esc(h.o||'')}</textarea></td>
      <td><input class="f" data-k="harm.${i}.g" value="${esc(h.g||'')}" ${ro(c)}></td><td><input class="f" data-k="harm.${i}.t" value="${esc(h.t||'')}" placeholder="np. 03–05.2027" ${ro(c)}></td>
      <td style="text-align:center"><input type="checkbox" data-k="harm.${i}.pod" ${h.pod?'checked':''} ${ro(c)}></td><td>${rowBtn(c,'harm',i)}</td></tr>`).join('')}</table></div>`:'<div class="empty">Brak działań.</div>'}
    <p class="hint">Nazwy działań pojawią się w budżecie (koszty realizacji działań są grupowane wg działania).</p></div>
  <div class="card"><h3>Rezultaty ${canEdit(c)?`<button class="btn sm" onclick="wnAdd('${c.id}','rez')">+ Rezultat</button>`:''}</h3>
    <div class="form">${F(c,W,'rezOpis','Opis zakładanych rezultatów',{full:true,rows:4,hint:'(bezpośredni efekt, zmiana społeczna, trwałość)'})}</div>
    ${(W.rez||[]).length?`<div class="tw" style="margin-top:10px"><table><tr><th>Nazwa rezultatu</th><th>Wartość docelowa</th><th>Sposób monitorowania / źródło informacji</th><th></th></tr>
    ${W.rez.map((r,i)=>`<tr><td><input class="f" data-k="rez.${i}.n" value="${esc(r.n||'')}" ${ro(c)}></td><td><input class="f" data-k="rez.${i}.w" value="${esc(r.w||'')}" placeholder="np. 60 osób" ${ro(c)}></td><td><input class="f" data-k="rez.${i}.m" value="${esc(r.m||'')}" placeholder="np. listy obecności" ${ro(c)}></td><td>${rowBtn(c,'rez',i)}</td></tr>`).join('')}</table></div>`:'<div class="empty">Brak rezultatów.</div>'}</div>`;
VW.budzet=(c,W)=>{const acts=(W.harm||[]).map(h=>h.n).filter(Boolean),K=W.kurs||{},S=sums(W);
  return `<div class="card"><h3>Kurs EUR (NBP, tabela A)</h3><div class="form">
      ${F(c,W,'kurs.data','Kurs z dnia',{type:'date'})}${F(c,W,'kurs.reg','Zasada',{opts:[['dzien','z tego dnia (albo ostatni wcześniejszy)'],['poprzedni','z dnia roboczego poprzedzającego tę datę']]})}
      <div class="full" style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">${canEdit(c)?`<button class="btn sm" type="button" onclick="wnKurs('${c.id}')">⬇ Pobierz kurs NBP</button>`:''}
      <span id="wnKurs">${K.mid?`<b>1 EUR = ${String(K.mid).replace('.',',')} zł</b> <span class="mut small">· tabela ${esc(K.no||'')} z ${esc(K.eff||'')}${K.src==='miesieczny'?' · <span class="badge b-warn">średnia miesięczna — orientacyjnie</span>':''}</span>`:'<span class="mut small">brak kursu — potrzebny tylko dla pozycji w EUR</span>'}</span></div></div>
      <p class="hint">Data i zasada zwykle wynikają z regulaminu (np. kurs z dnia ogłoszenia naboru albo z przedostatniego dnia roboczego miesiąca). Kurs zapisuje się z numerem tabeli — trafia do kontroli i wydruku.</p></div>
    <div class="card"><h3>Koszty ${canEdit(c)?`<button class="btn sm" onclick="wnAdd('${c.id}','koszty')">+ Koszt działania</button> <button class="btn sm" onclick="wnAdd('${c.id}','koszty','adm')">+ Koszt administracyjny</button>`:''}</h3>
    ${(W.koszty||[]).length?`<div class="tw"><table><tr><th>Lp.</th><th>Działanie</th><th>Rodzaj kosztu</th><th>J.m.</th><th>Liczba</th><th>Koszt jedn.</th><th>Waluta</th><th>Razem [PLN]</th><th>z dotacji [PLN]</th><th></th></tr>
    ${S.L.map((x,i)=>{const k=x.k;return `<tr><td>${i+1}</td><td>${k.typ==='adm'?'<span class="badge">administracyjny</span>':`<select class="f" data-k="koszty.${i}.d" ${ro(c)}><option value="">—</option>${acts.map(a=>`<option ${a===k.d?'selected':''}>${esc(a)}</option>`).join('')}</select>`}</td>
      <td><input class="f" data-k="koszty.${i}.n" value="${esc(k.n||'')}" ${ro(c)}></td><td><input class="f" style="width:70px" data-k="koszty.${i}.jm" value="${esc(k.jm||'')}" placeholder="szt." ${ro(c)}></td>
      <td><input class="f" style="width:80px" type="number" step="any" min="0" data-k="koszty.${i}.il" value="${esc(k.il??'')}" ${ro(c)}></td><td><input class="f" style="width:100px" type="number" step="any" min="0" data-k="koszty.${i}.cena" value="${esc(k.cena??'')}" ${ro(c)}></td>
      <td><select class="f" data-k="koszty.${i}.wal" ${ro(c)}><option ${k.wal!=='EUR'?'selected':''}>PLN</option><option ${k.wal==='EUR'?'selected':''}>EUR</option></select></td>
      <td style="text-align:right;white-space:nowrap" data-raz="${i}">${zl2(x.raz)}</td><td><input class="f" style="width:110px" type="number" step="any" min="0" data-k="koszty.${i}.dot" value="${esc(k.dot??'')}" placeholder="${zl2(x.raz)}" ${ro(c)}></td><td>${rowBtn(c,'koszty',i)}</td></tr>`}).join('')}</table></div>`:'<div class="empty">Brak pozycji.</div>'}
    <p class="hint">„z dotacji” puste = cała pozycja z dotacji. Pozostała część musi być pokryta z wkładu własnego lub świadczeń od odbiorców (niżej).</p></div>
    <div class="card"><h3>Źródła finansowania</h3><div class="form">
      ${F(c,W,'zrodla.wf','Wkład własny finansowy (zł)',{type:'number'})}${F(c,W,'zrodla.wn','Wkład własny niefinansowy — osobowy i rzeczowy (zł)',{type:'number'})}${F(c,W,'zrodla.odb','Świadczenia pieniężne od odbiorców (zł)',{type:'number'})}</div>
      <div id="wnSum" style="margin-top:12px">${sumHTML(S)}</div></div>`};
function sumHTML(S){const row=(l,v,p,b)=>(p=String(p).replace('.',','),`<tr${b?' style="font-weight:700"':''}><td>${l}</td><td style="text-align:right">${zl2(v)} zł</td><td style="text-align:right">${p}%</td></tr>`);
  return `<div class="tw"><table style="max-width:560px"><tr><th>Źródło</th><th>Wartość</th><th>Udział</th></tr>${row('Suma wszystkich kosztów',S.tot,100,1)}${row('Planowana dotacja',S.dot,pct(S.dot,S.tot))}
    ${row('Wkład własny (finansowy + niefinansowy)',S.wklad,pct(S.wklad,S.tot))}${row('— w tym finansowy',S.wf,pct(S.wf,S.tot))}${row('— w tym niefinansowy',S.wn,pct(S.wn,S.tot))}${row('Świadczenia od odbiorców',S.odb,pct(S.odb,S.tot))}
    ${row('Koszty administracyjne (w sumie kosztów)',S.adm,pct(S.adm,S.tot))}</table></div>
    ${Math.abs(S.roz)>=0.01?`<div class="note" style="margin-top:8px">⚠️ Do rozdzielenia na źródła: ${zl2(S.roz)} zł (koszty poza dotacją ${zl2(S.inne)} zł).</div>`:'<div class="small" style="margin-top:8px;color:var(--good)">✓ Źródła finansowania sumują się do kosztów.</div>'}`}
VW.kontrola=(c,W)=>{const ch=checks(W,c),P=W.prz||{c:{},sl:[]},err=ch.filter(x=>x.l==='err');
  const ico={err:'⛔',warn:'⚠️',ok:'✓'};
  return `<div class="card"><h3>Kontrola formalna <span class="mut small">automatycznie, na bieżąco</span></h3><div id="wnChk">${chkHTML(ch)}</div>
    <p class="hint">Bez błędów (⛔) punkt „Kontrola formalna wniosku bez błędów” w etapie zaznacza się sam — po zapisaniu wniosku.</p></div>
  <div class="card"><h3>Przegląd okiem oceniającego</h3>
    ${PRZ.map(([k,l])=>`<label class="chk" style="display:flex;gap:8px;margin:5px 0"><input type="checkbox" data-k="prz.c.${k}" ${P.c?.[k]?'checked':''} ${ro(c)}><span>${esc(l)}</span></label>`).join('')}
    <h4 style="margin:14px 0 6px">5 najpoważniejszych słabości <span class="mut small">— od formalnych do merytorycznych</span></h4>
    ${err.length?`<div class="small" style="margin-bottom:8px">Formalne (z kontroli): <ol style="margin:4px 0 0 18px">${err.slice(0,5).map(x=>`<li>${esc(x.t)}</li>`).join('')}</ol></div>`:''}
    <div class="form">${[0,1,2,3,4].map(i=>F(c,W,`prz.sl.${i}`,`${i+1}.`,{full:true,ph:i===0?'np. Rezultaty bez źródła weryfikacji — oceniający obniży punkty w kryterium „rezultaty”':''})).join('')}
      ${F(c,W,'prz.notatka','Notatka z przeglądu',{full:true,rows:3})}</div>
    ${canEdit(c)?`<div style="margin-top:10px;display:flex;gap:8px;align-items:center;flex-wrap:wrap"><button class="btn pri sm" onclick="wnPrz('${c.id}')">✓ Zakończ przegląd i zapisz</button>
      <span class="mut small">${P.at?`zakończony ${fDT(P.at)}${P.by?' · '+esc(U(P.by).name):''}`:'nie zakończony'}</span></div>`:''}
    <p class="hint">Gdy wszystkie punkty są odhaczone, a przegląd zakończony — punkt „Przegląd wniosku okiem oceniającego” w etapie zaznacza się sam.</p></div>`};
const chkHTML=ch=>`<div style="display:grid;gap:4px">${ch.map(x=>`<div class="small" style="${x.l==='err'?'color:var(--bad)':x.l==='ok'?'color:var(--good)':''}">${{err:'⛔',warn:'⚠️',ok:'✓'}[x.l]} ${esc(x.t)}</div>`).join('')}</div>`;
VW.dok=(c,W)=>{const D=[['oferta','Oferta realizacji zadania publicznego','wzór: zał. nr 1 do rozp. Dz.U. 2018 poz. 2057 (konkurs, art. 12)'],['uproszczona','Uproszczona oferta (art. 19a)','wzór: zał. nr 1 do rozp. Dz.U. 2018 poz. 2055'],
  ['sprawozdanie','Sprawozdanie z wykonania zadania','wzór: zał. nr 5 do rozp. Dz.U. 2018 poz. 2057'],['spr_upr','Uproszczone sprawozdanie (art. 19a)','wzór: zał. nr 2 do rozp. Dz.U. 2018 poz. 2055'],['budzet','Zestawienie budżetu z kursem NBP','do wniosków w innych programach (np. UE, fundacje)']];
  const err=checks(W,c).filter(x=>x.l==='err').length;
  return `<div class="card"><h3>Wzory urzędowe i zestawienia</h3>${err?`<div class="note" style="margin-bottom:10px">⚠️ Kontrola formalna wykazuje ${err} błąd(y) — dokument można przygotować, ale sprawdź sekcję „Kontrola i przegląd”.</div>`:''}
    <div style="display:grid;gap:8px">${D.map(([k,l,h])=>`<div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;background:var(--bg2);border-radius:10px;padding:8px 12px"><b style="flex:1;min-width:220px">${l}<div class="mut small" style="font-weight:400">${h}</div></b><button class="btn sm${k===(W.tryb==='19a'?'uproszczona':'oferta')?' pri':''}" data-doc="${k}" onclick="wnDoc('${c.id}','${k}')">Przygotuj</button></div>`).join('')}</div>
    <p class="hint">Dane wypełniają się z wniosku, pola bez danych zostają wykropkowane. Oświadczenia z alternatywami (*) zostawiamy do skreślenia przez osoby podpisujące. Wzory: rozporządzenia Przewodniczącego Komitetu do spraw Pożytku Publicznego z 24.10.2018 (2057 ze zm. Dz.U. 2025 poz. 1789 — zmiana dotyczy umów; 2055). Przed złożeniem sprawdź, czy organ nie wymaga własnego formularza (np. w generatorze).</p></div>`};

/* --- wzory urzędowe (tekst z tabelami dla crm/pisma.js) --- */
const dots='…………………',v=x=>String(x??'').trim()||dots,dt=d=>d?new Date(d+'T12:00:00').toLocaleDateString('pl-PL'):dots,cell=x=>String(x??'').replace(/\|/g,'/').replace(/\n+/g,' ').trim();
const SIGN=`\n>> ……………………………………………\n>> (podpis osoby upoważnionej lub podpisy osób upoważnionych\n>> do składania oświadczeń woli w imieniu oferenta)\n\nData ……………………`;
function oferentTxt(W){const o=W.oferent||{};return [o.nazwa,o.forma,o.krs?`KRS / ewidencja: ${o.krs}`:'',o.adres,o.www,o.email,o.tel].filter(Boolean).join(', ')||dots}
function kosztyVA(W,S){const R=['|!Lp.|Rodzaj kosztu|Rodzaj miary|Liczba jednostek|Koszt jednostkowy [PLN]|Wartość [PLN]'];let lp=0;
  const acts=[...new Set(S.L.filter(x=>x.k.typ!=='adm').map(x=>x.k.d||'Działanie'))];
  R.push('|**I.**|**Koszty realizacji działań**| | | | ');
  acts.forEach((a,ai)=>{R.push(`|I.${ai+1}.|**${cell(a)}**| | | | `);S.L.filter(x=>x.k.typ!=='adm'&&(x.k.d||'Działanie')===a).forEach((x,j)=>R.push(`|I.${ai+1}.${j+1}.|${cell(x.k.n)}|${cell(x.k.jm)}|${x.k.il}|${zl2(x.raz/(+x.k.il||1))}${x.k.wal==='EUR'?` (${x.k.cena} EUR)`:''}|${zl2(x.raz)}`))});
  const dz=n2(S.tot-S.adm);R.push(`| |**Suma kosztów realizacji zadania**| | | |**${zl2(dz)}**`,'|**II.**|**Koszty administracyjne**| | | | ');
  S.L.filter(x=>x.k.typ==='adm').forEach((x,j)=>R.push(`|II.${j+1}.|${cell(x.k.n)}|${cell(x.k.jm)}|${x.k.il}|${zl2(x.raz/(+x.k.il||1))}|${zl2(x.raz)}`));
  R.push(`| |**Suma kosztów administracyjnych**| | | |**${zl2(S.adm)}**`,`| |**Suma wszystkich kosztów realizacji zadania**| | | |**${zl2(S.tot)}**`);return R.join('\n')}
function kursTxt(W){const K=W.kurs||{};return (W.koszty||[]).some(k=>k.wal==='EUR')&&K.mid?`\nPozycje w EUR przeliczono po kursie średnim NBP ${String(K.mid).replace('.',',')} zł/EUR (tabela ${K.no}, z dnia ${dt(K.eff)}).\n`:''}
const OSW=['proponowane zadanie publiczne będzie realizowane wyłącznie w zakresie działalności pożytku publicznego oferenta(-tów);','pobieranie świadczeń pieniężnych będzie się odbywać wyłącznie w ramach prowadzonej odpłatnej działalności pożytku publicznego;',
  'oferent* / oferenci* składający niniejszą ofertę nie zalega(-ją)* / zalega(-ją)* z opłacaniem należności z tytułu zobowiązań podatkowych;','oferent* / oferenci* składający niniejszą ofertę nie zalega(-ją)* / zalega(-ją)* z opłacaniem należności z tytułu składek na ubezpieczenia społeczne;'];
function docText(k,c,W){
  const S=sums(W),o=W.oferent||{};
  if(k==='oferta')return `# OFERTA REALIZACJI ZADANIA PUBLICZNEGO
>> wzór: załącznik nr 1 do rozporządzenia (Dz.U. 2018 poz. 2057)

O której mowa w art. 14 ust. 1 ustawy z dnia 24 kwietnia 2003 r. o działalności pożytku publicznego i o wolontariacie (Dz.U. z 2025 r. poz. 1338, z późn. zm.)

## I. Podstawowe informacje o złożonej ofercie
|1. Organ administracji publicznej, do którego jest adresowana oferta|${cell(v(W.organ))}
|2. Rodzaj zadania publicznego|${cell(v(W.rodzaj))}
## II. Dane oferenta(-tów)
|1. Nazwa oferenta(-tów), forma prawna, numer w KRS lub innej ewidencji, adres siedziby, strona www, adres do korespondencji, e-mail, telefon|${cell(oferentTxt(W))}
|2. Dane osoby upoważnionej do składania wyjaśnień dotyczących oferty|${cell(v(o.osoba))}
## III. Opis zadania
|1. Tytuł zadania publicznego|${cell(v(W.tytul))}
|2. Termin realizacji zadania publicznego|data rozpoczęcia: ${dt(W.od)} · data zakończenia: ${dt(W.do)}
**3. Syntetyczny opis zadania** (miejsce realizacji, grupa docelowa, sposób rozwiązywania jej problemów / zaspokajania potrzeb, komplementarność z innymi działaniami)
${v([W.miejsce?`Miejsce realizacji: ${W.miejsce}.`:'',W.grupa?`Grupa docelowa: ${W.grupa}.`:'',W.opis].filter(Boolean).join('\n'))}
**4. Plan i harmonogram działań na rok ${W.od?W.od.slice(0,4):'……'}**
|!Lp.|Nazwa działania|Opis|Grupa docelowa|Planowany termin realizacji|Zakres działania realizowany przez podmiot niebędący stroną umowy
${(W.harm||[]).map((h,i)=>`|${i+1}.|${cell(h.n)}|${cell(h.o)}|${cell(h.g)}|${cell(h.t)}|${h.pod?'tak':''}`).join('\n')||'|1.| | | | | '}
**5. Opis zakładanych rezultatów realizacji zadania publicznego**
${v(W.rezOpis)}
**6. Dodatkowe informacje dotyczące rezultatów realizacji zadania publicznego**
|!Nazwa rezultatu|Planowany poziom osiągnięcia rezultatów (wartość docelowa)|Sposób monitorowania rezultatów / źródło informacji o osiągnięciu wskaźnika
${(W.rez||[]).map(r=>`|${cell(r.n)}|${cell(r.w)}|${cell(r.m)}`).join('\n')||'| | | '}
## IV. Charakterystyka oferenta
**1. Informacja o wcześniejszej działalności oferenta, w szczególności w zakresie, którego dotyczy zadanie publiczne**
${v(W.dosw)}
**2. Zasoby kadrowe, rzeczowe i finansowe oferenta, które będą wykorzystane do realizacji zadania**
${v(W.zasoby)}
## V. Kalkulacja przewidywanych kosztów realizacji zadania publicznego
**V.A Zestawienie kosztów realizacji zadania**
${kosztyVA(W,S)}${kursTxt(W)}
**V.B Źródła finansowania kosztów realizacji zadania**
|!Lp.|Źródło finansowania kosztów realizacji zadania|Wartość [PLN]|Udział [%]
|1.|Suma wszystkich kosztów realizacji zadania|${zl2(S.tot)}|100
|2.|Planowana dotacja w ramach niniejszej oferty|${zl2(S.dot)}|${pf(S.dot,S.tot)}
|3.|Wkład własny|${zl2(S.wklad)}|${pf(S.wklad,S.tot)}
|3.1.|Wkład własny finansowy|${zl2(S.wf)}|${pf(S.wf,S.tot)}
|3.2.|Wkład własny niefinansowy (osobowy i rzeczowy)|${zl2(S.wn)}|${pf(S.wn,S.tot)}
|4.|Świadczenia pieniężne od odbiorców zadania|${zl2(S.odb)}|${pf(S.odb,S.tot)}
## VI. Inne informacje
${v(W.inne)}
## VII. Oświadczenia
Oświadczam(-my), że:
${[...OSW,'dane zawarte w części II niniejszej oferty są zgodne z Krajowym Rejestrem Sądowym* / właściwą ewidencją*;','wszystkie informacje podane w ofercie oraz załącznikach są zgodne z aktualnym stanem prawnym i faktycznym;','w zakresie związanym z otwartym konkursem ofert, w tym z gromadzeniem, przetwarzaniem i przekazywaniem danych osobowych, a także wprowadzaniem ich do systemów informatycznych, osoby, których dotyczą te dane, złożyły stosowne oświadczenia zgodnie z przepisami o ochronie danych osobowych.'].map((x,i)=>`${i+1}) ${x}`).join('\n')}
${SIGN}`;
  if(k==='uproszczona')return `# UPROSZCZONA OFERTA REALIZACJI ZADANIA PUBLICZNEGO
>> wzór: załącznik nr 1 do rozporządzenia (Dz.U. 2018 poz. 2055)

## I. Podstawowe informacje o złożonej ofercie
|1. Organ administracji publicznej, do którego jest adresowana oferta|${cell(v(W.organ))}
|2. Rodzaj zadania publicznego|${cell(v(W.rodzaj))}
## II. Dane oferenta(-tów)
|1. Nazwa oferenta(-tów), forma prawna, numer w KRS lub innej ewidencji, adres siedziby, strona www, adres do korespondencji, e-mail, telefon|${cell(oferentTxt(W))}
|2. Dane osoby upoważnionej do składania wyjaśnień dotyczących oferty|${cell(v(o.osoba))}
## III. Zakres rzeczowy zadania publicznego
|1. Tytuł zadania publicznego|${cell(v(W.tytul))}
|2. Termin realizacji zadania publicznego|data rozpoczęcia: ${dt(W.od)} · data zakończenia: ${dt(W.do)}
**3. Syntetyczny opis zadania (wraz ze wskazaniem miejsca jego realizacji)**
${v([W.miejsce?`Miejsce realizacji: ${W.miejsce}.`:'',W.opis].filter(Boolean).join('\n'))}
**4. Opis zakładanych rezultatów realizacji zadania publicznego**
|!Nazwa rezultatu|Planowany poziom osiągnięcia rezultatów (wartość docelowa)|Sposób monitorowania rezultatów / źródło informacji o osiągnięciu wskaźnika
${(W.rez||[]).map(r=>`|${cell(r.n)}|${cell(r.w)}|${cell(r.m)}`).join('\n')||'| | | '}
**5. Krótka charakterystyka oferenta, jego doświadczenia w realizacji działań planowanych w ofercie oraz zasobów, które będą wykorzystane w realizacji zadania**
${v([W.dosw,W.zasoby].filter(Boolean).join('\n'))}
## IV. Szacunkowa kalkulacja kosztów realizacji zadania publicznego
|!Lp.|Rodzaj kosztu|Wartość PLN|Z dotacji|Z innych źródeł
${S.L.map((x,i)=>`|${i+1}.|${cell(x.k.n)}|${zl2(x.raz)}|${zl2(x.dot)}|${zl2(x.inne)}`).join('\n')||'|1.| | | | '}
| |**Suma wszystkich kosztów realizacji zadania**|**${zl2(S.tot)}**|**${zl2(S.dot)}**|**${zl2(S.inne)}**${kursTxt(W)}
## V. Oświadczenia
Oświadczam(-my), że:
${[...OSW,'dane zawarte w części II niniejszej oferty są zgodne z Krajowym Rejestrem Sądowym* / inną właściwą ewidencją*;','wszystkie informacje podane w ofercie oraz załącznikach są zgodne z aktualnym stanem prawnym i faktycznym;','w zakresie związanym ze składaniem ofert, w tym z gromadzeniem, przetwarzaniem i przekazywaniem danych osobowych, a także wprowadzaniem ich do systemów informatycznych, osoby, których dotyczą te dane, złożyły stosowne oświadczenia zgodnie z przepisami o ochronie danych osobowych.'].map((x,i)=>`${i+1}) ${x}`).join('\n')}
${SIGN}`;
  if(k==='sprawozdanie')return `# SPRAWOZDANIE Z WYKONANIA ZADANIA PUBLICZNEGO
>> wzór: załącznik nr 5 do rozporządzenia (Dz.U. 2018 poz. 2057)

O którym mowa w art. 18 ust. 4 ustawy z dnia 24 kwietnia 2003 r. o działalności pożytku publicznego i o wolontariacie

|Rodzaj sprawozdania|Częściowe* / Końcowe*
|Okres, za jaki jest składane sprawozdanie|${dt(W.od)} – ${dt(W.do)}
|Tytuł zadania publicznego|${cell(v(W.tytul))}
|Nazwa Zleceniobiorcy(-ców)|${cell(v(o.nazwa))}
|Data zawarcia umowy|${dots}
|Numer umowy, o ile został nadany|${dots}
## Część I. Sprawozdanie merytoryczne
**1. Opis osiągniętych rezultatów wraz z liczbowym określeniem skali działań zrealizowanych w ramach zadania**
|!Rezultat|Wartość docelowa (z oferty)|Osiągnięta wartość|Sposób pomiaru
${(W.rez||[]).map(r=>`|${cell(r.n)}|${cell(r.w)}| |${cell(r.m)}`).join('\n')||'| | | | '}
**2. Szczegółowy opis wykonania poszczególnych działań** (z uwzględnieniem stopnia i skali wykonania, odstępstw oraz zaangażowanego wkładu osobowego i rzeczowego)
${(W.harm||[]).map((h,i)=>`${i+1}. ${h.n||'Działanie'}: ${dots}`).join('\n')||dots}
## Część II. Sprawozdanie z wykonania wydatków
**1. Rozliczenie wydatków za rok ${W.od?W.od.slice(0,4):'……'}**
|!Lp.|Rodzaj kosztu|Koszty zgodnie z umową (w zł)|Faktycznie poniesione wydatki (w zł)
${S.L.map((x,i)=>`|${i+1}.|${x.k.typ==='adm'?'[adm.] ':''}${cell(x.k.n)}|${zl2(x.raz)}| `).join('\n')||'|1.| | | '}
| |**Suma wszystkich kosztów realizacji zadania**|**${zl2(S.tot)}**|
**2. Rozliczenie ze względu na źródło finansowania zadania publicznego**
|!Lp.|Źródło finansowania|Koszty zgodnie z umową|Faktycznie poniesione wydatki
|1.1|Kwota dotacji|${zl2(S.dot)} zł|
|1.2|Odsetki bankowe od dotacji| |
|1.3|Inne przychody| |
|2.1|Środki finansowe własne|${zl2(S.wf)} zł|
|2.2|Świadczenia pieniężne od odbiorców zadania publicznego|${zl2(S.odb)} zł|
|2.3|Środki finansowe z innych źródeł publicznych| |
|2.4|Pozostałe| |
|3.1|Koszty pokryte z wkładu osobowego| |
|3.2|Koszty pokryte z wkładu rzeczowego| |
|4|Udział kwoty dotacji w całkowitych kosztach zadania publicznego|${pct(S.dot,S.tot).toFixed(2).replace('.',',')}%|
**3. Informacje o innych przychodach uzyskanych przy realizacji zadania publicznego**
${dots}
**4. Informacje o świadczeniach pieniężnych pobranych w związku z realizacją zadania od odbiorców zadania**
${dots}
## Część III. Dodatkowe informacje
Oświadczam(y), że:
1) od daty zawarcia umowy nie zmienił się status prawny Zleceniobiorcy(-ców);
2) wszystkie informacje podane w niniejszym sprawozdaniu są zgodne z aktualnym stanem prawnym i faktycznym;
3) w zakresie związanym z otwartym konkursem ofert, w tym z gromadzeniem, przetwarzaniem i przekazywaniem danych osobowych, a także wprowadzaniem ich do systemów informatycznych, osoby, których dotyczą te dane, złożyły stosowne oświadczenia zgodnie z przepisami o ochronie danych osobowych.

>> ……………………………………………
>> (podpis osoby upoważnionej lub podpisy osób upoważnionych do składania
>> oświadczeń woli w zakresie zobowiązań finansowych w imieniu Zleceniobiorców)

Data ……………………`;
  if(k==='spr_upr')return `# UPROSZCZONE SPRAWOZDANIE Z REALIZACJI ZADANIA PUBLICZNEGO
>> wzór: załącznik nr 2 do rozporządzenia (Dz.U. 2018 poz. 2055)

## I. Podstawowe informacje dotyczące sprawozdania
|1. Nazwa zleceniobiorcy|${cell(v(o.nazwa))}
|2. Numer Krajowego Rejestru Sądowego* / innej ewidencji*|${cell(v(o.krs))}
|3. Tytuł zadania publicznego|${cell(v(W.tytul))}
|4. Data zawarcia umowy i numer umowy (jeżeli występuje)|${dots}
|5. Termin realizacji zadania publicznego|data rozpoczęcia: ${dt(W.od)} · data zakończenia: ${dt(W.do)}
## II. Opis wykonania zadania publicznego
**1. Syntetyczny opis wykonanego zadania** (osiągnięty cel, miejsce realizacji, grupy odbiorców, wykorzystany wkład osobowy lub rzeczowy)
${dots}
**2. Osiągnięte rezultaty realizacji zadania publicznego**
${(W.rez||[]).map(r=>`– ${r.n||'rezultat'} (wartość docelowa: ${r.w||'—'}): ${dots}`).join('\n')||dots}
## III. Zestawienie wydatków
|!Lp.|Rodzaj wydatku|Zgodnie z umową — wartość PLN|z dotacji|z innych źródeł|Faktycznie — wartość PLN|z dotacji|z innych źródeł
${S.L.map((x,i)=>`|${i+1}.|${cell(x.k.n)}|${zl2(x.raz)}|${zl2(x.dot)}|${zl2(x.inne)}| | | `).join('\n')||'|1.| | | | | | | '}
| |**Suma wszystkich wydatków realizacji zadania**|**${zl2(S.tot)}**|**${zl2(S.dot)}**|**${zl2(S.inne)}**| | |

Oświadczam(-y), że:
1) zadanie publiczne zostało zrealizowane wyłącznie w zakresie działalności pożytku publicznego zleceniobiorcy;
2) wszystkie podane w sprawozdaniu informacje są zgodne z aktualnym stanem prawnym i faktycznym.

>> ……………………………………………
>> (podpis osoby upoważnionej lub podpisy osób upoważnionych
>> do składania oświadczeń woli w imieniu zleceniobiorcy)

Data ……………………`;
  return `# ZESTAWIENIE BUDŻETU PROJEKTU
>> sprawa ${c.number} · ${new Date().toLocaleDateString('pl-PL')}

|Tytuł|${cell(v(W.tytul))}
|Nabór / program|${cell(v(W.nabor?.nazwa))}
|Wnioskodawca|${cell(v(o.nazwa))}
|Okres realizacji|${dt(W.od)} – ${dt(W.do)}
${kosztyVA(W,S)}${kursTxt(W)}
|!Źródło|Wartość [PLN]|Udział [%]
|Suma kosztów|${zl2(S.tot)}|100
|Dotacja|${zl2(S.dot)}|${pf(S.dot,S.tot)}
|Wkład własny finansowy|${zl2(S.wf)}|${pf(S.wf,S.tot)}
|Wkład własny niefinansowy|${zl2(S.wn)}|${pf(S.wn,S.tot)}
|Świadczenia od odbiorców|${zl2(S.odb)}|${pf(S.odb,S.tot)}`;
}
const DOC_NAME={oferta:'Oferta realizacji zadania publicznego',uproszczona:'Uproszczona oferta',sprawozdanie:'Sprawozdanie z wykonania zadania',spr_upr:'Uproszczone sprawozdanie',budzet:'Zestawienie budżetu'};
window.wnDoc=async(id,k)=>{const c=CASE(id),W=WN.st[id].W,P=window.PISMA;if(!P)return toast('Brak modułu pism',true);
  const txt=docText(k,c,W),name=`${DOC_NAME[k]} ${c.number}`.replace(/[\\/:*?"<>|]+/g,'-')+'.docx',canSave=caseFlags(c).docsChange;
  const mime='application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  modal(DOC_NAME[k],`<div class="card" style="background:#fff;color:#111;max-height:56vh;overflow:auto;font:10.5pt/1.4 'Times New Roman',serif">${P.toHtml(txt)}</div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px"><button type="button" class="btn" id="wdDocx">⬇ Pobierz DOCX</button><button type="button" class="btn" id="wdPrint">🖨️ Drukuj / PDF</button></div>
    <p class="hint">Dokument powstaje z danych wniosku — sprawdź go przed złożeniem; szablon nie zastępuje oceny prawnika.</p>`,
    {wide:true,ok:canSave?'💾 Zapisz w dokumentach sprawy (DOCX)':'',cancel:'Zamknij',onOk:canSave?async()=>{await uploadDoc(c.id,new File([P.docx(txt)],name,{type:mime}))}:undefined});
  const log=()=>sb.rpc('log_event',{p_action:'pismo.wygenerowanie',p_target:c.number,p_details:DOC_NAME[k]}).then(()=>{},()=>{});
  $('#wdDocx').onclick=()=>{P.dl(P.docx(txt),name);log()};$('#wdPrint').onclick=()=>{P.printHtml(DOC_NAME[k],txt);log()};
};

/* --- edycja na żywo --- */
function bind(c){
  const box=$('#wnBody');if(!box||box.dataset.b)return;box.dataset.b=1;const s=WN.st[c.id];
  const upd=e=>{const el=e.target,p=el.dataset.k;if(!p||!canEdit(c))return;
    let val=el.type==='checkbox'?el.checked:el.type==='number'?(el.value===''?'':+el.value):el.value;set(s.W,p,val);markDirty(c);
    if(e.type==='change'&&(p==='tryb'||/^koszty\.\d+\.(wal|d)$/.test(p)||/^harm\.\d+\.n$/.test(p)))return rerender();
    live(c)};
  box.addEventListener('input',upd);box.addEventListener('change',e=>{if(e.target.tagName==='SELECT'||e.target.type==='checkbox'||e.target.type==='date')upd(e)});
}
function markDirty(c){const s=WN.st[c.id];s.dirty=true;try{if(WN.brak)localStorage.setItem('crm.wniosek.'+c.id,JSON.stringify(s.W))}catch(_){}
  const st=$('#wnState');if(st)st.innerHTML='<span class="badge b-warn">niezapisane zmiany</span>'}
function live(c){const W=WN.st[c.id].W,S=sums(W),ch=checks(W,c),ne=ch.filter(x=>x.l==='err').length;
  const sm=$('#wnSum');if(sm)sm.innerHTML=sumHTML(S);S.L.forEach((x,i)=>{const td=document.querySelector(`[data-raz="${i}"]`);if(td)td.textContent=zl2(x.raz)});
  const ck=$('#wnChk');if(ck)ck.innerHTML=chkHTML(ch);const b=$('#wnNe');if(b){b.textContent=ne||'✓';b.className='badge '+(ne?'b-bad':'b-good')}}
window.wnSec=(id,k)=>{WN.sec[id]=k;rerender()};
window.wnAdd=(id,arr,typ)=>{const s=WN.st[id];(s.W[arr]=s.W[arr]||[]).push(arr==='koszty'?{typ:typ||'dz',n:'',jm:'',il:1,cena:'',wal:'PLN',dot:''}:{});markDirty(CASE(id));rerender()};
window.wnDel=(id,arr,i)=>{const s=WN.st[id];s.W[arr].splice(i,1);markDirty(CASE(id));rerender()};
window.wnKurs=async id=>{const s=WN.st[id],K=s.W.kurs=s.W.kurs||{reg:'dzien'};if(!K.data)K.data=today();
  try{Object.assign(K,await nbpRate(K.data,K.reg));markDirty(CASE(id));rerender();toast(`Kurs EUR: ${K.mid} (tabela ${K.no})`)}catch(e){toast(e.message,true)}};
async function save(id,note){const c=CASE(id),s=WN.st[id];
  if(WN.brak){try{localStorage.setItem('crm.wniosek.'+id,JSON.stringify(s.W))}catch(_){}s.dirty=false;s.at=new Date().toISOString();rerender();return toast('Zapisano w tej przeglądarce (brak migracji 020)')}
  await act(async()=>{const r=await sb.rpc('grant_app_save',{p_case:id,p_data:s.W,p_note:note||null});chk(r);s.at=r.data||new Date().toISOString();s.by=ME.id;s.dirty=false},'Zapisano wniosek')}
window.wnSave=id=>save(id);
window.wnPrz=id=>{const s=WN.st[id],P=s.W.prz=s.W.prz||{c:{},sl:[]};const brak=PRZ.filter(([k])=>!P.c?.[k]).length;
  if(brak&&!confirm(`${brak} punkt(y) przeglądu nie są odhaczone — zakończyć mimo to? (punkt w etapie zaznaczy się dopiero, gdy wszystkie będą odhaczone)`))return;
  P.at=new Date().toISOString();P.by=ME.id;save(id,'zakończono przegląd okiem oceniającego')};
/* po każdym przerysowaniu karty: podpięcie edycji */
const origAfter2=ROUTES.sprawa.after;
ROUTES.sprawa.after=(id,tab)=>{origAfter2(id,tab);if((tab||'')==='wniosek'&&WN.st[id]?.loaded)bind(CASE(id))};
window.addEventListener('beforeunload',e=>{if(Object.values(WN.st).some(s=>s.dirty&&!WN.brak)){e.preventDefault();e.returnValue=''}});
window.WNIOSEK={checks,sums,docText,nbpRate,LIMIT19A_OD};
})();
