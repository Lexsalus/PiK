/* =====================================================================
   DOTACJE → Nabory i Fundatorzy (grupa zakładek „Rynek”).
   • Nabory: plik prawo/nabory.json (codzienna synchronizacja tools/prawo_sync.py — Komisja Europejska:
     Funding & Tenders, NIW-CRSO: strony „Nabór wniosków”). Decyzja kancelarii przy każdym naborze:
     „➕ Do katalogu” (tworzy źródło finansowania w szkicu i otwiera jego edycję) albo „✕ Odrzuć”;
     decyzje w tabeli grant_calls (migracja 021), widoczne dla całego zespołu Dotacji.
     Nowe nabory i zmiany terminów — powiadomienie pod dzwonkiem raz dziennie (migracja 021).
   • Fundatorzy: katalog w szkicu serwisu dotacji (publikacja razem ze źródłami — grants_content),
     stan stron z prawo/fundatorzy-stan.json (sprawdzane co 30 dni: działa / zmieniła się / nie działa).
     Dopasowani fundatorzy pojawiają się w raporcie klienta (ustawienie w „Treści i ustawienia”).
   Wymaga crm/granty.js (window.GR).
   ===================================================================== */
(()=>{
const R=window.GR;if(!R)return;
const TYP={publiczny:['publiczny','#5aa9ff'],korporacyjny:['korporacyjny','#f5b84a'],prywatny:['prywatny','#c08cff'],ue:['UE','#2fd6a0']};
const N={data:null,calls:new Map(),brak:false,loaded:false,busy:false,stan:null,f:{zr:'',st:'przeglad',q:'',nowe:false,zm:false,pilne:false}};
R.TABS.splice(R.TABS.findIndex(t=>t[0]==='podglad')+1,0,['nabory','Nabory'],['fundatorzy','Fundatorzy']);
R.GROUPS.splice(2,0,{l:'Rynek',c:'#2fd6a0',k:['nabory','fundatorzy']});
Object.assign(TAB_TIPS,{nabory:'Otwarte i zapowiedziane nabory (Komisja Europejska, NIW-CRSO), pobierane codziennie — dodaj do katalogu albo odrzuć.',
  fundatorzy:'Katalog fundatorów i instytucji: kto finansuje jakie działania; stan stron sprawdzany co 30 dni.'});
const today=()=>new Date().toISOString().slice(0,10);
const dleft=d=>d?Math.round((new Date(d+'T12:00:00')-new Date(today()+'T12:00:00'))/864e5):null;
const fD=d=>d?new Date(d+'T12:00:00').toLocaleDateString('pl-PL'):'—';

async function loadN(force){
  if((N.loaded||N.busy)&&!force)return;N.busy=true;
  const [d,st]=await Promise.all([fetch('prawo/nabory.json',{cache:'no-cache'}).then(r=>r.ok?r.json():null).catch(()=>null),
    fetch('prawo/fundatorzy-stan.json',{cache:'no-cache'}).then(r=>r.ok?r.json():null).catch(()=>null)]);
  N.data=d;N.stan=st;
  try{const r=await sb.from('grant_calls').select('id,status,title,note,by,at');if(r.error)throw r.error;N.calls=new Map((r.data||[]).map(x=>[x.id,x]));N.brak=false}
  catch(e){N.brak=true;try{N.calls=new Map(Object.entries(JSON.parse(localStorage.getItem('crm.nabory.decyzje')||'{}')))}catch(_){N.calls=new Map()}}
  N.loaded=true;N.busy=false;
  if(location.hash.startsWith('#/dotacje/nabory')||location.hash.startsWith('#/dotacje/fundatorzy'))rerender();
}
/* --- NABORY --- */
R.VIEW.nabory=()=>{
  if(!N.loaded){loadN();return '<div class="empty">Wczytywanie naborów…</div>'}
  const d=N.data;if(!d)return '<div class="empty">Nabory nie są jeszcze pobrane — pojawią się po najbliższej nocnej synchronizacji (plik prawo/nabory.json).</div>';
  const F=N.f,q=F.q.toLowerCase(),wk=new Date(Date.now()-7*864e5).toISOString().slice(0,10);
  const L=(d.nabory||[]).filter(x=>{const c=N.calls.get(x.id);
    if(F.zr&&x.zr!==F.zr)return false;
    if(F.st==='przeglad'&&c)return false;if(F.st==='dodany'&&c?.status!=='dodany')return false;if(F.st==='odrzucony'&&c?.status!=='odrzucony')return false;
    if(F.nowe&&!(x.od>=wk))return false;if(F.zm&&!x.zmiana)return false;if(F.pilne&&!(x.termin&&dleft(x.termin)<=30))return false;
    return !q||[x.t,x.p,x.kod].join(' ').toLowerCase().includes(q)});
  const Z=d.zrodla||{},src=k=>{const z=Z[k]||{};return `<span class="badge ${z.ok===false?'b-bad':'b-good'}" data-tip="${esc(z.ok===false?'Ostatnie pobranie nieudane: '+(z.blad||'')+' — pokazane wcześniejsze dane':'Pobrano '+(z.pobrano||'—'))}">${k==='ke'?'Komisja Europejska':'NIW-CRSO'}: ${z.n??'—'}</span>`};
  const cnt=k=>(d.nabory||[]).filter(x=>k==='przeglad'?!N.calls.get(x.id):N.calls.get(x.id)?.status===k).length;
  const Pg=pageOf('nabory',L,40);
  const row=x=>{const c=N.calls.get(x.id),n=dleft(x.termin),cls=n==null?'':n<0?'b-bad':n<=7?'b-bad':n<=30?'b-warn':'b-good';
    return `<tr style="vertical-align:top${c?.status==='odrzucony'?';opacity:.55':''}"><td style="white-space:nowrap">${x.termin?`<span class="badge ${cls}" data-tip="${n<0?'termin minął':n===0?'dziś':'za '+n+' dni'}">${fD(x.termin)}</span>`:'<span class="mut small">brak daty</span>'}${x.zmiana?`<div class="small" style="color:var(--warn)" data-tip="Termin zmieniony ${fD(x.zmiana.data)}">było ${fD(x.zmiana.bylo)}</div>`:''}</td>
      <td><a href="${esc(x.url)}" target="_blank" rel="noopener"><b>${esc(x.t)}</b> ↗</a>${x.od>=wk?' <span class="badge b-info">nowy</span>':''}
        <div class="mut small">${esc(x.p||'')}${x.kod?' · '+esc(x.kod):''}${x.budzet?' · budżet '+R.zl(x.budzet).replace(' zł',' EUR'):''}${x.uwaga?' · '+esc(x.uwaga):''}</div>
        ${c?`<div class="small" style="margin-top:3px">${c.status==='dodany'?'✓ dodany do katalogu':'✕ odrzucony'} · ${esc(U(c.by).name||'')} ${c.at?fDT(c.at):''}</div>`:''}</td>
      <td><span class="badge" style="background:${x.zr==='KE'?'#2fd6a022':'#ff8a5c22'};color:${x.zr==='KE'?'#2fd6a0':'#ff8a5c'}">${x.zr}</span><div class="mut small">${esc(x.st||'')}</div></td>
      <td style="white-space:nowrap">${c?`<button class="btn sm" onclick="nbSet('${esc(x.id)}',null)">↺ Przywróć</button>`:`<button class="btn sm pri" onclick="nbAdd('${esc(x.id)}')">➕ Do katalogu</button> <button class="btn sm" onclick="nbSet('${esc(x.id)}','odrzucony')">✕ Odrzuć</button>`}</td></tr>`};
  return `<div class="card"><div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:10px"><b>Pobrano ${fD(d.pobrano)}</b>${src('ke')}${src('niw')}<span style="flex:1"></span><button class="btn sm" onclick="nbReload()">↻ Odśwież</button></div>
    <div class="toolbar" style="flex-wrap:wrap"><input class="f" id="nbQ" placeholder="Szukaj (tytuł, program, kod)…" value="${esc(F.q)}" style="flex:1;min-width:200px">
      <select class="f" id="nbZ" style="width:auto"><option value="">Wszystkie źródła</option><option value="KE" ${F.zr==='KE'?'selected':''}>Komisja Europejska</option><option value="NIW" ${F.zr==='NIW'?'selected':''}>NIW-CRSO</option></select>
      <select class="f" id="nbS" style="width:auto">${[['przeglad','Do przejrzenia'],['dodany','Dodane do katalogu'],['odrzucony','Odrzucone'],['','Wszystkie']].map(([k,l])=>`<option value="${k}" ${F.st===k?'selected':''}>${l} (${k?cnt(k):(d.nabory||[]).length})</option>`).join('')}</select>
      <label class="chk"><input type="checkbox" id="nbN" ${F.nowe?'checked':''}> nowe (7 dni)</label><label class="chk"><input type="checkbox" id="nbM" ${F.zm?'checked':''}> zmieniony termin</label><label class="chk"><input type="checkbox" id="nbP" ${F.pilne?'checked':''}> termin do 30 dni</label></div>
    ${L.length?`<div class="tw"><table><tr><th>Termin</th><th>Nabór</th><th>Źródło</th><th></th></tr>${Pg.items.map(row).join('')}</table></div>${Pg.more}`:'<div class="empty">Brak naborów dla tych filtrów.</div>'}
    ${N.brak?'<div class="note" style="margin-top:10px">⚠️ Brak tabeli decyzji w bazie (migracja 021) — decyzje zapisują się tylko w tej przeglądarce.</div>':''}
    <p class="hint">Dane pobierane co noc z publicznych źródeł; terminy z NIW-CRSO odczytywane automatycznie z treści ogłoszenia — sprawdź w regulaminie. „Do katalogu” tworzy źródło finansowania w szkicu (warunki uzupełnisz w edycji), widoczne dla klientów po publikacji. Nowe nabory i zmiany terminów: powiadomienie pod dzwonkiem raz dziennie.</p></div>`;
};
R.VIEW.nabory.after=()=>{const S=()=>{rerender();const q=$('#nbQ');if(q){q.focus();q.setSelectionRange(q.value.length,q.value.length)}};
  $('#nbQ')?.addEventListener('input',e=>{N.f.q=e.target.value;S()});
  [['nbZ','zr'],['nbS','st']].forEach(([id,k])=>$('#'+id)?.addEventListener('change',e=>{N.f[k]=e.target.value;rerender()}));
  [['nbN','nowe'],['nbM','zm'],['nbP','pilne']].forEach(([id,k])=>$('#'+id)?.addEventListener('change',e=>{N.f[k]=e.target.checked;rerender()}))};
window.nbReload=()=>{N.loaded=false;loadN(true)};
async function setCall(id,status){const x=(N.data?.nabory||[]).find(y=>y.id===id);
  if(N.brak){if(status)N.calls.set(id,{id,status,title:x?.t,by:ME.id,at:new Date().toISOString()});else N.calls.delete(id);
    try{localStorage.setItem('crm.nabory.decyzje',JSON.stringify(Object.fromEntries(N.calls)))}catch(_){}rerender();return}
  await actSafe(async()=>{chk(await sb.rpc('grant_call_set',{p_id:id,p_status:status,p_title:x?.t||null,p_note:null}))});
  const r=await sb.from('grant_calls').select('id,status,title,note,by,at');if(!r.error)N.calls=new Map((r.data||[]).map(y=>[y.id,y]));rerender()}
window.nbSet=(id,st)=>setCall(id,st);
window.nbAdd=async id=>{const x=(N.data?.nabory||[]).find(y=>y.id===id);if(!x)return;
  if(!isAdmin())return toast('Źródła do katalogu dodaje Administrator — możesz odrzucić nabór albo zostawić go do przejrzenia',true);
  const d=R.edit(),pid='p'+Date.now().toString(36);
  d.programy.push({id:pid,tier:'B',nazwa:{pl:x.t.slice(0,200)},opis:{pl:[x.p,x.zr==='KE'?'program Komisji Europejskiej':'program NIW-CRSO'].filter(Boolean).join(' — ')},kwotaMin:0,kwotaMax:100000,
    formy:x.zr==='NIW'?['ngo']:['firma','ngo'],cele:[x.zr==='NIW'?'spoleczne':'innowacje'],regiony:[],slowa:'',waga:5,aktywny:false,zrodlo:x.url,...(x.termin?{termin:x.termin}:{}),nabor:x.id});
  R.saveD();await setCall(id,'dodany');grEdit(pid);toast('Dodano do szkicu jako nieaktywne — uzupełnij kwoty, dla kogo i warunki, włącz i opublikuj')};

/* --- FUNDATORZY --- */
const CEL=k=>R.PL('g.'+k),FORM=k=>R.PL('f.'+k);
const stanOf=(f,pole)=>N.stan?.stan?.[`${f.id}:${pole}`];
function stanBadge(f){const s=stanOf(f,f.programy?'programy':'url')||stanOf(f,'url');if(!s)return '<span class="mut small" data-tip="Jeszcze nie sprawdzano — sprawdzenie raz na 30 dni">—</span>';
  if(!s.ok)return `<span class="badge b-bad" data-tip="Strona nie odpowiada (${s.kod||s.blad||'błąd'}) — sprawdź adres">✗ nie działa</span>`;
  if(s.zmiana)return `<span class="badge b-warn" data-tip="Treść strony zmieniła się ${fD(s.zmiana)} — może być nowy nabór">⚠ zmiana ${fD(s.zmiana)}</span>`;
  return '<span class="badge b-good" data-tip="Strona działa">✓ działa</span>'}
R.VIEW.fundatorzy=()=>{
  if(!N.loaded)loadN();
  const L=[...(R.D().fundatorzy||[])].sort((a,b)=>(b.waga||0)-(a.waga||0)||a.nazwa.localeCompare(b.nazwa,'pl')),A=isAdmin();
  return `<div class="card"><h3>Fundatorzy i instytucje (${L.length}) ${A?'<button class="btn sm pri" onclick="fuEdit()">+ Dodaj fundatora</button>':''}</h3>
    ${L.length?`<div class="tw"><table><tr><th>Fundator</th><th>Typ</th><th>Strona</th>${A?'<th></th>':''}</tr>${L.map(f=>`<tr style="vertical-align:top${f.aktywny===false?';opacity:.5':''}">
      <td><a href="${esc(f.programy||f.url)}" target="_blank" rel="noopener"><b>${esc(f.nazwa)}</b> ↗</a><div class="mut small">${esc(R.ml(f.opis))}</div><div class="small" style="margin-top:3px">${(f.dla||[]).map(k=>`<span class="badge">${esc(FORM(k))}</span>`).join(' ')} ${(f.cele||[]).map(k=>`<span class="badge" style="background:transparent;border:1px solid var(--line)">${esc(CEL(k))}</span>`).join(' ')}</div></td>
      <td><span class="badge" style="background:${(TYP[f.typ]||TYP.prywatny)[1]}22;color:${(TYP[f.typ]||TYP.prywatny)[1]}">${esc((TYP[f.typ]||[f.typ||'—'])[0])}</span></td>
      <td style="white-space:nowrap">${stanBadge(f)}</td>
      ${A?`<td style="white-space:nowrap"><button class="btn sm" onclick="fuEdit('${esc(f.id)}')">Edytuj</button> <button class="btn sm" onclick="fuToggle('${esc(f.id)}')">${f.aktywny===false?'Włącz':'Wyłącz'}</button></td>`:''}</tr>`).join('')}</table></div>`:'<div class="empty">Brak fundatorów.</div>'}
    <p class="hint">Raport klienta pokazuje do 4 fundatorów dopasowanych do formy i celów (włączane w „Treści i ustawienia”). Strony sprawdzane automatycznie co 30 dni${N.stan?.pobrano?` — ostatnio ${fD(N.stan.pobrano)}`:''}: „zmiana” = treść strony się zmieniła (np. nowy nabór). Zmiany trafiają do szkicu — na stronę po publikacji.</p></div>`;
};
window.fuToggle=id=>{const f=R.edit().fundatorzy.find(x=>x.id===id);f.aktywny=f.aktywny===false;R.saveD()};
window.fuEdit=id=>{const E=window.GRANTY;if(!E)return toast('Brak silnika raportu',true);
  const f=id?R.D().fundatorzy.find(x=>x.id===id):{typ:'publiczny',dla:['ngo'],cele:['spoleczne'],opis:{},waga:5,aktywny:true},o=f.opis||{};
  modal(id?'Edytuj fundatora':'Nowy fundator',`<div class="form"><label class="full">Nazwa<input class="f" name="nazwa" value="${esc(f.nazwa||'')}" required></label>
    <label>Strona główna (https://…)<input class="f" type="url" name="url" value="${esc(f.url||'')}" required></label><label>Strona z programami / naborami (opcjonalnie)<input class="f" type="url" name="programy" value="${esc(f.programy||'')}"></label>
    <label>Typ<select class="f" name="typ">${Object.entries(TYP).map(([k,[l]])=>`<option value="${k}" ${f.typ===k?'selected':''}>${l}</option>`).join('')}</select></label><label>Waga (0–10)<input class="f" type="number" name="waga" min="0" max="10" value="${f.waga??5}"></label>
    <div class="full fl">Dla kogo${R.cbx('dla',E.FORMS,FORM,f.dla)}</div><div class="full fl">Obszary${R.cbx('cele',E.GOALS,CEL,f.cele)}</div>
    <label class="full">Opis (PL)<textarea class="f" name="opis_pl" rows="2">${esc(o.pl||'')}</textarea></label>
    <label>Opis (UK)<textarea class="f" name="opis_uk" rows="2">${esc(o.uk||'')}</textarea></label><label>Opis (EN)<textarea class="f" name="opis_en" rows="2">${esc(o.en||'')}</textarea></label>
    <label class="chk full"><input type="checkbox" name="aktywny" ${f.aktywny!==false?'checked':''}> Aktywny (pokazywany w raporcie klienta)</label></div>
    <p class="hint">Opis widzi klient w raporcie w swoim języku (brak tłumaczenia = opis polski).</p>`,{wide:true,ok:'Zapisz w szkicu',onOk:v=>{
      const sel=n=>[...document.querySelectorAll(`#mform [name="${n}"]:checked`)].map(x=>x.value);
      if(!(v.nazwa||'').trim())throw new Error('Podaj nazwę');for(const k of ['url','programy'])if(v[k]&&!/^https:\/\//.test(v[k]))throw new Error('Adres musi zaczynać się od https://');if(!v.url)throw new Error('Podaj adres strony');
      const n={nazwa:v.nazwa.trim(),url:v.url.trim(),typ:v.typ,dla:sel('dla'),cele:sel('cele'),waga:Math.max(0,Math.min(10,+v.waga||0)),aktywny:!!document.querySelector('#mform [name=aktywny]').checked,
        opis:Object.fromEntries(['pl','uk','en'].map(l=>[l,(v['opis_'+l]||'').trim()]).filter(([,x])=>x))};if(v.programy)n.programy=v.programy.trim();
      const d=R.edit();if(id){const t=d.fundatorzy.find(x=>x.id===id);Object.keys(t).forEach(k=>{if(k!=='id')delete t[k]});Object.assign(t,n)}else d.fundatorzy.push({id:'f'+Date.now().toString(36),...n});
      R.saveD();toast('Zapisano w szkicu — opublikuj w zakładce Publikacja')}});
};
})();
