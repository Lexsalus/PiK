/* =====================================================================
   Granty — silnik wstępnego raportu (regułowy) i słowniki.
   Wspólny dla serwisu dotacji (dotacje/index.html) i panelu w CRM (crm/granty.js → 💶 Dotacje),
   który ładuje ten plik z dotacje/assets/engine.js.
   Bez zależności od strony: nie używa DOM ani zmiennych globalnych poza window.GRANTY.

   1.1: warunki źródeł (spełnia / nie spełnia / niepotwierdzone, z cytatem i linkiem),
        ścieżki ustawowe dla organizacji i grup (art. 19a, 19b–19h, 12, 13 ustawy o pożytku),
        kwota potrzebnego dofinansowania i czas realizacji, dopasowanie fundatorów.
   ===================================================================== */
(function(){
const VERSION = '1.1.0';
const FORMS = ['firma','start','rolnik','ngo','grupa','jst'];
const GOALS = ['rozwoj','maszyny','innowacje','cyfra','oze','zatrudnienie','eksport','szkolenia','budynek','spoleczne'];
const CZAS = ['3','12','24'];   // miesiące: do 3, do 12, dłużej
const REGIONS = {
  DS:['dolnośląskie','Нижньосілезьке','Lower Silesian'], KP:['kujawsko-pomorskie','Куявсько-Поморське','Kuyavian-Pomeranian'], LU:['lubelskie','Люблінське','Lublin'],
  LB:['lubuskie','Любуське','Lubusz'], LD:['łódzkie','Лодзинське','Łódź'], MA:['małopolskie','Малопольське','Lesser Poland'], MZ:['mazowieckie','Мазовецьке','Masovian'],
  OP:['opolskie','Опольське','Opole'], PK:['podkarpackie','Підкарпатське','Subcarpathian'], PD:['podlaskie','Підляське','Podlaskie'], PM:['pomorskie','Поморське','Pomeranian'],
  SL:['śląskie','Сілезьке','Silesian'], SK:['świętokrzyskie','Свєнтокшиське','Holy Cross'], WN:['warmińsko-mazurskie','Вармінсько-Мазурське','Warmian-Masurian'],
  WP:['wielkopolskie','Великопольське','Greater Poland'], ZP:['zachodniopomorskie','Західнопоморське','West Pomeranian']
};
const LABELS = {
  pl: { 'f.firma':'Firma (działająca)','f.start':'Planuję założyć firmę','f.rolnik':'Rolnik / gospodarstwo','f.ngo':'Fundacja / stowarzyszenie','f.grupa':'Grupa nieformalna / mieszkańcy','f.jst':'Samorząd / jednostka publiczna',
'g.rozwoj':'Rozwój firmy','g.maszyny':'Maszyny i wyposażenie','g.innowacje':'Innowacje / B+R','g.cyfra':'Cyfryzacja / e-sprzedaż','g.oze':'Energia / OZE',
'g.zatrudnienie':'Zatrudnienie','g.eksport':'Eksport / targi','g.szkolenia':'Szkolenia','g.spoleczne':'Projekty społeczne','g.budynek':'Budynek / lokal',
'c.3':'do 3 miesięcy','c.12':'do roku','c.24':'dłużej niż rok',
'w.forma':'Forma prawna','w.region':'Województwo','w.kwota':'Kwota dofinansowania','w.czas':'Czas realizacji',
'w.tak':'spełnia','w.nie':'nie spełnia','w.?':'do potwierdzenia','w.czesc':'częściowo',
'w.kwota.nie':'potrzebna kwota jest niższa niż minimum ({x})','w.kwota.czesc':'potrzebna kwota przekracza maksimum — możliwe do {x}','w.kwota.?':'podaj potrzebną kwotę','w.region.?':'podaj województwo','w.cat':'katalog kancelarii' },
  uk: { 'f.firma':'Компанія (діюча)','f.start':'Планую відкрити компанію','f.rolnik':'Фермер / господарство','f.ngo':'Фонд / асоціація','f.grupa':'Неформальна група / мешканці','f.jst':'Самоврядування / публічна установа',
'g.rozwoj':'Розвиток компанії','g.maszyny':'Обладнання','g.innowacje':'Інновації / НДДКР','g.cyfra':'Цифровізація / e-торгівля','g.oze':'Енергія / ВДЕ',
'g.zatrudnienie':'Працевлаштування','g.eksport':'Експорт / виставки','g.szkolenia':'Навчання','g.spoleczne':'Соціальні проєкти','g.budynek':'Будівля / приміщення',
'c.3':'до 3 місяців','c.12':'до року','c.24':'понад рік',
'w.forma':'Правова форма','w.region':'Воєводство','w.kwota':'Сума фінансування','w.czas':'Тривалість',
'w.tak':'відповідає','w.nie':'не відповідає','w.?':'потрібно підтвердити','w.czesc':'частково',
'w.kwota.nie':'потрібна сума менша за мінімум ({x})','w.kwota.czesc':'потрібна сума перевищує максимум — можливо до {x}','w.kwota.?':'вкажіть потрібну суму','w.region.?':'вкажіть воєводство','w.cat':'каталог юридичної фірми' },
  en: { 'f.firma':'Company (operating)','f.start':'Planning to start a business','f.rolnik':'Farmer / farm','f.ngo':'Foundation / association','f.grupa':'Informal group / residents','f.jst':'Local government / public body',
'g.rozwoj':'Business growth','g.maszyny':'Machinery & equipment','g.innowacje':'Innovation / R&D','g.cyfra':'Digitalisation / e-commerce','g.oze':'Energy / renewables',
'g.zatrudnienie':'Hiring','g.eksport':'Export / trade fairs','g.szkolenia':'Training','g.spoleczne':'Social projects','g.budynek':'Building / premises',
'c.3':'up to 3 months','c.12':'up to a year','c.24':'longer than a year',
'w.forma':'Legal form','w.region':'Voivodeship','w.kwota':'Funding amount','w.czas':'Duration',
'w.tak':'met','w.nie':'not met','w.?':'to be confirmed','w.czesc':'partly',
'w.kwota.nie':'the amount needed is below the minimum ({x})','w.kwota.czesc':'the amount needed exceeds the maximum — possible up to {x}','w.kwota.?':'enter the amount needed','w.region.?':'select your voivodeship','w.cat':'law firm catalogue' }
};
/* ---------- rozpoznawanie z opisu ---------- */
const AUTO_FORM = [
  ['ngo', /fundacj|stowarzysz|organizacj[aię] pozarz|\bngo\b|klub sportow|koło gospody|koła gospody/i],
  ['grupa', /grup[aęy] nieformaln|mieszkańc|mieszkanc|sąsiedz|sasiedz|rad[aęy] osiedl|sołectw|solectw|sołtys|soltys|inicjatyw[aęy] lokaln/i],
  ['rolnik', /rolni|gospodarstw|hodowl|uprawi|sad\b|sadownic|pszczel/i],
  ['jst', /\bgmin|samorz|powiat|urząd|szkoła publ|dom kultury/i],
  ['start', /(założyć|zalozyc|otworzyć|otworzyc|rozpocząć|rozpoczac|założę|otworzę)\s+(własn\w*\s+|swoj\w*\s+)?(firm|działaln|dzialaln|biznes|sklep|salon|zakład|zaklad|warsztat|restaurac|kawiarni|gabinet)|start ?up|bezrobotn|nie mam (jeszcze )?firmy/i]
];
const AUTO_GOAL = [
  ['maszyny', /maszyn|urządze|urzadze|lini[aię] produk|sprzęt|sprzet|wyposaż|park maszyn|cnc|piec|ploter/i],
  ['innowacje', /innowac|technolog|badan|b\+r|prototyp|patent|wdroże/i],
  ['cyfra', /sklep internet|e-?sklep|online|cyfry|stron[aęy] internet|aplikacj|oprogramow|system (erp|crm)|e-commerce|internet/i],
  ['oze', /fotowolt|\boze\b|pomp[aęy] ciep|energi|panel[ei] słone|magazyn energ|termomoder/i],
  ['zatrudnienie', /zatrudni|pracownik|etat|rekrut/i],
  ['eksport', /eksport|zagranic|targ[iów]|rynk[iu] zagr|niemc|ue\b/i],
  ['szkolenia', /szkole|kurs|kompetenc|certyfik/i],
  ['budynek', /hal[aęi]\b|budyn|lokal|warsztat|remont|rozbudow|modernizac/i],
  ['spoleczne', /społeczn|spoleczn|senior|dzieci|młodzież|niepełnospr|integrac|kultur/i]
];
function analyseInput(inp){
  const txt = (inp.opis||'').toLowerCase();
  let forma = inp.forma;
  if(!forma){ forma = 'firma'; for(const [f,re] of AUTO_FORM) if(re.test(txt)){ forma=f; break; } }
  let cele = (inp.cele||[]).slice();
  if(!cele.length){ for(const [g,re] of AUTO_GOAL) if(re.test(txt)) cele.push(g); }
  if(!cele.length) cele = ['rozwoj'];
  const kwota = Math.max(0, Math.round(Number(inp.kwota)||0));
  return { txt, forma, cele, region: inp.region||'', kwota, czas: CZAS.includes(String(inp.czas)) ? String(inp.czas) : '' };
}
/* ---------- warunki źródła ----------
   Automatyczne (z pól źródła): forma prawna, województwo, kwota.
   Własne (p.warunki): { t:{pl,uk,en}|tekst, cytat, zrodlo (URL), obow (obowiązkowy), test:{ pole:'forma'|'region'|'kwota'|'czas', op:'in'|'max'|'min', val } }.
   Wynik każdego: st = 'tak' | 'nie' | '?' | 'czesc'. Źródło z niespełnionym warunkiem obowiązkowym wypada z raportu. */
function runTest(test, a){
  if(!test || !test.pole) return '?';
  const v = test.val;
  if(test.pole==='forma') return (Array.isArray(v)?v:[v]).includes(a.forma) ? 'tak' : 'nie';
  if(test.pole==='region'){ if(!a.region) return '?'; return (Array.isArray(v)?v:[v]).includes(a.region) ? 'tak' : 'nie'; }
  if(test.pole==='kwota'){ if(!a.kwota) return '?'; return test.op==='min' ? (a.kwota>=+v?'tak':'nie') : (a.kwota<=+v?'tak':'nie'); }
  if(test.pole==='czas'){ if(!a.czas) return '?'; const m=+a.czas; return test.op==='min' ? (m>=+v?'tak':'nie') : (m<=+v?'tak':'nie'); }
  return '?';
}
function checkProgram(p, a){
  const W = [];
  if((p.formy||[]).length) W.push({ k:'forma', st: p.formy.includes(a.forma)?'tak':'nie', obow:true, auto:true });
  if((p.regiony||[]).length) W.push({ k:'region', st: !a.region?'?':p.regiony.includes(a.region)?'tak':'nie', obow:true, auto:true });
  const mn = Number(p.kwotaMin)||0, mx = Number(p.kwotaMax)||0;
  if(mx) W.push({ k:'kwota', st: !a.kwota?'?':a.kwota<mn?'nie':a.kwota>mx?'czesc':'tak', obow:false, auto:true, min:mn, max:mx });
  (Array.isArray(p.warunki)?p.warunki:[]).forEach((w,i)=>{ if(!w || !w.t) return;
    W.push({ k:'w'+i, t:w.t, st: runTest(w.test, a), obow: !!w.obow, cytat: w.cytat||'', zrodlo: w.zrodlo||p.zrodlo||'' }); });
  const fail = W.find(w=>w.obow && w.st==='nie');
  return { warunki: W, odrz: fail ? fail.k : '' };
}
function scoreProgram(p, a){
  if(p.aktywny===false) return null;
  const c = checkProgram(p, a);
  const words = String(p.slowa||'').split(',').map(s=>s.trim().toLowerCase()).filter(Boolean);
  const hits = words.filter(w=>a.txt.includes(w));
  const goals = (p.cele||[]).filter(g=>a.cele.includes(g));
  const w = Number(p.waga)||0;
  let s = w*2 + Math.min(goals.length,2)*15 + Math.min(hits.length,3)*12;
  if(!goals.length && (p.cele||[]).includes('rozwoj')) s += 5;
  if(c.warunki.some(x=>x.k==='kwota' && x.st==='nie')) s -= 20;
  return { p, s, hits, goals, w, warunki: c.warunki, odrz: c.odrz };
}

/* ---------- ścieżki ustawowe dla organizacji i grup ----------
   Ustawa z 24.04.2003 o działalności pożytku publicznego i o wolontariacie (t.j. Dz.U. 2025 poz. 1338
   ze zm. Dz.U. 2026 poz. 1040 — od 1.09.2026 nowe brzmienie art. 19a). Teksty: PL / UK / EN. */
const PATH_TXT = {
  a19a: {
    t:{ pl:'Mały grant bez konkursu (art. 19a)', uk:'Малий грант без конкурсу (ст. 19a)', en:'Small grant without a competition (Art. 19a)' },
    d:{ pl:'Gmina, powiat lub województwo może zlecić zadanie o charakterze lokalnym lub regionalnym z pominięciem konkursu, gdy dofinansowanie nie przekracza 20 000 zł. Oferta (wzór uproszczony) jest publikowana na 7 dni do uwag.',
        uk:'Гміна, повіт або воєводство може доручити завдання місцевого чи регіонального характеру без конкурсу, якщо фінансування не перевищує 20 000 злотих. Пропозиція (спрощена форма) публікується на 7 днів для зауважень.',
        en:'A municipality, county or region may commission a local or regional task without a competition if the grant does not exceed PLN 20,000. The offer (simplified form) is published for 7 days for comments.' },
    b:'art. 19a ust. 1, 3–7a ustawy o pożytku (od 1.09.2026)',
    n:{ pl:'Limit: 40 000 zł rocznie od tej samej jednostki samorządu; tryb tylko w samorządach.', uk:'Ліміт: 40 000 злотих на рік від одного органу самоврядування; лише в самоврядуваннях.', en:'Limit: PLN 40,000 a year from the same local authority; local governments only.' }
  },
  a19b: {
    t:{ pl:'Inicjatywa lokalna (art. 19b–19h)', uk:'Місцева ініціатива (ст. 19b–19h)', en:'Local initiative (Art. 19b–19h)' },
    d:{ pl:'Mieszkańcy — bezpośrednio albo przez organizację — składają do gminy wniosek o wspólną realizację zadania (np. remont, zieleń, kultura, sport, edukacja, bezpieczeństwo). Wkładem może być praca społeczna, pieniądze lub rzeczy; gmina realizuje zadanie razem z wnioskodawcą.',
        uk:'Мешканці — безпосередньо або через організацію — подають до гміни заяву про спільну реалізацію завдання (ремонт, зелень, культура, спорт, освіта, безпека). Внеском може бути громадська праця, гроші чи речі; гміна реалізує завдання разом із заявником.',
        en:'Residents — directly or through an organisation — apply to the municipality to carry out a task together (e.g. renovation, greenery, culture, sport, education, safety). The contribution can be voluntary work, money or goods; the municipality carries out the task jointly with the applicant.' },
    b:'art. 19b–19h ustawy o pożytku',
    n:{ pl:'Tryb i kryteria określa uchwała rady gminy — trzeba sprawdzić, czy Twoja gmina ją przyjęła.', uk:'Порядок і критерії визначає ухвала ради гміни — перевірте, чи ваша гміна її ухвалила.', en:'The procedure and criteria are set by a municipal council resolution — check whether your municipality has adopted one.' }
  },
  a12: {
    t:{ pl:'Wniosek z własnej inicjatywy (art. 12)', uk:'Заява з власної ініціативи (ст. 12)', en:'Own-initiative proposal (Art. 12)' },
    d:{ pl:'Organizacja może sama zaproponować urzędowi realizację zadania publicznego — z opisem i szacunkowym kosztorysem. Urząd w ciągu miesiąca ocenia celowość i informuje o trybie zlecenia (np. konkurs albo mały grant).',
        uk:'Організація може сама запропонувати органу реалізацію публічного завдання — з описом і орієнтовним кошторисом. Орган протягом місяця оцінює доцільність і повідомляє про порядок доручення (конкурс або малий грант).',
        en:'An organisation may itself propose a public task to an authority — with a description and an estimated budget. Within a month the authority assesses its merit and states how it will be commissioned (e.g. a competition or a small grant).' },
    b:'art. 12 ustawy o pożytku',
    n:{ pl:'Dobra droga, gdy w programie współpracy brak pasującego konkursu.', uk:'Добрий шлях, коли в програмі співпраці немає відповідного конкурсу.', en:'A good route when the cooperation programme has no matching competition.' }
  },
  a13: {
    t:{ pl:'Otwarty konkurs ofert (art. 11, 13)', uk:'Відкритий конкурс пропозицій (ст. 11, 13)', en:'Open call for offers (Art. 11, 13)' },
    d:{ pl:'Podstawowy tryb dotacji z gmin, powiatów, województw i ministerstw. Ogłoszenie podaje zadanie, kwotę, terminy i kryteria; na złożenie oferty jest co najmniej 21 dni.',
        uk:'Основний порядок дотацій від гмін, повітів, воєводств і міністерств. Оголошення містить завдання, суму, терміни й критерії; на подання пропозиції щонайменше 21 день.',
        en:'The standard grant procedure of municipalities, counties, regions and ministries. The notice states the task, amount, dates and criteria; offers can be submitted for at least 21 days.' },
    b:'art. 11, 13–15 ustawy o pożytku',
    n:{ pl:'Od 1.09.2026 przy wsparciu zadania wymagany jest wkład rzeczowy lub osobowy (albo finansowy, jeśli ogłoszenie na to pozwala).', uk:'З 1.09.2026 при підтримці завдання потрібен речовий або особовий внесок (або фінансовий, якщо оголошення дозволяє).', en:'Since 1.09.2026 supported tasks require an in-kind or personal contribution (or a financial one if the notice allows it).' }
  }
};
const WHY = {
  pl:{ ngo:'dla organizacji pozarządowych i podmiotów z art. 3 ust. 3', grupa_nie:'tylko dla organizacji — grupa może działać przez organizację partnerską', kw_ok:'kwota mieści się w limicie 20 000 zł', kw_nie:'kwota powyżej limitu 20 000 zł', kw_q:'podaj kwotę — limit to 20 000 zł', zakres_ok:'opis pasuje do zakresu inicjatywy lokalnej', zakres_q:'sprawdź, czy zadanie mieści się w zakresie z art. 19b', firma:'nie dla firm', mieszk:'dla mieszkańców i organizacji' },
  uk:{ ngo:'для громадських організацій і суб’єктів зі ст. 3 п. 3', grupa_nie:'лише для організацій — група може діяти через партнерську організацію', kw_ok:'сума в межах ліміту 20 000 злотих', kw_nie:'сума понад ліміт 20 000 злотих', kw_q:'вкажіть суму — ліміт 20 000 злотих', zakres_ok:'опис відповідає сфері місцевої ініціативи', zakres_q:'перевірте, чи завдання входить до сфери ст. 19b', firma:'не для компаній', mieszk:'для мешканців і організацій' },
  en:{ ngo:'for NGOs and entities under Art. 3(3)', grupa_nie:'organisations only — a group can act through a partner organisation', kw_ok:'the amount is within the PLN 20,000 limit', kw_nie:'the amount exceeds the PLN 20,000 limit', kw_q:'enter the amount — the limit is PLN 20,000', zakres_ok:'the description fits the scope of a local initiative', zakres_q:'check whether the task fits the scope of Art. 19b', firma:'not for companies', mieszk:'for residents and organisations' }
};
const LOCAL_SCOPE = /remont|plac\w* zabaw|boisk|ziele|park|drog|chodnik|świetlic|swietlic|kultur|sport|edukac|szkoł|szkol|bezpiecz|rewitaliz|ekolog|przyrod|turyst|senior|dzieci|młodzież|mlodziez|integrac|mała architekt|kanalizac|wodociąg/i;
function sciezki(a){
  if(!['ngo','grupa'].includes(a.forma)) return [];
  const ngo = a.forma==='ngo', out = [];
  const add = (id, st, why) => out.push({ id, st, why, ...PATH_TXT[id] });
  add('a19a', !ngo ? 'nie' : !a.kwota ? '?' : a.kwota<=20000 ? 'tak' : 'nie', !ngo ? 'grupa_nie' : !a.kwota ? 'kw_q' : a.kwota<=20000 ? 'kw_ok' : 'kw_nie');
  const zak = LOCAL_SCOPE.test(a.txt) || a.cele.some(g=>['spoleczne','budynek','szkolenia'].includes(g));
  add('a19b', zak ? 'tak' : '?', zak ? 'zakres_ok' : 'zakres_q');
  add('a12', ngo ? 'tak' : 'nie', ngo ? 'ngo' : 'grupa_nie');
  add('a13', ngo ? 'tak' : 'nie', ngo ? 'ngo' : 'grupa_nie');
  const ord = { tak:0, '?':1, nie:2 };
  return out.sort((x,y)=>ord[x.st]-ord[y.st]);
}
/* ---------- fundatorzy: kto jeszcze finansuje podobne działania ---------- */
function matchFunders(list, a, n){
  return (list||[]).filter(f=>f && f.aktywny!==false && (!(f.dla||[]).length || f.dla.includes(a.forma)))
    .map(f=>({ f, s: (f.cele||[]).filter(g=>a.cele.includes(g)).length*10 + (f.waga||0) }))
    .filter(x=>x.s>0).sort((x,y)=>y.s-x.s).slice(0, n||4).map(x=>x.f);
}
function buildReport(programs, inp, opts={}){
  const a = analyseInput(inp);
  const scored = programs.map(p=>scoreProgram(p,a)).filter(Boolean).sort((x,y)=>y.s-x.s || (Number(y.p.kwotaMax)||0)-(Number(x.p.kwotaMax)||0));
  const ok = scored.filter(x=>!x.odrz), odrzucone = scored.filter(x=>x.odrz);
  const tiers = opts.planC ? ['A','B','C'] : ['A','B'];
  // do planów nie trafia źródło, którego minimum przekracza potrzebną kwotę (zostaje na liście z oceną „nie spełnia”)
  const fit = ok.filter(x=>!x.warunki.some(w=>w.k==='kwota' && w.st==='nie'));
  const plans = tiers.map(tr=>{ const best = fit.find(x=>(x.p.tier||'A')===tr); return best ? { tier:tr, ...best } : null; }).filter(Boolean);
  const total = plans.reduce((s,x)=>s+(Number(x.p.kwotaMax)||0),0);
  return { a, plans, total, all:ok, odrzucone, sciezki: opts.sciezki===false ? [] : sciezki(a), fundatorzy: matchFunders(opts.fundatorzy, a, opts.nFund) };
}
window.GRANTY = { VERSION, FORMS, GOALS, CZAS, REGIONS, LABELS, PATH_TXT, WHY, analyseInput, checkProgram, scoreProgram, sciezki, matchFunders, buildReport };
})();
