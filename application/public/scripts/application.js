const MAISON_DEF_NIV = [0,1,4,9,16,25,36,49,64];

const CHANTIERS_DEF = [
  {id:'grandFosse',   name:'Grand Fossé',       vals:[0,10,30,55,85,120,160]},
  {id:'murailleEvo',  name:'Muraille évolutive', vals:[0,55,85,120,170,235,315]},
  {id:'tourelles',    name:'Tourelles à eau',    vals:[0,70,126,182,238,322,406]},
  {id:'lanceGrenade', name:'Lance Grenades',     vals:[0,40,70,115,190,280,380]},
];

const CHANTIERS_MODIF = [
  {id:'fdd', name:'Fixation de Défense (FDD)',   levels:['Non construit','Base','Niveau 1','Niveau 2','Niveau 3'], multi:[1,1.5,2,2.5,3]},
  {id:'ad',  name:'Ajustement Défensif (AD)',    levels:['Non construit','Base','Niveau 1','Niveau 2','Niveau 3'], coef:[0,.10,.11,.12,.13]},
  {id:'qc',  name:'Quartier Circulaire (QC)',    levels:['Non construit','Construit']},
  {id:'hf',  name:'Habitations Fortifiées (HF)', levels:['Non construit','Construit']},
  {id:'spa', name:'Source purificatrice d’âme (SPA)', levels:['Non construite','Base · 4 % par âme rouge','Niveau 1 · 4 % par âme rouge','Niveau 2 · 2 % par âme rouge','Niveau 3 · 2 % par âme rouge']},
  {id:'manu',name:'Manufacture',                 levels:['Non construite','Construite']},
  {id:'pu',  name:"Plan d'urbanisme (PU)",       levels:['Non construit','Construit']},
  {id:'reactor', name:'Réacteur soviétique',    levels:['Non construit','Construit']},
];

let data={}, currentProfile=null, currentDay=1;

function load(){try{data=JSON.parse(localStorage.getItem('jarpen_data')||'{}');}catch(e){data={};}}
function save(){localStorage.setItem('jarpen_data',JSON.stringify(data));}
function getProfile(id){return data.profiles?.[id];}
function getDayData(pid,day){return getProfile(pid)?.days?.[day]||{};}
function setDayData(pid,day,obj){
  if(!data.profiles[pid].days)data.profiles[pid].days={};
  data.profiles[pid].days[day]={...getDayData(pid,day),...obj};save();
}
function readObservedDay() {
  const profile = getProfile(currentProfile);
  const snapshot = profile?.myhordes?.town;
  if (Number(snapshot?.days) === currentDay) return MH.read(snapshot);
  return getDayData(currentProfile, currentDay).myhordesObserved;
}

function inheritDay(pid,day){
  if(day<=1)return;
  const prev=getDayData(pid,day-1),curr=getDayData(pid,day);
  if(Object.keys(curr).length===0&&Object.keys(prev).length>0){
    const inh={};if(prev.chantiers)inh.chantiers=JSON.parse(JSON.stringify(prev.chantiers));
    if (Array.isArray(prev.residences)) inh.residences = prev.residences.map(home => ({ ...home, done: [] }));
    if (prev.manualBuilt) inh.manualBuilt = [...prev.manualBuilt];
    if (prev.selection?.confirmed?.length) inh.selection = { confirmed: [...prev.selection.confirmed] };
    setDayData(pid,day,inh);
  }
}

function refreshProfileSelect(){
  const sel=document.getElementById('profileSelect');
  sel.innerHTML='<option value="">— Choisir une ville —</option>';
  Object.entries(data.profiles||{}).forEach(([id,p])=>{
    const o=document.createElement('option');o.value=id;o.textContent=p.name;
    if(id===currentProfile)o.selected=true;sel.appendChild(o);
  });
}

function loadProfile(){
  currentProfile=document.getElementById('profileSelect').value||null;
  currentDay=currentProfile?(getProfile(currentProfile).lastDay||1):1;
  updateCityHero();
  const has=!!currentProfile;
  document.getElementById('dayNav').style.display=has?'flex':'none';
  document.getElementById('btnDelete').style.display=has?'':'none';
  document.getElementById('no-profile-msg').style.display=has?'none':'';
  document.getElementById('main-content').classList.toggle('hidden',!has);
  for (const tab of document.querySelectorAll('.nav-btn')) tab.hidden = !has && tab.getAttribute('aria-label') !== 'Sélection libre';
  document.getElementById('bankOpen').hidden = !has;
  if (!has && !document.getElementById('tab-libre').classList.contains('active')) {
    document.querySelectorAll('.nav-btn').forEach(tab => { tab.classList.remove('active'); tab.removeAttribute('aria-current'); });
  }
  if (has && !document.querySelector('.nav-btn.active')) openPlanningTab('chantiers');
  if (document.getElementById('tab-libre').classList.contains('active')) planningNavigation('libre');
  if (!has) document.getElementById('paGauge').hidden = true;
  saveActiveProfile();
  if(has){inheritDay(currentProfile,currentDay);renderAll();}
}

function updateCityHero() {
  const town = getProfile(currentProfile);
  document.getElementById('heroKicker').textContent = town ? 'Les reliques de la Järpen' : 'La Sainte Table';
  document.getElementById('jarpen-title').textContent = town ? town.name + ' – Jour ' + currentDay : document.title;
}

function changeDay(d){
  const nd=currentDay+d;if(nd<1)return;
  currentDay=nd;getProfile(currentProfile).lastDay=currentDay;save();
  updateCityHero();
  inheritDay(currentProfile,currentDay);renderAll();
}

/* ── MAISONS ── */
function buildMaisonsTable(){
  const tbody=document.getElementById('maisonsTableBody');tbody.innerHTML='';
  for(let niv=0;niv<=8;niv++){
    const tr=document.createElement('tr');
    tr.innerHTML=`<td>Niv ${niv}</td>`
      + Object.entries({c:'Héros',g:'Gardiens',h:'Habitants'}).map(([id,label]) =>
        `<td class="center"><input aria-label="${label} niveau ${niv}" type="number" min="0" value="0" id="maison_${id}_${niv}" oninput="updateMaisonsTotal();saveDay();updateAmelSummary()"></td>`).join('');
    tbody.appendChild(tr);
  }
}
function getMaisonsData(){
  const maisons = { c: {}, g: {}, h: {} };
  for (const [type, counts] of Object.entries(maisons)) {
    for (let i = 0; i <= 8; i++) {
      counts[i] = Math.max(0, parseInt(document.getElementById(`maison_${type}_${i}`)?.value, 10) || 0);
    }
  }
  return maisons;
}

function housePoints(maisons, reinforcements, fortified) {
  return MAISON_DEF_NIV.reduce((total, base, i) => {
    const heroes = (maisons.c[i] || 0) + (maisons.g[i] || 0);
    const residents = heroes + (maisons.h[i] || 0);
    return total + base * residents + 2 * heroes + (fortified ? 4 * residents : 0);
  }, reinforcements);
}

function simulatedHousePoints() {
  const nr = Math.max(0, Number(document.getElementById('nbRenforts').value) || 0);
  const homes = houseRegistry().homes;
  const fortified = getChantierLvl('hf') > 0;
  if (homes.length && homes.every(home => home.level != null) && !document.getElementById('maisonsDetail').open) {
    return homes.reduce((sum, home) => sum + MAISON_DEF_NIV[home.level] + (home.hero ? 2 : 0) +
      (fortified ? 4 : 0) + MAISONS.defenseFromExtensions(home), nr);
  }
  return housePoints(getMaisonsData(), nr, fortified);
}

function updateMaisonsTotal(){
  const reported = readObservedDay()?.houses;
  const usingApi = document.getElementById('maisonsApi').checked && reported !== undefined;
  const total = usingApi ? reported : MH.houseContribution(simulatedHousePoints(), getQCLevel() > 0);
  document.querySelector('#maisonsTotal span').textContent = total;
  return total;
}

function loadMaisonsFields(maisons){
  for (const type of ['c', 'g', 'h']) {
    for (let i = 0; i <= 8; i++) document.getElementById(`maison_${type}_${i}`).value = maisons?.[type]?.[i] ?? 0;
  }
  updateMaisonsTotal();
}

function renderChantiers(){
  const dd = getDayData(currentProfile, currentDay);
  const ch = { ...dd.chantiers };
  ch.reactor ??= Number(MH.reactorBuilt(readObservedDay()));

  const defList=document.getElementById('chantiersList');defList.innerHTML='';
  CHANTIERS_DEF.forEach(c=>{
    const lvl=ch[c.id]??0;
    const row=document.createElement('div');row.className='chantier-row';
    const opts=c.vals.map((_,i)=>`<option value="${i}" ${i===lvl?'selected':''}>${i===0?'Non construit':i===1?'Base':'Niveau '+(i-1)}</option>`).join('');
    row.innerHTML=`<div class="chantier-name">${c.name}</div>`
      +`<select class="chantier-sel" aria-label="${c.name}" onchange="updateChantier('${c.id}',this.value)">${opts}</select>`;
    defList.appendChild(row);
  });

  const modList=document.getElementById('modifList');modList.innerHTML='';
  CHANTIERS_MODIF.forEach(c=>{
    const lvl=ch[c.id]??0;
    const row=document.createElement('div');row.className='chantier-row';
    const opts=c.levels.map((l,i)=>`<option value="${i}" ${i===lvl?'selected':''}>${l}</option>`).join('');
    row.innerHTML=`<div class="chantier-name">${c.name}</div>`
      +`<select class="chantier-sel" data-cid="${c.id}" aria-label="${c.name}" onchange="updateChantier('${c.id}',this.value)">${opts}</select>`;
    modList.appendChild(row);
  });

  updateVoteSelect();
  // Sauvegarder les valeurs affichées dans les selects (DOM → données)
  const chToSave={...ch};
  document.querySelectorAll('.chantier-sel[data-cid]').forEach(el=>{
    chToSave[el.dataset.cid]=parseInt(el.value)||0;
  });
  setDayData(currentProfile,currentDay,{chantiers:chToSave});
  updateMaisonsTotal();
}

function updateChantier(id,val){
  const dd=getDayData(currentProfile,currentDay),ch=dd.chantiers||{};
  ch[id]=parseInt(val);setDayData(currentProfile,currentDay,{chantiers:ch});renderChantiers();updateAmelSummary();
  toggleReacteur();
  renderSoulDefense();
}

function updateVoteSelect(){
  const dd=getDayData(currentProfile,currentDay),ch=dd.chantiers||{};
  const sel=document.getElementById('voteSoir'),prev=dd.voteSoir||'';
  sel.innerHTML='<option value="">Aucun</option>';
  CHANTIERS_DEF.forEach(c=>{
    const lvl=ch[c.id]??0;
    if(lvl>=1&&lvl<c.vals.length-1){
      const o=document.createElement('option');o.value=c.id;o.textContent=c.name;
      if(prev===c.id)o.selected=true;sel.appendChild(o);
    }
  });
  ['fdd','ad','spa'].forEach(id=>{
    const c=CHANTIERS_MODIF.find(x=>x.id===id),lvl=ch[id]??0;
    if(lvl>=1&&lvl<c.levels.length-1){
      const o=document.createElement('option');o.value=id;o.textContent=c.name;
      if(prev===id)o.selected=true;sel.appendChild(o);
    }
  });
  updateVoteDetails();
}

function updateVoteDetails(){
  const dd=getDayData(currentProfile,currentDay),ch=dd.chantiers||{};
  const vote=document.getElementById('voteSoir').value;
  const nivField=document.getElementById('voteNiveauField'),gainField=document.getElementById('voteGainField'),nivSel=document.getElementById('voteNiveau');
  if(!vote){
    nivField.classList.add('hidden');gainField.classList.add('hidden');
    setDayData(currentProfile,currentDay,{voteSoir:'',voteNiveau:null});return;
  }
  setDayData(currentProfile,currentDay,{voteSoir:vote});
  const defC=CHANTIERS_DEF.find(c=>c.id===vote),modC=CHANTIERS_MODIF.find(c=>c.id===vote);
  if(defC){
    const curLvl=ch[vote]??0,maxLvl=defC.vals.length-1;
    nivSel.innerHTML='';
    const i = Math.min(curLvl + 1, maxLvl);
    const o = document.createElement('option');
    o.value = i;
    o.textContent = 'Niveau ' + (i - 1) + ' (' + defC.vals[i] + ' def)';
    nivSel.appendChild(o);
    nivField.classList.remove('hidden');
    const tgt=parseInt(nivSel.value);
    gainField.classList.remove('hidden');gainField.textContent='+'+(defC.vals[tgt]-defC.vals[curLvl])+' def gagnés';
    setDayData(currentProfile,currentDay,{voteNiveau:tgt});
  } else if(modC){
    const curLvl=ch[vote]??0,newLvl=Math.min(curLvl+1,modC.levels.length-1);
    nivField.classList.add('hidden');
    let gainTxt='';
    if(vote==='fdd')gainTxt=modC.multi[curLvl]+'× → '+modC.multi[newLvl]+'×';
    else if(vote==='ad')gainTxt='+'+Math.round(modC.coef[curLvl]*100)+'% → +'+Math.round(modC.coef[newLvl]*100)+'%';
    else if(vote==='spa')gainTxt=modC.levels[newLvl];
    gainField.classList.remove('hidden');gainField.textContent=gainTxt;
    setDayData(currentProfile,currentDay,{voteNiveau:newLvl});
  }
}

function onVoteNiveauChange(){
  const dd=getDayData(currentProfile,currentDay),ch=dd.chantiers||{};
  const vote=document.getElementById('voteSoir').value,tgt=parseInt(document.getElementById('voteNiveau').value);
  const defC=CHANTIERS_DEF.find(c=>c.id===vote);
  if(defC){const curLvl=ch[vote]??0;document.getElementById('voteGainField').textContent='+'+(defC.vals[tgt]-defC.vals[curLvl])+' def gagnés';}
  setDayData(currentProfile,currentDay,{voteNiveau:tgt});
}

/* ── PRÉVISION ── */
const DEFENSE_DEFAULTS = {
  estim: 0, estimMin: '', risque: 0, defHab: 0, defChantiers: '',
  nbOD: 0, nbODPrevus: 0, nbGardiens: 0, defAmes: '', nbRenforts: 0,
  amesRouges: 0, amesPotentielles: 0, amesAPurifier: 0, debordementChoisi: 0,
  reacteurActif: '0', reacteurPerte: 150
};

function loadPrevisionFields(){
  const p = getDayData(currentProfile, currentDay).prevision || {};
  const observed = readObservedDay();
  const wall = MH.wallReading(observed);
  renderDefenseReading(observed);
  for (const [id, fallback] of Object.entries(DEFENSE_DEFAULTS)) document.getElementById(id).value = p[id] ?? fallback;
  if (p.murailleConstruite === undefined && wall.built && p.defChantiers != null) {
    document.getElementById('defChantiers').value = Math.max(0, p.defChantiers - wall.defense);
  }
  document.getElementById('murailleConstruite').checked = p.murailleConstruite ?? wall.built ?? (p.defBase > 10);
  document.getElementById('defAmes').value = p.defAmes ?? observed?.souls ?? '';
  document.getElementById('maisonsApiField').hidden = observed?.houses === undefined;
  document.getElementById('maisonsApi').checked = observed?.houses !== undefined && p.maisonsApi !== false;
  document.getElementById('inclureAmesPotentielles').checked = Boolean(p.inclureAmesPotentielles);
  toggleSoulFields();
  renderSoulDefense();
  document.getElementById('utiliserDebordement').checked = Boolean(p.utiliserDebordement);
  toggleOverflowFields();
  toggleReacteur();
  loadMaisonsFields(p.maisons);
  document.getElementById('emptyState').style.display = '';
  document.getElementById('resultContent').classList.add('hidden');
}

function toggleSoulFields(){
  document.getElementById('soulsScenario').hidden = !document.getElementById('inclureAmesPotentielles').checked;
}

function toggleOverflowFields() {
  const enabled = document.getElementById('utiliserDebordement').checked;
  document.getElementById('overflowScenario').hidden = !enabled;
  document.getElementById('defHab').disabled = enabled;
}

function toggleReacteur() {
  const built = getChantierLvl('reactor') > 0;
  document.getElementById('reacteurSection').hidden = !built;
  document.getElementById('reacteurField').hidden = !built || document.getElementById('reacteurActif').value !== '1';
}

function defenseField(id) {
  return Math.max(0, MH.number(document.getElementById(id).value) ?? 0);
}

function soulScenario(chantiers = getDayData(currentProfile, currentDay).chantiers ?? {}) {
  const certain = TRAVAUX.qty(defenseField('amesRouges'));
  const potential = document.getElementById('inclureAmesPotentielles').checked ? TRAVAUX.qty(defenseField('amesPotentielles')) : 0;
  const purify = TRAVAUX.qty(defenseField('amesAPurifier'));
  const currentPurifierLevel = (chantiers.spa ?? 0) - 1;
  const acquired = defenseField('defAmes');
  const gain = MH.purificationDefense(purify, currentPurifierLevel);
  return { redSouls: certain + potential, purify, currentPurifierLevel, acquired, gain, total: acquired + gain };
}

function renderSoulDefense(souls = soulScenario()) {
  showDefenseValue(document.getElementById('defAmesTotal'), souls.total);
}

function saveDay(changed){
  if (!currentProfile) return;
  const previous = getDayData(currentProfile, currentDay).prevision || {};
  const p = {};
  for (const [id, fallback] of Object.entries(DEFENSE_DEFAULTS)) {
    const value = document.getElementById(id).value;
    p[id] = typeof fallback === 'string' ? value : Math.max(0, Number(value) || 0);
  }
  p.murailleConstruite = document.getElementById('murailleConstruite').checked;
  p.murailleModifiee = changed === 'murailleConstruite' || Boolean(previous.murailleModifiee);
  p.amesPurifieesModifiees = changed === 'defAmes' ? p.defAmes !== '' : Boolean(previous.amesPurifieesModifiees);
  p.inclureAmesPotentielles = document.getElementById('inclureAmesPotentielles').checked;
  p.utiliserDebordement = document.getElementById('utiliserDebordement').checked;
  p.maisons = getMaisonsData();
  p.maisonsApi = document.getElementById('maisonsApi').checked;
  setDayData(currentProfile, currentDay, { prevision: p });
  if (changed === 'amesAPurifier' || changed === 'defAmes') renderSoulDefense();
}

function calculer(){
  const dd = getDayData(currentProfile, currentDay);
  const ch = dd.chantiers || {};
  const observed = readObservedDay();
  const field = defenseField;
  const vote = dd.voteSoir;
  const defenseVote = CHANTIERS_DEF.find(c => c.id === vote);
  const nextLevel = (id, max) => {
    const current = ch[id] ?? 0;
    return vote === id && current > 0 ? Math.min(current + 1, max) : current;
  };
  const max = field('estim');
  if (max <= 0) {
    document.getElementById('emptyState').textContent = 'Renseigne l’estimation haute des zombies pour calculer la prévision.';
    document.getElementById('emptyState').style.display = '';
    document.getElementById('resultContent').classList.add('hidden');
    return;
  }
  const bank = field('nbOD');
  const moreItems = field('nbODPrevus');
  const observedFdd = observed?.levels?.fdd ?? 0;
  const observedAd = observed?.levels?.ad ?? 0;
  const observedItemFactor = observed?.itemFactor ?? MH.itemScale(observedFdd);
  const itemFactor = level => level === observedFdd ? observedItemFactor : MH.itemScale(level);
  const items = Math.floor((bank + moreItems) * itemFactor(ch.fdd ?? 0));
  const votedItemFactor = itemFactor(nextLevel('fdd', 4));
  const votedItems = Math.floor((bank + moreItems) * votedItemFactor);
  const plannedHousing = ameliorations.reduce((gain, row) => gain + calcAmelStats(row).gainBrut, namedPlanForecast().gain);
  const houses = updateMaisonsTotal() + upgradeContribution(plannedHousing);
  const observedScale = observed?.overallScale ?? MH.scale(observedAd);
  const defenseFactor = level => level === observedAd ? observedScale : MH.scale(level);
  const beforeVoteScale = defenseFactor(ch.ad ?? 0);
  const scale = defenseFactor(nextLevel('ad', 4));
  const observedBase = observed?.base ?? 10;
  const wall = MH.wallReading(observed);
  const souls = soulScenario(ch);
  renderSoulDefense(souls);
  const remaining = MH.unallocatedDefense(observed, observedScale, observedItemFactor, souls.acquired);
  const currentVote = defenseVote ? ch[vote] ?? 0 : 0;
  const nominalGain = defenseVote && currentVote > 0
    ? (defenseVote.vals[currentVote + 1] ?? defenseVote.vals[currentVote]) - defenseVote.vals[currentVote] : 0;
  const knownConditionalVote = vote === 'tourelles' || vote === 'lanceGrenade';
  const wallDefense = document.getElementById('murailleConstruite').checked
    ? (wall.built ? wall.defense : MH.wallDefense) : 0;
  const knownBuildings = CHANTIERS_DEF.reduce((total, project) => total + (project.vals[ch[project.id]] ?? 0), 0);
  const cityBuildings = MH.number(document.getElementById('defChantiers').value) ?? knownBuildings;
  const baseBuildings = Math.max(0, cityBuildings) + wallDefense;
  const guard = field('nbGardiens') * 5;
  const low = MH.number(document.getElementById('estimMin').value);
  const useOverflow = document.getElementById('utiliserDebordement').checked;
  const plan = {
    max, min: low, margin: field('risque') / 100, redSouls: souls.redSouls,
    purify: souls.purify, currentPurifierLevel: souls.currentPurifierLevel,
    purifierLevel: nextLevel('spa', 4) - 1,
    allowance: field(useOverflow ? 'debordementChoisi' : 'defHab'),
    base: observedBase, buildings: baseBuildings, items, guards: guard, houses, other: remaining,
    souls: souls.total, voteGain: nominalGain + votedItems - items,
    reactorLoss: ch.reactor > 0 && document.getElementById('reacteurActif').value === '1' ? field('reacteurPerte') : 0,
    beforeVoteScale, scale, devastated: observed?.devastated
  };
  const result = MH.forecast(plan);
  document.getElementById('resZombiesNet').textContent = result.net + ' zombies';
  showDefenseValue(document.getElementById('resDefenseBrute'), result.required);
  showDefenseValue(document.getElementById('resDefenseAvantVote'), result.displayedTarget);

  const warnings = [];
  if (knownConditionalVote && nominalGain > 0) warnings.push('Gain de vote nominal. Vérifie l’eau ou les pamplemousses explosifs.');
  if (plan.reactorLoss > 0) warnings.push('Perte du réacteur simulée, selon la valeur saisie.');
  if (plan.devastated) warnings.push('La ville est dévastée. La défense de la ville ne couvre plus l’attaque.');
  const resultNote = document.getElementById('defenseScenarioNote');
  resultNote.hidden = warnings.length === 0;
  resultNote.textContent = warnings.join(' ');

  const allowanceLabel = useOverflow ? 'Débordement accepté' : 'Marge de défense individuelle';
  const lines = [
    '[rp=Attaque :zombie:]',
    `Estimation : ${low === undefined ? '—' : low} à ${max} :zombie:`,
    `Âmes rouges prises en compte : ${plan.redSouls} · purifications prévues : ${souls.purify}, dont ${result.purified} rouges · rouges restantes : ${result.remainingSouls}`,
    `Attaque après correction : ${result.attack} :zombie:`,
    `${allowanceLabel} : ${result.allowance} :zombie:`,
    `Zombies à défendre net : ${result.net} :zombie:`,
    '[/rp]', '[rp=Ville :build:]',
    `Base : ${plan.base} :def: · chantiers : ${plan.buildings} :def: · habitations : ${houses} :def: · gardiens : ${guard} :def:`,
    `OD : ${bank} en banque + ${moreItems} prévus, × ${votedItemFactor} après vote = ${votedItems} :def:`,
    `Âmes purifiées : ${plan.souls} :def: (dont ${souls.gain} :def: prévues) · autres contributions estimées : ${plan.other} :def:`,
    ...(result.required === null ? [] : [
      `Défense brute à faire (hors AD) : ${result.required} :def:`,
      `Défense à afficher avant le vote et l’attaque : ${result.displayedTarget} :def:`
    ]),
    ...warnings, '[/rp]'
  ];
  document.getElementById('texteOutput').textContent = lines.join('\n');
  document.getElementById('emptyState').style.display = 'none';
  document.getElementById('resultContent').classList.remove('hidden');
  setDayData(currentProfile, currentDay, { resultats: {
    attaque: result.attack, defMaisons: houses, zombiesADefendre: result.net,
    defenseBruteAAjouter: result.required, defenseAvantVote: result.displayedTarget
  }});
}

/* ── PA ── */
function loadPaFields(){
  const dd=getDayData(currentProfile,currentDay),p=dd.pa||{};
  ['pa_nbOuvriers','pa_nbTechs','pa_cs1','pa_cs2','pa_drogues','pa_consommables','pa_nbCitoyens','pa_rab'].forEach(id=>{
    const el=document.getElementById(id);if(el)el.value=p[id.replace('pa_','')]||0;
  });
  document.getElementById('pa_erreur').value=p.erreur??5;
  document.getElementById('pa_ouvrierBudget').value=p.ouvrierBudget??16;
  document.getElementById('pa_techBudget').value=p.techBudget??6;
  document.getElementById('pa_guitareParticipants').value=p.guitareParticipants??'';
  ['b7','pdo','guitare','des','cartes','porte'].forEach(id=>{
    const el=document.getElementById('pa_'+id);if(el)el.checked=!!p[id];
  });
  renderPAEstimate();
}

function savePaDay(){
  if(!currentProfile)return;
  const p={};
  ['nbOuvriers','nbTechs','cs1','cs2','drogues','consommables','nbCitoyens','rab','ouvrierBudget','techBudget'].forEach(id=>{
    const el=document.getElementById('pa_'+id);if(el)p[id]=parseFloat(el.value)||0;
  });
  p.erreur=parseFloat(document.getElementById('pa_erreur').value)||0;
  p.guitareParticipants=document.getElementById('pa_guitareParticipants').value;
  ['b7','pdo','guitare','des','cartes','porte'].forEach(id=>{p[id]=document.getElementById('pa_'+id)?.checked||false;});
  setDayData(currentProfile,currentDay,{pa:p});
  renderPAEstimate();
}

function renderPAEstimate(){
  const nbOuvriers=parseFloat(document.getElementById('pa_nbOuvriers').value)||0;
  const b7=document.getElementById('pa_b7').checked;
  const pdo=document.getElementById('pa_pdo').checked;
  const nbTechs=parseFloat(document.getElementById('pa_nbTechs').value)||0;
  const cs1=parseFloat(document.getElementById('pa_cs1').value)||0;
  const cs2=parseFloat(document.getElementById('pa_cs2').value)||0;
  const drogues=Math.max(0,Number(document.getElementById('pa_drogues').value)||0);
  const paConsommables=Math.max(0,Number(document.getElementById('pa_consommables').value)||0);
  const guitare=document.getElementById('pa_guitare').checked;
  const nbCitoyens=parseFloat(document.getElementById('pa_nbCitoyens').value)||0;
  const des=document.getElementById('pa_des').checked;
  const cartes=document.getElementById('pa_cartes').checked;
  const porte=document.getElementById('pa_porte').checked;
  const rab=parseFloat(document.getElementById('pa_rab').value)||0;
  const erreurPct=(parseFloat(document.getElementById('pa_erreur').value)||0)/100;

  const paParOuvrier=Math.max(0,Number(document.getElementById('pa_ouvrierBudget').value)||0)+(b7?1:0)+(pdo?1:0);
  const paOuvriers=nbOuvriers*paParOuvrier;
  const paTechs=nbTechs*Math.max(0,Number(document.getElementById('pa_techBudget').value)||0);
  const paCS=(cs1+2*cs2)*2/3;
  // Guitare : +1 PA par citoyen en ville + par drogué/alcoolisé
  const participants = Math.max(0, Math.min(nbCitoyens,
    MH.number(document.getElementById('pa_guitareParticipants').value) ?? nbCitoyens));
  const paGuitare=guitare?participants+Math.min(participants,drogues):0;

  // Dés : 1 chance sur 6 de donner +1 PA par citoyen
  const paDes=des?nbCitoyens/6:0;

  // Cartes : quatre as, la dame de cœur et la carte des règles.
  const paCartes=cartes?nbCitoyens*6/54:0;

  const paPorte=porte?1:0;
  const paDivers=paConsommables+paGuitare+paDes+paCartes-paPorte;
  const somme=paOuvriers+paTechs+paCS+paDivers+rab;
  const total=Math.floor(Math.max(0,somme)*(1-Math.max(0,Math.min(1,erreurPct)))+1e-9);

  document.getElementById('res_paTotal').textContent=total+' :pa:';

  const texte=`[rp=Décompte des :pa:]
${nbOuvriers} Ouvriers pour ${paOuvriers} :pa:
${nbTechs} Techs pour ${paTechs} :pa:
${paCS.toFixed(2)} :pa: des coins sieste (${cs1} CS1 et ${cs2} CS2)
Guitare : jusqu’à ${paGuitare} :pa: (${participants} participants éligibles)
Consommables planifiés : ${paConsommables} :pa:
Dés : +${paDes.toFixed(2)} :pa: en moyenne
Cartes : +${paCartes.toFixed(2)} :pa: en moyenne
Réserve manœuvre de porte : ${paPorte} :pa:
Rab expéditions : ${rab} :pa:
Pourcentage d'erreur pris en compte : ${Math.round(erreurPct*100)} %
Total des :pa: : ${total} :pa:
[/rp]`;

  document.getElementById('texteOutputPA').textContent=texte;
  const previous = finalizedPA();
  const note = document.getElementById('paFinalizeNote');
  document.getElementById('paFinalize').textContent = previous ? 'Mettre à jour le budget finalisé' : 'Finaliser le budget du jour';
  note.textContent = previous ? (total === previous.total
    ? 'Budget du jour finalisé : ' + previous.total + ' PA.'
    : 'Estimation provisoire : ' + total + ' PA. La réserve utilise encore le budget finalisé de ' + previous.total + ' PA.')
    : 'Valide cette estimation pour ouvrir la sélection des chantiers.';
  return total;
}

/* ── UTILS ── */
async function copierTexte(id,btn){
  const source = document.getElementById(id);
  const label = btn.textContent;
  let copied = false;
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(source.textContent);
      copied = true;
    }
  } catch {
    // The local Wi-Fi address can run on HTTP, where the modern API is unavailable.
  }
  if (!copied) {
    const range = document.createRange();
    range.selectNodeContents(source);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    try { copied = document.execCommand('copy'); } catch { /* Leave the text selected. */ }
    if (copied) selection.removeAllRanges();
  }
  btn.textContent = copied ? 'Copié !' : 'Texte sélectionné';
  setTimeout(() => { btn.textContent = label; }, 2000);
}

function finalizedPA() {
  const budget = getDayData(currentProfile, currentDay).paBudget;
  return Number.isInteger(budget?.total) && budget.total >= 0 ? budget : null;
}

function finaliserPA() {
  if (!currentProfile) return;
  const total = renderPAEstimate();
  setDayData(currentProfile, currentDay, { paBudget: { total }, paResultats: { total } });
  renderPAEstimate();
  renderSelectionList();
  renderSelectionResume();
}

let budgetCache;
function selectionBudget() {
  const entries = catalogue();
  const context = cityContext();
  const names = selectedChantiers.map(MH.name);
  const stamp = context.cost + '|' + names.join('|');
  if (budgetCache?.entries === entries && budgetCache.stamp === stamp &&
      budgetCache.bank === context.bank && budgetCache.arrivals === context.arrivals) return budgetCache.plan;
  const byName = new Map(entries.map(project => [MH.name(project.nom), project]));
  const projects = [...new Set(names)].map(name => byName.get(name)).filter(Boolean);
  const plan = {...TRAVAUX.plan(projects.filter(project => !project.reason), context, true), projects};
  budgetCache = {entries, stamp, bank:context.bank, arrivals:context.arrivals, plan};
  return plan;
}

function updateBudgetBar(portfolio) {
  const budget = finalizedPA();
  const gauge = document.getElementById('paGauge');
  gauge.hidden = !budget || document.getElementById('tab-libre').classList.contains('active');
  document.getElementById('selectionLocked').hidden = Boolean(budget);
  document.getElementById('selectionControls').hidden = !budget;
  if (!budget || !currentProfile) return;

  const day = getDayData(currentProfile, currentDay);
  const works = portfolio ?? selectionBudget();
  const houses = namedPlanForecast();
  const sumCosts = costs => Object.values(costs ?? {}).reduce((sum, value) => sum + (Number(value) || 0), 0);
  const done = sumCosts(day.paMaisonsRealises);
  const grouped = (Array.isArray(day.ameliorations) ? day.ameliorations : []).reduce((sum, improvement) => sum + calcAmelStats(improvement).paTotal, 0);
  const forWorks = works.pa + works.transformations + sumCosts(day.paChantiersRealises);
  const forHouses = houses.pa + grouped + done;
  const remaining = budget.total - forWorks - forHouses;
  const percent = budget.total ? Math.max(0, Math.min(1, remaining / budget.total)) : 0;
  const output = document.getElementById('paRemaining');
  const tube = document.getElementById('paTube');
  document.getElementById('paGaugeTitle').textContent = 'Réserve de PA · J' + currentDay;
  document.getElementById('paGaugeDetail').textContent = `Chantiers ${forWorks} · Maisons ${forHouses}` +
    (works.defense ? ` · +${works.defense} déf. prévues` : '') +
    (houses.costsMissing ? ' · Coût de maison à compléter' : '');
  output.textContent = `${remaining} / ${budget.total} PA`;
  output.classList.toggle('over-budget', remaining < 0);
  tube.setAttribute('aria-valuemax', String(Math.max(1, budget.total)));
  tube.setAttribute('aria-valuenow', String(Math.max(0, remaining)));
  tube.setAttribute('aria-valuetext', remaining < 0 ? `Déficit de ${-remaining} PA` : `${remaining} PA restants sur ${budget.total}`);
  document.getElementById('paLiquid').style.width = `${percent * 100}%`;
}

const layoutMedia = matchMedia('(max-width: 760px), (pointer: coarse) and (hover: none)');
function updateLayout() {
  document.documentElement.dataset.layout = layoutMedia.matches ? 'mobile' : 'web';
}
if (layoutMedia.addEventListener) layoutMedia.addEventListener('change', updateLayout);
else layoutMedia.addListener(updateLayout);
updateLayout();

function openPlanningTab(id) {
  const tab = document.querySelector(`.nav-btn[onclick^="showTab('${id}'"]`);
  if (tab) showTab(id,tab);
}

function showTab(id,btn){
  document.querySelectorAll('.page').forEach(p=>p.classList.remove('active'));
  document.querySelectorAll('.nav-btn').forEach(b=>{b.classList.remove('active');b.removeAttribute('aria-current');});
  document.getElementById('tab-'+id).classList.add('active');
  if(btn){btn.classList.add('active');btn.setAttribute('aria-current','true');}
  planningNavigation(id);
  const pane = document.getElementById('tab-' + id);
  if (document.documentElement.dataset.layout === 'mobile' && currentProfile) {
    pane.scrollIntoView({ block: 'start' });
  }
}
function openModal(id){document.querySelector('.profile-actions').open=false;document.getElementById('modal'+id[0].toUpperCase()+id.slice(1)).classList.remove('hidden');}
function closeModal(id){document.getElementById('modal'+id[0].toUpperCase()+id.slice(1)).classList.add('hidden');}
function createProfile(){
  const name=document.getElementById('newProfileName').value.trim();if(!name)return;
  if(!data.profiles)data.profiles={};
  const id='p_'+Date.now();data.profiles[id]={name,days:{},lastDay:1};save();refreshProfileSelect();
  document.getElementById('profileSelect').value=id;document.getElementById('newProfileName').value='';
  closeModal('create');loadProfile();
}
function deleteProfile(){
  if(!currentProfile||!confirm('Supprimer cette ville ?'))return;
  delete data.profiles[currentProfile];save();currentProfile=null;refreshProfileSelect();loadProfile();
}
/* ── AMÉLIORATION MAISON ── */
// Gain def brut par amélioration (MAISON_DEF_NIV[n+1] - MAISON_DEF_NIV[n])
const AMEL_GAIN_NIV = [1,3,5,7,9,11,13,15]; // index 0 = 0→1, index 1 = 1→2, etc.

// Coûts par niveau d'amélioration [sans PU, avec PU]
// Chaque entrée : {pa, ressources:[{nom, qte, transfo:bool}]}
const AMEL_COUTS = [
  // 0→1
  { spu:{pa:2, res:[]}, apu:{pa:2, res:[]} },
  // 1→2
  { spu:{pa:4, res:[{nom:'souche',        qte:1, transfo:false}]},
    apu:{pa:4, res:[]} },
  // 2→3
  { spu:{pa:5, res:[{nom:'planche',       qte:1, transfo:true}]},
    apu:{pa:4, res:[{nom:'planche',       qte:1, transfo:true}]} },
  // 3→4
  { spu:{pa:6, res:[{nom:'ferraille',     qte:1, transfo:true}]},
    apu:{pa:5, res:[{nom:'ferraille',     qte:1, transfo:true}]} },
  // 4→5
  { spu:{pa:6, res:[{nom:'planche',qte:2,transfo:true},{nom:'ferraille',qte:2,transfo:true},{nom:'poutre',qte:1,transfo:true},{nom:'cadenas',qte:1,transfo:false}]},
    apu:{pa:6, res:[{nom:'planche',qte:2,transfo:true},{nom:'ferraille',qte:2,transfo:true},{nom:'poutre',qte:1,transfo:true}]} },
  // 5→6
  { spu:{pa:7, res:[{nom:'pavé de béton',qte:1,transfo:false},{nom:'planche',qte:2,transfo:true},{nom:'ferraille',qte:3,transfo:true},{nom:'fragment de tôle',qte:1,transfo:false},{nom:'carton',qte:1,transfo:false}]},
    apu:{pa:6, res:[{nom:'planche',qte:2,transfo:true},{nom:'ferraille',qte:3,transfo:true},{nom:'fragment de tôle',qte:1,transfo:false}]} },
  // 6→7
  { spu:{pa:7, res:[{nom:'porte',qte:1,transfo:false},{nom:'PVE',qte:1,transfo:false},{nom:'pavé de béton',qte:2,transfo:false},{nom:'structure',qte:1,transfo:true},{nom:'ferraille',qte:6,transfo:true},{nom:'fragment de tôle',qte:1,transfo:false},{nom:'chaîne hi-fi',qte:1,transfo:false}]},
    apu:{pa:7, res:[{nom:'porte',qte:1,transfo:false},{nom:'PVE',qte:1,transfo:false},{nom:'pavé de béton',qte:2,transfo:false},{nom:'structure',qte:1,transfo:true},{nom:'ferraille',qte:3,transfo:true}]} },
  // 7→8
  { spu:{pa:8, res:[{nom:'structure',qte:2,transfo:true},{nom:'poutre',qte:3,transfo:true},{nom:'PVE',qte:2,transfo:false},{nom:'fragment de tôle',qte:3,transfo:false},{nom:'planche',qte:5,transfo:true},{nom:'ferraille',qte:8,transfo:true},{nom:'portière de voiture',qte:1,transfo:false},{nom:'pavé de béton',qte:2,transfo:false}]},
    apu:{pa:8, res:[{nom:'structure',qte:2,transfo:true},{nom:'poutre',qte:3,transfo:true},{nom:'PVE',qte:1,transfo:false},{nom:'fragment de tôle',qte:2,transfo:false},{nom:'planche',qte:5,transfo:true},{nom:'ferraille',qte:8,transfo:true},{nom:'pavé de béton',qte:2,transfo:false}]} },
];

let ameliorations = [];

function syncChantiersFromDOM(){
  // Lit tous les selects de chantiers du DOM et les sauvegarde
  if(!currentProfile) return;
  const dd=getDayData(currentProfile,currentDay);
  const ch=dd.chantiers||{};
  document.querySelectorAll('.chantier-sel[data-cid]').forEach(el=>{
    ch[el.dataset.cid]=parseInt(el.value)||0;
  });
  setDayData(currentProfile,currentDay,{chantiers:ch});
}

function getChantierLvl(id){
  if(!currentProfile) return 0;
  // Lire depuis le DOM en priorité si le select est présent
  const el=document.querySelector(`.chantier-sel[data-cid="${id}"]`);
  if(el) return parseInt(el.value)||0;
  return getDayData(currentProfile,currentDay).chantiers?.[id]??0;
}
function getQCLevel(){ return getChantierLvl('qc'); }

function calcAmelStats(a){
  const pu=getChantierLvl('pu')===1;
  const niveau = Math.max(0, Math.min(7, Number(a.niveauActuel) || 0));
  const cout=pu?AMEL_COUTS[niveau].apu:AMEL_COUTS[niveau].spu;
  const q=Math.max(1, Math.floor(Number(a.quantite) || 1));

  const res=[];
  cout.res.forEach(r=>{
    res.push({nom:r.nom, qte:r.qte*q, transfo:r.transfo});
  });

  const gainBrut=AMEL_GAIN_NIV[niveau]*q;
  return {paTotal:cout.pa*q, gainBrut, res};
}

function renderAll(){
  document.getElementById('dayLabel').textContent='J'+currentDay;
  document.getElementById('btnDayPrev').disabled=currentDay<=1;
  buildMaisonsTable();renderChantiers();loadPrevisionFields();loadPaFields();loadAmelFields();loadSelection();
  renderCitySummary();renderResidenceWorkbench();
  if (document.getElementById('tab-bilan').classList.contains('active')) renderBilan();
}

function loadAmelFields(){
  const dd=getDayData(currentProfile,currentDay);
  ameliorations=Array.isArray(dd.ameliorations)?JSON.parse(JSON.stringify(dd.ameliorations)):[];
  renderAmeliorations();
  document.getElementById('emptyStateAmel').style.display='';
  document.getElementById('resultContentAmel').classList.add('hidden');
}

function ajouterAmelioration(){
  ameliorations.push({niveauActuel:0, quantite:1});
  saveAmelDay(); renderAmeliorations();
}

function supprimerAmelioration(i){
  ameliorations.splice(i,1);
  saveAmelDay(); renderAmeliorations();
}

function updateAmel(i, field, value){
  ameliorations[i][field]=parseInt(value);
  if(ameliorations[i].niveauActuel<0) ameliorations[i].niveauActuel=0;
  if(ameliorations[i].niveauActuel>7) ameliorations[i].niveauActuel=7;
  if(ameliorations[i].quantite<1) ameliorations[i].quantite=1;
  saveAmelDay();
  if (field === 'quantite') {
    const stats = calcAmelStats(ameliorations[i]);
    document.getElementById('amelStats' + i).textContent = stats.paTotal + ' :pa: · +' + stats.gainBrut + ' :def: maison';
    updateAmelSummary();
  } else renderAmeliorations();
}

function renderAmeliorations(){
  const container=document.getElementById('ameliorationsList');
  if(!ameliorations.length){
    container.innerHTML='<div style="font-size:12px;color:var(--text-3);font-style:italic;text-align:center;padding:0.5rem">Aucune amélioration ajoutée.</div>';
    updateAmelSummary(); return;
  }
  container.innerHTML=ameliorations.map((a,i)=>{
    const opts=Array.from({length:8},(_,n)=>`<option value="${n}" ${n===a.niveauActuel?'selected':''}>Niv ${n} → Niv ${n+1}</option>`).join('');
    const stats=calcAmelStats(a);
    return `<div style="display:grid;grid-template-columns:1fr auto auto;gap:8px;align-items:center;padding:6px 0;border-bottom:1px solid var(--border);">
      <div>
        <select class="chantier-sel" onchange="updateAmel(${i},'niveauActuel',this.value)">${opts}</select>
        <div id="amelStats${i}" style="font-size:11px;color:var(--text-2);margin-top:2px;">${stats.paTotal} :pa: · +${stats.gainBrut} :def: maison</div>
      </div>
      <div style="display:flex;align-items:center;gap:4px;">
        <span style="font-size:12px;color:var(--text-2);">×</span>
        <input type="number" min="1" value="${a.quantite}" oninput="updateAmel(${i},'quantite',this.value)"
          style="width:52px;padding:4px 6px;font-size:12px;border-radius:var(--radius-md);border:1px solid var(--border-md);background:var(--bg-card);color:var(--text);text-align:center;">
      </div>
      <button onclick="supprimerAmelioration(${i})" style="background:none;border:1px solid var(--border-md);border-radius:var(--radius-md);padding:2px 8px;cursor:pointer;color:var(--red);font-size:12px;">✕</button>
    </div>`;
  }).join('');
  updateAmelSummary();
}

function upgradeContribution(gainBrut) {
  const points = simulatedHousePoints();
  const circular = getQCLevel() > 0;
  if (readObservedDay()?.houses !== undefined && document.getElementById('maisonsApi').checked) {
    return MH.houseContribution(gainBrut, circular);
  }
  return MH.houseContribution(points + gainBrut, circular) - MH.houseContribution(points, circular);
}

function updateAmelSummary(){
  syncChantiersFromDOM();
  const named = namedPlanForecast();
  let gainBrut=named.gain, paTotal=named.pa;
  ameliorations.forEach(a=>{const s=calcAmelStats(a);gainBrut+=s.gainBrut;paTotal+=s.paTotal;});
  document.getElementById('amelDefNette').textContent=upgradeContribution(gainBrut)+' :def:';
  document.getElementById('amelPaTotal').textContent=paTotal+' :pa:'+(named.costsMissing ? ' + extensions à chiffrer' : '');
  updateBudgetBar();
}

function saveAmelDay(){
  if(!currentProfile)return;
  setDayData(currentProfile,currentDay,{ameliorations:JSON.parse(JSON.stringify(ameliorations))});
}

function calculerAmelioration(){
  syncChantiersFromDOM();
  const named = namedPlanForecast();
  let gainBrut=named.gain, totalPa=named.pa;
  // Agréger par niveau
  const parNiveau={};
  ameliorations.forEach(a=>{
    const key=a.niveauActuel;
    if(!parNiveau[key]) parNiveau[key]={niveauActuel:key,quantite:0};
    parNiveau[key].quantite+=a.quantite||1;
  });

  const lignesRp=[];
  const allRes={};

  Object.values(parNiveau).sort((a,b)=>a.niveauActuel-b.niveauActuel).forEach(a=>{
    const s=calcAmelStats(a);
    gainBrut+=s.gainBrut; totalPa+=s.paTotal;
    lignesRp.push(`Niv ${a.niveauActuel} → Niv ${a.niveauActuel+1} : ${a.quantite} amélioration${a.quantite>1?'s':''} pour ${s.paTotal} :pa: et ${s.gainBrut} :def: maison`);
    s.res.forEach(r=>{
      const k=r.nom;
      if(!allRes[k]) allRes[k]={nom:r.nom, qte:0};
      allRes[k].qte+=r.qte;
    });
  });

  for (const item of named.results) {
    lignesRp.push(`${item.home.name} : ${MAISONS.labels[item.plan.kind]} ${item.plan.from} → ${item.plan.to} · ${item.cost == null ? 'coût à vérifier' : item.cost + ' :pa:'} · +${item.points} :def:`);
    for (const resource of item.resources) {
      if (!allRes[resource.nom]) allRes[resource.nom] = { nom: resource.nom, qte: 0 };
      allRes[resource.nom].qte += resource.qte;
    }
  }
  const lignesRes=Object.values(allRes).map(r=>`${r.qte} ${r.nom}`);

  const totalDef=upgradeContribution(gainBrut);
  document.getElementById('res_amelGain').textContent=totalDef+' :def:';

  const texte=`[collapse=Détails des améliorations de maison prévues]
${lignesRp.join('\n')}
Coûts renseignés : ${totalPa} :pa: · gain : ${totalDef} :def:${named.costsMissing ? '\nExtensions : compléter les coûts et ressources en jeu.' : ''}
[collapse=Détails des ressources]
${lignesRes.join('\n')||'Aucune ressource requise'}
[/collapse]
[/collapse]`;

  document.getElementById('texteOutputAmel').textContent=texte.trim();
  document.getElementById('emptyStateAmel').style.display='none';
  document.getElementById('resultContentAmel').classList.remove('hidden');
}

/* ── SÉLECTION CHANTIERS ── */
const TRANSFO_PAR_UNITE = {ferraille:1, structure:2, planche:1, poutre:2, tole:1};

const DB_CHANTIERS = [
  {nom:"Muraille",              def:30,  pa:25,  tmp:false, ferraille:4,  planche:8,  structure:0,  poutre:0,  pve:0, eau:0,   tole:0, beton:0, explo:0, rustine:0, detona:0, autres:""},
  {nom:"Grand fossé",           def:10,  pa:70,  tmp:false, ferraille:0,  planche:0,  structure:0,  poutre:0,  pve:0, eau:0,   tole:0, beton:0, explo:0, rustine:0, detona:0, autres:""},
  {nom:"Douves",                def:60,  pa:60,  tmp:false, ferraille:0,  planche:0,  structure:0,  poutre:0,  pve:0, eau:-20, tole:0, beton:0, explo:0, rustine:0, detona:0, autres:""},
  {nom:"Fosses à pieux",        def:45,  pa:35,  tmp:false, ferraille:2,  planche:0,  structure:0,  poutre:8,  pve:0, eau:0,   tole:0, beton:0, explo:0, rustine:0, detona:0, autres:""},
  {nom:"Oubliettes",            def:35,  pa:25,  tmp:false, ferraille:0,  planche:0,  structure:1,  poutre:0,  pve:0, eau:2,   tole:0, beton:0, explo:0, rustine:0, detona:0, autres:""},
  {nom:"Galerie des fouineurs", def:0,   pa:30,  tmp:false, ferraille:0,  planche:0,  structure:0,  poutre:3,  pve:0, eau:0,   tole:0, beton:0, explo:1, rustine:0, detona:1, autres:""},
  {nom:"Remparts avancés",      def:20,  pa:40,  tmp:false, ferraille:0,  planche:0,  structure:5,  poutre:5,  pve:2, eau:0,   tole:0, beton:0, explo:0, rustine:0, detona:0, autres:""},
  {nom:"Seconde couche",        def:70,  pa:60,  tmp:false, ferraille:0,  planche:35, structure:5,  poutre:0,  pve:0, eau:0,   tole:0, beton:0, explo:0, rustine:0, detona:0, autres:""},
  {nom:"Troisième couche",      def:100, pa:60,  tmp:false, ferraille:35, planche:0,  structure:5,  poutre:0,  pve:0, eau:0,   tole:0, beton:3, explo:0, rustine:0, detona:0, autres:""},
  {nom:"Grogro mur",            def:80,  pa:50,  tmp:false, ferraille:10, planche:10, structure:10, poutre:10, pve:0, eau:0,   tole:0, beton:2, explo:0, rustine:0, detona:0, autres:""},
  {nom:"Muraille évolutive",    def:55,  pa:65,  tmp:false, ferraille:15, planche:5,  structure:0,  poutre:0,  pve:0, eau:0,   tole:2, beton:0, explo:0, rustine:0, detona:0, autres:""},
  {nom:"Poutres renfort",       def:35,  pa:15,  tmp:false, ferraille:0,  planche:0,  structure:3,  poutre:5,  pve:0, eau:0,   tole:0, beton:0, explo:0, rustine:0, detona:0, autres:""},
  {nom:"Muraille à pointes",    def:45,  pa:35,  tmp:false, ferraille:2,  planche:5,  structure:0,  poutre:0,  pve:0, eau:0,   tole:1, beton:0, explo:0, rustine:0, detona:0, autres:""},
  {nom:"Mur savonné",           def:60,  pa:35,  tmp:false, ferraille:10, planche:0,  structure:0,  poutre:0,  pve:0, eau:-10, tole:2, beton:0, explo:0, rustine:0, detona:0, autres:"1 tdc, 2 pp"},
  {nom:"Muraille rasoir",       def:50,  pa:40,  tmp:false, ferraille:15, planche:0,  structure:0,  poutre:0,  pve:2, eau:0,   tole:0, beton:0, explo:0, rustine:0, detona:0, autres:""},
  {nom:"Rapes à zombies",       def:55,  pa:40,  tmp:false, ferraille:15, planche:0,  structure:5,  poutre:0,  pve:3, eau:0,   tole:1, beton:0, explo:0, rustine:0, detona:0, autres:"1 bobine"},
  {nom:"Scies hurlantes",       def:55,  pa:45,  tmp:false, ferraille:10, planche:0,  structure:5,  poutre:0,  pve:1, eau:0,   tole:2, beton:0, explo:0, rustine:2, detona:0, autres:"1 bobine"},
  {nom:"Barrières",             def:40,  pa:60,  tmp:false, ferraille:0,  planche:15, structure:0,  poutre:5,  pve:0, eau:0,   tole:0, beton:0, explo:0, rustine:0, detona:0, autres:""},
  {nom:"Palissade",             def:60,  pa:50,  tmp:false, ferraille:0,  planche:10, structure:2,  poutre:8,  pve:0, eau:0,   tole:1, beton:0, explo:0, rustine:0, detona:0, autres:""},
  {nom:"Barbelés",              def:20,  pa:10,  tmp:false, ferraille:1,  planche:0,  structure:0,  poutre:0,  pve:0, eau:0,   tole:0, beton:0, explo:0, rustine:0, detona:0, autres:"2 bobines"},
  {nom:"Appâts",                def:30,  pa:10,  tmp:true,  ferraille:0,  planche:0,  structure:0,  poutre:0,  pve:0, eau:0,   tole:0, beton:0, explo:0, rustine:0, detona:0, autres:"2 oc"},
  {nom:"Contreplaqué",          def:15,  pa:30,  tmp:false, ferraille:2,  planche:2,  structure:0,  poutre:0,  pve:0, eau:0,   tole:0, beton:0, explo:0, rustine:0, detona:0, autres:""},
  {nom:"Bétonnade",             def:80,  pa:40,  tmp:false, ferraille:0,  planche:5,  structure:10, poutre:0,  pve:0, eau:0,   tole:0, beton:5, explo:0, rustine:0, detona:0, autres:""},
  {nom:"Cloison en bois",       def:30,  pa:30,  tmp:false, ferraille:0,  planche:10, structure:0,  poutre:0,  pve:0, eau:0,   tole:0, beton:0, explo:0, rustine:0, detona:0, autres:""},
  {nom:"Cloison métallique",    def:30,  pa:30,  tmp:false, ferraille:10, planche:0,  structure:0,  poutre:0,  pve:0, eau:0,   tole:0, beton:0, explo:0, rustine:0, detona:0, autres:""},
  {nom:"Cloison épaisse",       def:45,  pa:30,  tmp:false, ferraille:8,  planche:8,  structure:0,  poutre:0,  pve:0, eau:0,   tole:0, beton:0, explo:0, rustine:0, detona:0, autres:""},
  {nom:"Bastion",               def:50,  pa:25,  tmp:false, ferraille:15, planche:15, structure:0,  poutre:0,  pve:0, eau:0,   tole:0, beton:0, explo:0, rustine:0, detona:0, autres:""},
  {nom:"Dispositifs d'urgence", def:0,   pa:40,  tmp:false, ferraille:5,  planche:5,  structure:0,  poutre:0,  pve:0, eau:0,   tole:0, beton:0, explo:0, rustine:0, detona:0, autres:""},
  {nom:"Renforts d'urgence",    def:40,  pa:20,  tmp:true,  ferraille:0,  planche:6,  structure:0,  poutre:0,  pve:0, eau:0,   tole:0, beton:0, explo:0, rustine:0, detona:0, autres:""},
  {nom:"Guérilla",              def:60,  pa:30,  tmp:true,  ferraille:5,  planche:0,  structure:3,  poutre:3,  pve:0, eau:0,   tole:0, beton:0, explo:0, rustine:1, detona:0, autres:"1 bobine"},
  {nom:"Tas de détritus",       def:5,   pa:10,  tmp:true,  ferraille:2,  planche:2,  structure:0,  poutre:0,  pve:0, eau:0,   tole:0, beton:0, explo:0, rustine:0, detona:0, autres:""},
  {nom:"Mont pointu",           def:60,  pa:40,  tmp:true,  ferraille:2,  planche:0,  structure:0,  poutre:0,  pve:0, eau:0,   tole:0, beton:0, explo:0, rustine:0, detona:0, autres:""},
  {nom:"Champs piégés",         def:30,  pa:15,  tmp:true,  ferraille:0,  planche:5,  structure:0,  poutre:0,  pve:0, eau:0,   tole:0, beton:0, explo:0, rustine:0, detona:0, autres:""},
  {nom:"Pièges à loup",         def:30,  pa:15,  tmp:true,  ferraille:5,  planche:0,  structure:0,  poutre:0,  pve:0, eau:0,   tole:0, beton:0, explo:0, rustine:0, detona:0, autres:"1 vh"},
  {nom:"Dynamitage",            def:35,  pa:30,  tmp:true,  ferraille:0,  planche:0,  structure:0,  poutre:0,  pve:0, eau:0,   tole:0, beton:0, explo:2, rustine:0, detona:0, autres:""},
  {nom:"Panique",               def:70,  pa:25,  tmp:true,  ferraille:5,  planche:5,  structure:0,  poutre:0,  pve:1, eau:-2,  tole:0, beton:0, explo:0, rustine:0, detona:0, autres:""},
  {nom:"La bamba",              def:50,  pa:20,  tmp:true,  ferraille:0,  planche:3,  structure:0,  poutre:0,  pve:0, eau:0,   tole:0, beton:0, explo:0, rustine:0, detona:0, autres:"1 diode, 3 radios, 1 guitare"},
  {nom:"Pompe",                 def:0,   pa:25,  tmp:false, ferraille:8,  planche:0,  structure:0,  poutre:0,  pve:0, eau:15,  tole:0, beton:0, explo:0, rustine:0, detona:0, autres:"1 tdc"},
  {nom:"Percée",                def:0,   pa:10,  tmp:true,  ferraille:2,  planche:2,  structure:0,  poutre:0,  pve:0, eau:2,   tole:0, beton:0, explo:0, rustine:0, detona:0, autres:""},
  {nom:"Foreuse puits",         def:0,   pa:55,  tmp:false, ferraille:0,  planche:0,  structure:2,  poutre:7,  pve:0, eau:50,  tole:0, beton:0, explo:0, rustine:0, detona:0, autres:""},
  {nom:"Foreuse améliorée",     def:0,   pa:150, tmp:false, ferraille:0,  planche:0,  structure:15, poutre:15, pve:0, eau:100, tole:0, beton:0, explo:0, rustine:0, detona:0, autres:"2 tdc, 2 bidons"},
  {nom:"Roquettes foreuses",    def:0,   pa:80,  tmp:false, ferraille:0,  planche:0,  structure:5,  poutre:5,  pve:1, eau:60,  tole:0, beton:0, explo:1, rustine:0, detona:1, autres:""},
  {nom:"Projet Eden",           def:0,   pa:50,  tmp:false, ferraille:0,  planche:10, structure:5,  poutre:0,  pve:0, eau:50,  tole:0, beton:2, explo:0, rustine:1, detona:0, autres:""},
  {nom:"Derrick",               def:0,   pa:86,  tmp:false, ferraille:0,  planche:5,  structure:15, poutre:10, pve:0, eau:75,  tole:0, beton:0, explo:0, rustine:0, detona:0, autres:"1 tdc"},
  {nom:"Détecteur à eau",       def:0,   pa:130, tmp:false, ferraille:0,  planche:0,  structure:10, poutre:10, pve:0, eau:100, tole:0, beton:0, explo:0, rustine:0, detona:0, autres:"5 ce, 1 tdc, 2 diodes"},
  {nom:"Purificateur",          def:0,   pa:75,  tmp:false, ferraille:5,  planche:5,  structure:0,  poutre:0,  pve:1, eau:0,   tole:0, beton:0, explo:0, rustine:0, detona:0, autres:"2 tdc, 2 bidons"},
  {nom:"Filtre",                def:0,   pa:50,  tmp:false, ferraille:10, planche:0,  structure:0,  poutre:0,  pve:0, eau:0,   tole:0, beton:0, explo:0, rustine:0, detona:0, autres:"2 ce, 1 grillage, 1 bobine, 1 bidon"},
  {nom:"Pulvérisateur",         def:0,   pa:50,  tmp:false, ferraille:8,  planche:0,  structure:2,  poutre:0,  pve:2, eau:0,   tole:0, beton:0, explo:0, rustine:0, detona:0, autres:"2 tdc, 2 bobines, 1 détonateur"},
  {nom:"Vaporisateur",          def:60,  pa:40,  tmp:false, ferraille:0,  planche:10, structure:5,  poutre:0,  pve:0, eau:-10, tole:0, beton:0, explo:0, rustine:0, detona:0, autres:"1 tdc, 1 bidon"},
  {nom:"Projection acide",      def:40,  pa:25,  tmp:true,  ferraille:0,  planche:0,  structure:0,  poutre:0,  pve:0, eau:-3,  tole:0, beton:0, explo:0, rustine:0, detona:0, autres:"2 pp"},
  {nom:"Neurotoxine",           def:140, pa:60,  tmp:false, ferraille:0,  planche:0,  structure:5,  poutre:0,  pve:1, eau:-5,  tole:0, beton:0, explo:0, rustine:0, detona:0, autres:"2 pp, 1 tdc, 1 produit corrosif"},
  {nom:"Arroseurs auto",        def:185, pa:85,  tmp:false, ferraille:0,  planche:0,  structure:15, poutre:7,  pve:0, eau:-20, tole:0, beton:0, explo:0, rustine:0, detona:0, autres:"1 tdc, 1 diode"},
  {nom:"Pluvio canon",          def:80,  pa:40,  tmp:false, ferraille:5,  planche:5,  structure:5,  poutre:0,  pve:0, eau:-15, tole:0, beton:0, explo:0, rustine:0, detona:0, autres:""},
  {nom:"Aqua-tourelles",        def:70,  pa:50,  tmp:false, ferraille:0,  planche:0,  structure:10, poutre:0,  pve:0, eau:-25, tole:0, beton:0, explo:0, rustine:0, detona:0, autres:"6 tdc"},
  {nom:"Tourelle lance eau",    def:60,  pa:30,  tmp:false, ferraille:0,  planche:0,  structure:2,  poutre:2,  pve:1, eau:-20, tole:0, beton:0, explo:2, rustine:1, detona:0, autres:"1 tdc"},
  {nom:"Réseau hydraulique",    def:0,   pa:40,  tmp:false, ferraille:5,  planche:0,  structure:5,  poutre:0,  pve:2, eau:5,   tole:0, beton:0, explo:0, rustine:0, detona:0, autres:"2 tdc, 1 rustine"},
  {nom:"Robinetterie",          def:0,   pa:130, tmp:false, ferraille:10, planche:6,  structure:3,  poutre:0,  pve:4, eau:0,   tole:0, beton:0, explo:0, rustine:0, detona:0, autres:"1 moteur, 3 bidons"},
  {nom:"Rid'eau",               def:35,  pa:20,  tmp:false, ferraille:0,  planche:0,  structure:0,  poutre:0,  pve:0, eau:-10, tole:0, beton:0, explo:0, rustine:0, detona:0, autres:""},
  {nom:"Caniveaux",             def:60,  pa:50,  tmp:false, ferraille:0,  planche:8,  structure:0,  poutre:0,  pve:0, eau:-15, tole:0, beton:0, explo:0, rustine:0, detona:0, autres:"1 tdc"},
  {nom:"Douche",                def:0,   pa:25,  tmp:false, ferraille:1,  planche:4,  structure:0,  poutre:0,  pve:0, eau:-5,  tole:0, beton:0, explo:0, rustine:0, detona:0, autres:"1 tdc, 1 bidon"},
  {nom:"ENE",                   def:0,   pa:30,  tmp:false, ferraille:0,  planche:5,  structure:0,  poutre:0,  pve:0, eau:0,   tole:0, beton:0, explo:0, rustine:0, detona:0, autres:"2 herbes, 1 radio, 2 bidons"},
  {nom:"Potager",               def:0,   pa:60,  tmp:false, ferraille:0,  planche:0,  structure:0,  poutre:10, pve:0, eau:-10, tole:0, beton:0, explo:0, rustine:0, detona:0, autres:"1 pp"},
  {nom:"Fertilisation sauvage", def:0,   pa:30,  tmp:false, ferraille:5,  planche:0,  structure:0,  poutre:0,  pve:0, eau:-10, tole:0, beton:0, explo:0, rustine:0, detona:0, autres:"8 pp, 2 stéros, 3 herbes"},
  {nom:"Pamplemousses explosifs",def:0,  pa:40,  tmp:false, ferraille:0,  planche:5,  structure:0,  poutre:0,  pve:0, eau:-10, tole:0, beton:5, explo:0, rustine:0, detona:0, autres:"1 bidon"},
  {nom:"Lances grenades",       def:40,  pa:60,  tmp:false, ferraille:0,  planche:0,  structure:2,  poutre:7,  pve:2, eau:0,   tole:0, beton:0, explo:2, rustine:0, detona:0, autres:"2 bobines, 1 lentille, 4 pamplemousses"},
  {nom:"Mines vitaminées",      def:100, pa:40,  tmp:false, ferraille:0,  planche:0,  structure:2,  poutre:0,  pve:0, eau:0,   tole:0, beton:0, explo:0, rustine:1, detona:0, autres:"1 bobine, 5 pamplemousses"},
  {nom:"Pommier de l'outre monde",def:0, pa:30,  tmp:false, ferraille:0,  planche:0,  structure:0,  poutre:1,  pve:0, eau:-10, tole:0, beton:0, explo:0, rustine:0, detona:0, autres:"3 pp, 1 vh"},
  {nom:"Citrouilles ravagées",  def:0,   pa:45,  tmp:false, ferraille:2,  planche:5,  structure:0,  poutre:0,  pve:0, eau:-15, tole:0, beton:0, explo:0, rustine:0, detona:0, autres:"3 herbes, 1 stéro"},
  {nom:"Champs d'épouvantails", def:15,  pa:40,  tmp:false, ferraille:0,  planche:5,  structure:0,  poutre:3,  pve:0, eau:0,   tole:0, beton:0, explo:0, rustine:3, detona:0, autres:""},
  {nom:"Champs de mine à eau",  def:115, pa:50,  tmp:false, ferraille:3,  planche:0,  structure:0,  poutre:0,  pve:0, eau:-10, tole:0, beton:1, explo:0, rustine:1, detona:0, autres:""},
  {nom:"Atelier",               def:0,   pa:25,  tmp:false, ferraille:8,  planche:10, structure:0,  poutre:0,  pve:0, eau:0,   tole:0, beton:0, explo:0, rustine:0, detona:0, autres:""},
];

let selectedChantiers=[];

let catalogueCache;
const legacyBuildings = new Map(DB_CHANTIERS.map(c => [MH.name(c.nom), c]));

function catalogue() {
  const observed = readObservedDay();
  const selection = getDayData(currentProfile, currentDay).selection;
  const manual = getDayData(currentProfile, currentDay).manualBuilt;
  const stamp = [currentProfile, currentDay, (selection?.confirmed ?? []).join(','), (manual ?? []).join(',')].join('|');
  if (catalogueCache?.observed === observed && catalogueCache?.stamp === stamp) return catalogueCache.entries;
  const live = Array.isArray(observed?.chantiers) ? observed.chantiers : [];
  const completedPA = observed?.completedPA ?? {};
  const completedNames = new Set(observed?.builtNames ?? []);
  const completedIds = new Set(observed?.builtIds ?? manual ?? []);
  const availableIds = Array.isArray(observed?.openIds) ? new Set(observed.openIds) : null;
  const confirmed = new Set(getDayData(currentProfile, currentDay).selection?.confirmed ?? []);
  const legacy = new Map(legacyBuildings);
  const byId = new Map();
  const liveById = new Map(live.map(project => [String(project.id), project]));

  for (const reference of CATALOGUE_MH) {
    const id = String(reference.id);
    const key = MH.name(reference.name);
    const original = legacy.get(key);
    legacy.delete(key);
    const project = liveById.get(id);
    const total = MH.number(project?.paCurrent) ?? completedPA[id] ?? reference.pa;
    const remaining = MH.number(project?.actions);
    const invested = project && remaining !== undefined ? Math.max(0, total - remaining) : 0;
    const resources = project?.resourcesCurrent ?? project?.resources ?? reference.resources;
    byId.set(id, {
      ...original, needs: project?.needs ?? TRAVAUX.needs(resources), waterGain: EAU_CHANTIERS[id] || 0,
      id, parent: Number(project?.parent ?? reference.parent) || 0, order: reference.order, nom: reference.name, icon: reference.icon,
      pa: MH.constructionPA(total, invested, observed?.special?.workshop ?? 0),
      fullPA: MH.constructionPA(total, 0, observed?.special?.workshop ?? 0),
      def: reference.defense, tmp: project?.temporary == null ? reference.temporary : MH.flag(project.temporary),
      rarity: MH.number(project?.rarityCurrent) ?? reference.rarity,
      complete: completedIds.has(id) || completedNames.has(key), live: Boolean(project)
    });
  }
  for (const project of live) {
    const id = String(project.id);
    if (byId.has(id)) continue;
    const name = typeof project.name === 'object' ? project.name.fr : project.name;
    if (!name) continue;
    const total = MH.number(project.paCurrent) ?? MH.number(project.pa) ?? 0;
    const invested = Math.max(0, total - (MH.number(project.actions) ?? total));
    byId.set(id, {
      needs: project.needs ?? TRAVAUX.needs(project.resourcesCurrent ?? project.resources), waterGain: 0,
      fullPA: MH.constructionPA(total, 0, observed?.special?.workshop ?? 0),
      id, parent: Number(project.parent) || 0, order: project.order ?? 0, nom: name,
      pa: MH.constructionPA(total, invested, observed?.special?.workshop ?? 0),
      def: MH.number(project.def) ?? 0, tmp: MH.flag(project.temporary),
      rarity: MH.number(project.rarity) ?? 0, complete: completedIds.has(id), live: true
    });
  }
  for (const old of legacy.values()) {
    const id = 'local-' + MH.name(old.nom);
    byId.set(id, { ...old, needs: {...TRAVAUX.fromLegacy(old), ...(old.eau < 0 ? {water:-old.eau} : {})}, waterGain: Math.max(0,old.eau), fullPA:old.pa, id, parent: 0, order: 99999, complete: completedNames.has(MH.name(old.nom)), local: true });
  }
  for (const project of byId.values()) {
    const parent = byId.get(String(project.parent));
    project.parentName = parent?.nom;
    if (project.complete) project.reason = 'Construit';
    else if (!observed || project.live || availableIds?.has(project.id)) project.reason = '';
    else if (project.parent && !completedIds.has(String(project.parent)) && !parent?.complete) {
      project.reason = 'Prérequis : ' + (parent?.nom ?? 'chantier parent');
    } else if (availableIds) project.reason = 'Indisponible dans cette ville';
    else if (project.local) project.reason = 'Disponibilité à confirmer en jeu';
    else if (project.rarity > 0 && !confirmed.has(project.id)) {
      project.reason = 'Plan à confirmer';
      project.canConfirm = true;
    } else project.reason = '';
  }
  const entries = [...byId.values()];
  catalogueCache = {observed, stamp, entries};
  return entries;
}

function catalogueTree(entries) {
  const ids = new Set(entries.map(row => row.id));
  const groups = new Map();
  for (const project of entries) {
    const parent = String(project.parent);
    const key = ids.has(parent) && parent !== project.id ? parent : '0';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(project);
  }
  const seen = new Set();
  const tree = [];
  function visit(project, depth) {
    if (seen.has(project.id)) return;
    seen.add(project.id);
    tree.push({ ...project, depth });
    for (const child of (groups.get(project.id) ?? []).sort(order)) visit(child, depth + 1);
  }
  const order = (x,y) => x.order - y.order || x.nom.localeCompare(y.nom, 'fr');
  for (const root of (groups.get('0') ?? []).sort(order)) visit(root, 0);
  for (const row of entries) visit(row, 0);
  return tree;
}

function escapeHtml(text) {
  const node = document.createElement('span');
  node.textContent = text;
  return node.innerHTML;
}

function loadSelection() {
  const day = getDayData(currentProfile, currentDay);
  selectedChantiers = Array.isArray(day.selection?.items) ? [...day.selection.items] : [];
  document.getElementById('sel_scie').checked = day.selection?.scie ?? Boolean(day.chantiers?.scie);
  document.getElementById('sel_manufacture').checked = day.selection?.manufacture ?? getChantierLvl('manu') > 0;
  renderSelectionList();
  renderSelectionResume();
}

function saveSelection() {
  if (!currentProfile || !finalizedPA()) return;
  const current = getDayData(currentProfile, currentDay);
  const updates = { selection: {
    items: [...selectedChantiers], scie: document.getElementById('sel_scie').checked,
    manufacture: document.getElementById('sel_manufacture').checked,
    confirmed: current.selection?.confirmed ?? []
  }};
  setDayData(currentProfile, currentDay, updates);
  for (const box of document.querySelectorAll('#selectionList input')) box.checked = selectedChantiers.includes(box.value);
  renderSelectionResume();
}

function renderSelectionList(){
  const search = MH.name(document.getElementById('selSearch').value);
  const container = document.getElementById('selectionList');
  const availableOnly = document.getElementById('sel_available').checked;
  if (!finalizedPA()) { container.replaceChildren(); return; }
  const repository = catalogueTree(catalogue());
  const filtered = repository.filter(c => MH.name(c.nom).includes(search) && (!availableOnly || !c.reason));
  const fragment = document.createDocumentFragment();
  if (!filtered.length) {
    const empty = document.createElement('p');
    empty.className = 'empty-state';
    empty.textContent = 'Aucun chantier trouvé.';
    fragment.append(empty);
  }
  const context = cityContext();
  for (const c of filtered) {
    const row = document.createElement('div');
    row.className = 'catalog-tree-row' + (c.reason ? ' is-unavailable' : '');
    row.style.setProperty('--depth', String(Math.min(7, c.depth)));
    const label = document.createElement('label');
    label.className = 'catalog-row';
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.value = c.nom;
    checkbox.checked = selectedChantiers.includes(c.nom);
    checkbox.disabled = Boolean(c.reason) || !finalizedPA();
    checkbox.addEventListener('change', () => toggleChantier(c.nom));
    const content = document.createElement('span');
    content.textContent = c.nom;
    const detail = document.createElement('small');
    const status = c.reason || (c.live ? 'Disponible en jeu' : readObservedDay() ? 'Disponible selon le catalogue' : 'Catalogue');
    const notes = [status, c.tmp ? 'Temporaire' : '', c.needs.water ? '−' + c.needs.water + ' rations' : '', c.waterGain ? '+' + c.waterGain + ' au puits' : '', projectRatio(c, context)].filter(Boolean);
    detail.textContent = `${c.def} déf. · ${c.pa} PA · ${notes.join(' · ')}`;
    content.append(detail);
    const sprite = document.createElement('span');
    sprite.className = 'catalog-sprite' + (Number.isInteger(c.icon) ? '' : ' catalog-sprite-missing');
    sprite.setAttribute('aria-hidden', 'true');
    if (Number.isInteger(c.icon)) {
      sprite.style.backgroundPosition = `-${(c.icon % 16) * 24}px -${Math.floor(c.icon / 16) * 24}px`;
    }
    label.append(checkbox,sprite,content);
    row.append(label);
    if (c.canConfirm) {
      const confirmPlan = document.createElement('button');
      confirmPlan.className = 'small-btn confirm-plan';
      confirmPlan.type = 'button';
      confirmPlan.textContent = 'Confirmer le plan appris';
      confirmPlan.setAttribute('aria-label', 'Confirmer le plan appris : ' + c.nom);
      confirmPlan.disabled = !finalizedPA();
      confirmPlan.addEventListener('click', () => {
        if (!finalizedPA()) return;
        const selection = getDayData(currentProfile, currentDay).selection ?? {};
        setDayData(currentProfile, currentDay, { selection: { ...selection,
          confirmed: [...new Set([...(selection.confirmed ?? []), c.id])] } });
        renderSelectionList();renderSelectionResume();
      });
      row.append(confirmPlan);
    }
    fragment.append(row);
  }
  container.replaceChildren(fragment);
}

function toggleChantier(nom){
  if (!finalizedPA()) return;
  const idx = selectedChantiers.findIndex(selected => MH.name(selected) === MH.name(nom));
  if (idx === -1) {
    const project = catalogue().find(entry => entry.nom === nom);
    if (!project || project.reason) return;
    selectedChantiers.push(nom);
  } else selectedChantiers.splice(idx,1);
  saveSelection();
}

function renderSelectionResume(){
  const empty=document.getElementById('emptyStateSel');
  const resume=document.getElementById('selectionResume');
  const plan = selectionBudget();
  if (finalizedPA()) {
    const day = getDayData(currentProfile, currentDay);
    if (JSON.stringify(day.selection?.reservations) !== JSON.stringify(plan.reservations)) {
      setDayData(currentProfile, currentDay, { selection: { ...day.selection, reservations: plan.reservations } });
    }
  }
  updateBudgetBar(plan);
  const chantiers = plan.projects;
  empty.hidden = Boolean(chantiers.length);
  resume.classList.toggle('hidden', !chantiers.length);
  if (!chantiers.length) return;
  document.getElementById('sel_paChantiers').textContent = plan.pa + ' PA';
  document.getElementById('sel_paTransfo').textContent = plan.transformations + ' PA';
  document.getElementById('sel_paTotal').textContent = plan.total + ' PA';
  document.getElementById('sel_defTotal').textContent = plan.defense + ' :def:';
  document.getElementById('sel_ratio').textContent = fmtRatio(plan);
  document.getElementById('sel_objets').innerHTML = materialDetails(plan);
  const warnings = projectWarnings(chantiers.filter(c => !c.reason));
  document.getElementById('sel_alertesBox').style.display = warnings.length ? '' : 'none';
  document.getElementById('sel_alertes').textContent = warnings.join(' · ');
  document.getElementById('sel_stock').hidden = false;
  document.getElementById('sel_stock').textContent = 'À rapporter après transformations : ' + bagText(plan.missing);
  const selected = document.getElementById('selectedList');
  selected.replaceChildren();
  for (const c of chantiers) {
    const row = document.createElement('div');
    row.className = 'chantier-row';
    const label = document.createElement('span');
    label.textContent = c.reason ? c.nom + ' · ' + c.reason : `${c.nom} · ${c.def} déf. · ${c.pa} PA`;
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'small-btn';
    remove.textContent = 'Retirer';
    remove.setAttribute('aria-label', 'Retirer ' + c.nom);
    remove.addEventListener('click', () => toggleChantier(c.nom));
    row.append(label, remove);
    selected.append(row);
  }

  document.getElementById('texteOutputSel').textContent = planBB('Chantiers :build:', chantiers.filter(c => !c.reason), plan);
}

function renderCitySummary() {
  const observed = readObservedDay();
  const metric = (id, value) => document.getElementById(id).textContent = value ?? '—';
  metric('metricCity', getProfile(currentProfile).name + ' · J' + currentDay);
  showDefenseValue(document.getElementById('metricDefense'), observed?.total);
  metric('metricAttack', observed?.max === undefined ? undefined :
    observed.min === undefined ? observed.max : observed.min + '–' + observed.max);
  metric('metricWater', observed?.water);
  const updated = getProfile(currentProfile).myhordes?.fetchedAt;
  const stamp = updated && getProfile(currentProfile).myhordes?.town?.days === currentDay
    ? ' · relevé à ' + new Date(updated).toLocaleTimeString('fr-FR', {hour:'2-digit', minute:'2-digit'}) : '';
  const notes = {
    myhDefenseNote: 'Défense relevée via MyHordes.',
    myhPaNote: 'La présence en ville et les objets visibles en banque sont relevés via MyHordes. Les PA déjà dépensés, les ouvriers affectés et les bonus prévus sont à renseigner.',
    myhCatalogNote: Array.isArray(observed?.chantiers) ? 'PA et recettes dynamiques pour les chantiers exposés par MyHordes.' :
      'Avec la userkey, les chantiers terminés sont confirmés. La disponibilité des autres est estimée via les dépendances et la présence d’un plan requis.'
  };
  for (const [id, text] of Object.entries(notes)) {
    const node = document.getElementById(id);
    node.hidden = id !== 'myhCatalogNote' && !observed;
    node.textContent = text + (id === 'myhDefenseNote' ? stamp : '');
  }
}

function autoFillDay(previous, observed, priorDay) {
  const setDefined = (target, fields) => {
    for (const [key, value] of Object.entries(fields)) if (value !== undefined) target[key] = value;
    return target;
  };
  const maxLevel = Object.fromEntries(CHANTIERS_DEF.map(c => [c.id, c.vals.length - 1])
    .concat(CHANTIERS_MODIF.map(c => [c.id, c.levels.length - 1])));
  const chantiers = { ...previous.chantiers };
  for (const [key, max] of Object.entries(maxLevel)) {
    if (observed.levels[key] !== undefined) chantiers[key] = Math.min(max, observed.levels[key]);
  }
  const pa = setDefined({ ...previous.pa }, observed.pAs);
  const wall = MH.wallReading(observed);
  const prevision = setDefined({ ...previous.prevision }, {
    estim: observed.max, estimMin: observed.max === undefined ? undefined : (observed.min ?? ''),
    defChantiers: observed.build === undefined ? undefined : Math.max(0, observed.build - wall.defense),
    nbOD: observed.items, nbGardiens: observed.guardians
  });
  if (wall.built !== undefined && !prevision.murailleModifiee) prevision.murailleConstruite = wall.built;
  if (!prevision.amesPurifieesModifiees) prevision.defAmes = observed.souls ?? '';
  const selection = setDefined({ ...previous.selection }, {
    manufacture: chantiers.manu === undefined ? undefined : chantiers.manu > 0
  });
  const { bank, buildings, housing, roster, chantiers: live, ...myhordesObserved } = observed;
  if (Array.isArray(bank)) {
    myhordesObserved.inventory = TRAVAUX.stock(bank);
  }
  if (prevision.maisonsApi !== false && Array.isArray(housing) &&
      housing.every(resident => MAISON_DEF_NIV.includes(resident.base))) {
    const houses = { c: {}, g: {}, h: {} };
    for (const resident of housing) {
      const level = MAISON_DEF_NIV.indexOf(resident.base);
      const group = houses[resident.guardian ? 'g' : resident.hero ? 'c' : 'h'];
      group[level] = (group[level] ?? 0) + 1;
    }
    prevision.maisons = houses;
  }
  if (Array.isArray(live)) {
    myhordesObserved.chantiers = live.map(({id, name, parent, order, pa, paCurrent, actions, def, rarity, rarityCurrent, temporary, resourcesCurrent, resources}) =>
      ({id, name: name?.fr ?? name, parent, order, pa, paCurrent, actions, def, rarity, rarityCurrent, temporary, needs: TRAVAUX.needs(resourcesCurrent ?? resources)}));
  }
  const residences = MAISONS.reconcile(roster, previous.residences, priorDay?.residences, MAISON_DEF_NIV);
  const paChantiersRealises = { ...previous.paChantiersRealises };
  if (Array.isArray(observed.builtNames)) {
    const completed = new Set(observed.builtNames);
    for (const [name, cost] of Object.entries(previous.selection?.reservations ?? {})) {
      if (completed.has(name) && paChantiersRealises[name] == null) paChantiersRealises[name] = cost;
    }
  }
  const paMaisonsRealises = { ...previous.paMaisonsRealises };
  for (const plan of previous.residencePlans ?? []) {
    const resident = residences?.find(home => home.id === plan.id);
    const key = plan.id + ':level';
    if (plan.kind !== 'level' || paMaisonsRealises[key] != null || !resident?.done?.includes('level') ||
      resident.apiLevel < plan.to || !AMEL_COUTS[plan.from]) continue;
    paMaisonsRealises[key] = (chantiers.pu ? AMEL_COUTS[plan.from].apu : AMEL_COUTS[plan.from].spu).pa;
  }
  const arrivals = TRAVAUX.arrivalsAfterRefresh(previous.arrivals, previous.myhordesObserved?.inventory?.good, myhordesObserved.inventory?.good);
  return { ...previous, arrivals, chantiers, pa, prevision, selection, myhordesObserved, residences, paMaisonsRealises, paChantiersRealises };
}

for (const field of document.querySelectorAll('.field')) {
  const label = field.querySelector(':scope > label');
  const input = field.querySelector(':scope > input[id], :scope > select[id]');
  if (label && input && !label.htmlFor) label.htmlFor = input.id;
}
function activeProfileCookie() {
  const part = document.cookie.split('; ').find(item => item.startsWith('jarpen_ville='));
  try { return part ? decodeURIComponent(part.slice('jarpen_ville='.length)) : ''; }
  catch { return ''; }
}

function restoreActiveProfile() {
  const id = activeProfileCookie();
  if (getProfile(id)) currentProfile = id;
}

function saveActiveProfile() {
  const maxAge = currentProfile ? 30 * 24 * 3600 : 0;
  document.cookie = `jarpen_ville=${encodeURIComponent(currentProfile ?? '')}; Path=/; Max-Age=${maxAge}; SameSite=Strict${location.protocol === 'https:' ? '; Secure' : ''}`;
}

async function restoreMyHordesSession() {
  if (!['http:', 'https:'].includes(location.protocol) || location.hostname.endsWith('.github.io')) return;
  try {
    const response = await fetch('/api/myhordes/session');
    const session = response.ok ? await response.json() : null;
    if (session?.connected) {
      myhConnected = true;
      myhForm.hidden = true;
      myhRefresh.hidden = false;
      myhLogout.hidden = false;
      myhOpen.textContent = 'Session MyHordes';
    }
  } catch {
    // The local register still opens when the API server is unavailable.
  }
}

function houseRegistry() {
  const day = getDayData(currentProfile, currentDay);
  const homes = Array.isArray(day.residences) ? day.residences : [];
  const plans = Array.isArray(day.residencePlans) ? day.residencePlans : [];
  const scope = String(getProfile(currentProfile)?.myhordesTownId ?? currentProfile);
  return (!day.residencesEdited && MAISONS.recover(scope, currentDay, homes)) || { homes, plans };
}

function saveHouseRegistry(homes, plans, paMaisonsRealises) {
  setDayData(currentProfile, currentDay, {
    residences: homes, residencePlans: plans, residencesEdited: true,
    ...(paMaisonsRealises ? { paMaisonsRealises } : {})
  });
  const scope = String(getProfile(currentProfile)?.myhordesTownId ?? currentProfile);
  const held = MAISONS.write(scope, currentDay, homes, plans);
  document.getElementById('residencesStatus').textContent = held
    ? 'Modifications enregistrées pour le jour ' + currentDay + '.'
    : 'La copie dans le cookie est indisponible. Les modifications restent enregistrées dans le profil.';
}

function helpFor(host, text) {
  const chip = document.createElement('span');
  chip.className = 'field-help';
  const trigger = document.createElement('button');
  trigger.className = 'field-help-trigger';
  trigger.type = 'button';
  trigger.textContent = '?';
  trigger.setAttribute('aria-label', 'Aide : ' + text);
  const popup = document.createElement('span');
  popup.className = 'field-help-popup';
  popup.textContent = text;
  popup.setAttribute('aria-hidden', 'true');
  chip.append(trigger, popup);
  host.after(chip);
}

function showDefenseValue(node, value) {
  node.textContent = value ?? '—';
  if (value == null) return;
  const icon = new Image(16, 16);
  icon.src = './images/def.gif';
  icon.alt = 'défense';
  icon.className = 'defense-icon';
  node.append(' ', icon);
}

function renderDefenseReading(observed) {
  const reading = document.getElementById('defenseReleve');
  reading.hidden = observed?.total === undefined;
  reading.replaceChildren();
  if (reading.hidden) return;
  for (const [label, value] of Object.entries({
    'Total relevé': observed.total, 'Base intrinsèque': observed.base, 'Chantiers': observed.build,
    'Maisons': observed.houses, 'Défense des gardiens': observed.guardianDefense,
    'Défense des objets': observed.items === undefined ? undefined : Math.floor(observed.items * (observed.itemFactor ?? MH.itemScale(observed.levels?.fdd ?? 0))),
    'Âmes purifiées': observed.souls
  })) {
    if (value === undefined) continue;
    const block = document.createElement('div');
    const title = document.createElement('dt');
    const number = document.createElement('dd');
    title.textContent = label;
    showDefenseValue(number, value);
    block.append(title, number);
    reading.append(block);
  }
}

function renderResidenceWorkbench(openId) {
  const { homes } = houseRegistry();
  const section = document.getElementById('residencesSection');
  const list = document.getElementById('residencesList');
  section.hidden = !homes.length;
  list.replaceChildren();
  const search = MH.name(document.getElementById('residencesSearch').value);
  for (const home of [...homes].sort((a,b) => a.name.localeCompare(b.name, 'fr'))) {
    const row = document.createElement('details');
    row.className = 'residence-row';
    row.open = openId === home.id;
    row.hidden = !MH.name(home.name).includes(search);
    const summary = document.createElement('summary');
    const name = document.createElement('strong');
    const level = document.createElement('span');
    name.textContent = home.name;
    level.textContent = home.level == null ? 'Niveau à renseigner' : MAISONS.niveaux[home.level] + ' · Niv. ' + home.level;
    summary.append(name, level);
    row.append(summary);
    const form = document.createElement('div');
    form.className = 'residence-fields';
    for (const [key, spec] of Object.entries({ level: { label: 'Niveau de la maison', max: 8 }, ...MAISONS.extensions })) {
      const field = document.createElement('div');
      field.className = 'field';
      const label = document.createElement('label');
      const control = document.createElement('select');
      control.id = 'residence-' + home.id + '-' + key;
      control.setAttribute('aria-label', spec.label + ' de ' + home.name);
      label.htmlFor = control.id;
      label.textContent = spec.label;
      const current = key === 'level' ? home.level : home.extensions?.[key];
      const choices = [['', 'Inconnu'], ...Array.from({ length: spec.max + 1 }, (_, index) => [
        index, key === 'level' ? index + ' · ' + MAISONS.niveaux[index] :
          spec.max === 1 ? (index ? 'Installé' : 'Absent') : 'Niveau ' + index
      ])];
      for (const [option, text] of choices) control.add(new Option(text, option, false, (current ?? '') === option));
      control.addEventListener('change', () => {
        const { homes: saved, plans } = houseRegistry();
        const value = MAISONS.value(control.value, spec.max);
        const updated = saved.map(item => item.id !== home.id ? item : key === 'level' ? { ...item, level: value } :
          { ...item, extensions: { ...item.extensions, [key]: value } });
        saveHouseRegistry(updated, plans);
        level.textContent = key === 'level' ? (value == null ? 'Niveau à renseigner' : MAISONS.niveaux[value] + ' · Niv. ' + value) : level.textContent;
        updateMaisonsTotal();renderNamedPlans();updateAmelSummary();
      });
      field.append(label, control);
      if (key === 'level') helpFor(label, 'Niveau repéré à partir de la défense de base publiée par MyHordes. Tu peux le corriger ici.');
      else helpFor(label, 'Indique le niveau déjà installé. Choisis Inconnu si tu ne peux pas le vérifier.');
      form.append(field);
    }
    const done = document.createElement('label');
    done.className = 'checkbox-row';
    const mark = document.createElement('input');
    mark.type = 'checkbox';
    mark.checked = home.done?.includes('level') ?? false;
    mark.setAttribute('aria-label', 'Niveau déjà amélioré aujourd’hui pour ' + home.name);
    done.append(mark, ' Niveau déjà amélioré aujourd’hui');
    mark.addEventListener('change', () => {
      const { homes: saved, plans } = houseRegistry();
      const updated = saved.map(item => item.id === home.id ? {
        ...item, done: mark.checked ? [...new Set([...(item.done ?? []), 'level'])] : (item.done ?? []).filter(key => key !== 'level')
      } : item);
      saveHouseRegistry(updated, plans);
      renderNamedPlans();updateAmelSummary();
    });
    row.append(form,done);
    helpFor(done, 'Bloque la sélection d’un nouveau niveau pour cette habitation aujourd’hui. Renseigne le niveau réel séparément.');
    list.append(row);
  }
  renderNamedPlans();
}

function namedPlanForecast() {
  const { homes, plans } = houseRegistry();
  const results = [];
  let gain = 0, pa = 0, costsMissing = false;
  for (const plan of plans) {
    const home = homes.find(item => item.id === plan.id);
    if (!home || home.done?.includes(plan.kind)) continue;
    const current = plan.kind === 'level' ? home.level : home.extensions?.[plan.kind];
    if (current !== plan.from || plan.to !== plan.from + 1) continue;
    let points = 0, cost = plan.ap;
    if (plan.kind === 'level') {
      const stats = calcAmelStats({niveauActuel: plan.from, quantite: 1});
      points = stats.gainBrut;
      cost = stats.paTotal;
      results.push({ home, plan, points, cost, resources: stats.res });
    } else {
      points = MAISONS.defenseFromExtensions({ extensions: { ...home.extensions, [plan.kind]: plan.to } }) -
        MAISONS.defenseFromExtensions(home);
      results.push({ home, plan, points, cost, resources: [] });
      if (cost == null) costsMissing = true;
    }
    gain += points;
    pa += cost ?? 0;
  }
  return { results, gain, pa, costsMissing };
}

function renderNamedPlans() {
  const { homes, plans } = houseRegistry();
  const citizen = document.getElementById('namedCitizen');
  const selectedCitizen = citizen.value;
  const action = document.getElementById('namedUpgrade');
  const selectedAction = action.value;
  const add = document.getElementById('namedAdd');
  document.getElementById('namedPlansSection').hidden = !homes.length;
  citizen.replaceChildren(new Option('Choisir un pseudo', ''));
  for (const home of [...homes].sort((a,b) => a.name.localeCompare(b.name, 'fr'))) {
    const option = new Option(home.name, home.id);
    option.disabled = MAISONS.actions(home, plans).every(item => item.reason);
    if (option.disabled) option.textContent += ' · aucune amélioration sélectionnable';
    citizen.add(option);
  }
  citizen.value = homes.some(home => home.id === selectedCitizen) ? selectedCitizen : '';
  action.replaceChildren(new Option('Choisir une amélioration', ''));
  const home = homes.find(item => item.id === citizen.value);
  for (const item of home ? MAISONS.actions(home, plans) : []) {
    const option = new Option(item.label + (item.reason ? ' · ' + item.reason : ' · ' + item.current + ' → ' + item.target), item.kind);
    option.disabled = Boolean(item.reason);
    action.add(option);
  }
  action.value = [...action.options].some(option => option.value === selectedAction && !option.disabled) ? selectedAction : '';
  action.disabled = !home;
  add.disabled = !action.value;
  const list = document.getElementById('namedPlans');
  list.replaceChildren();
  const pending = namedPlanForecast().results;
  for (const plan of plans) {
    const owner = homes.find(item => item.id === plan.id);
    if (!owner) continue;
    const row = document.createElement('div');
    row.className = 'named-plan';
    const heading = document.createElement('strong');
    const stats = pending.find(item => item.plan === plan) ?? pending.find(item => item.plan.id === plan.id && item.plan.kind === plan.kind);
    const done = owner.done?.includes(plan.kind) ||
      (plan.kind === 'level' ? owner.level >= plan.to : owner.extensions?.[plan.kind] >= plan.to);
    heading.textContent = owner.name + ' · ' + (MAISONS.labels[plan.kind] ?? plan.kind) + ' ' + plan.from + ' → ' + plan.to;
    const note = document.createElement('span');
    note.textContent = stats ? '+' + stats.points + ' défense brute' : done ? 'Terminé' : 'À revoir après mise à jour du niveau';
    row.append(heading,note);
    let finish;
    if (stats && plan.kind !== 'level') {
      const field = document.createElement('label');
      field.className = 'field';
      field.textContent = 'PA à réserver pour l’extension (hors PC)';
      const input = document.createElement('input');
      input.type = 'number';
      input.min = 0;
      input.placeholder = 'À vérifier en jeu';
      input.value = plan.ap ?? '';
      input.setAttribute('aria-label', 'Coût de ' + MAISONS.labels[plan.kind] + ' pour ' + owner.name);
      input.addEventListener('input', () => {
        const { homes: saved, plans: existing } = houseRegistry();
        saveHouseRegistry(saved, existing.map(item => item.id === plan.id && item.kind === plan.kind ?
          { ...item, ap: MAISONS.value(input.value, 999) } : item));
        if (finish) finish.disabled = input.value === '';
        updateAmelSummary();
      });
      field.append(input);
      row.append(field);
    }
    const controls = document.createElement('div');
    controls.className = 'named-plan-actions';
    if (stats) {
      finish = document.createElement('button');
      finish.type = 'button';
      finish.className = 'small-btn';
      finish.textContent = 'Marquer réalisé';
      finish.disabled = stats.cost == null;
      finish.addEventListener('click', () => {
        const { homes: saved, plans: existing } = houseRegistry();
        const actual = namedPlanForecast().results.find(item => item.plan.id === plan.id && item.plan.kind === plan.kind);
        if (!actual || actual.cost == null) return;
        const nextHomes = saved.map(item => {
          if (item.id !== plan.id) return item;
          const updated = { ...item, done: [...new Set([...(item.done ?? []), plan.kind])] };
          if (plan.kind === 'level') updated.level = plan.to;
          else updated.extensions = { ...item.extensions, [plan.kind]: plan.to };
          return updated;
        });
        const day = getDayData(currentProfile, currentDay);
        const spent = { ...day.paMaisonsRealises, [plan.id + ':' + plan.kind]: actual.cost };
        saveHouseRegistry(nextHomes, existing, spent);
        document.getElementById('namedPlanStatus').textContent = 'Réalisation enregistrée dans Järpen.';
        renderResidenceWorkbench();updateMaisonsTotal();updateAmelSummary();
      });
      controls.append(finish);
    }
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'small-btn';
    remove.textContent = 'Retirer du plan';
    remove.addEventListener('click', () => {
      const { homes: saved, plans: existing } = houseRegistry();
      saveHouseRegistry(saved, existing.filter(item => item.id !== plan.id || item.kind !== plan.kind));
      renderNamedPlans();updateAmelSummary();
    });
    controls.append(remove);
    row.append(controls);
    list.append(row);
  }
}

document.getElementById('residencesSearch').addEventListener('input', () => renderResidenceWorkbench());
document.getElementById('namedCitizen').addEventListener('change', renderNamedPlans);
document.getElementById('namedUpgrade').addEventListener('change', event => {
  document.getElementById('namedAdd').disabled = !event.target.value;
});
document.getElementById('namedAdd').addEventListener('click', () => {
  const { homes, plans } = houseRegistry();
  const home = homes.find(item => item.id === document.getElementById('namedCitizen').value);
  const key = document.getElementById('namedUpgrade').value;
  const action = home && MAISONS.actions(home, plans).find(item => item.kind === key);
  if (!action || action.reason) return;
  saveHouseRegistry(homes, [...plans, { id: home.id, kind: key, from: action.current, to: action.target }]);
  document.getElementById('namedPlanStatus').textContent = 'Amélioration ajoutée pour ' + home.name + '.';
  renderNamedPlans();updateAmelSummary();
});

const fieldHelpText = {
  risque: '% de l’attaque de zombie que vous estimez peu probable d’arriver. À vos risques et périls.',
  inclureAmesPotentielles: 'Âmes potentielles = âmes dont on n’a pas encore vérifié la couleur mais qui ont passé plus d’une nuit dehors.',
  defHab: 'Défense totale affichée de la maison la plus faiblement défendue. Elle est retranchée du nombre de zombies quand le débordement est désactivé.',
  debordementChoisi: 'Saisis le débordement calculé en dehors de Järpen. Ce nombre remplace la défense individuelle minimale.',
  amesAPurifier: 'Saisis les purifications qu’il reste à faire avant l’attaque, quelle que soit la couleur des âmes. Le calcul suppose que les rouges passent en priorité.',
  defChantiers: 'Défense actuelle des autres chantiers, bonus acquis inclus. La Muraille est comptée via sa case. Vide, le champ reprend les chantiers défensifs suivis.',
  nbOD: 'Quantité d’OD déjà en banque avant les retours d’expéditions.',
  nbODPrevus: 'Quantité d’OD estimée ramenée d’expéditions aujourd’hui.',
  nbGardiens: 'Gardiens attendus en ville lors de l’attaque, à raison de 5 points chacun.',
  defAmesTotal: 'Automatiquement mis à jour selon le nombre d’âmes purifiées aujourd’hui et celles précédemment purifiées',
  maisonsApi: 'Garde le total MyHordes ou décoche pour simuler à partir de la liste des maisons.',
  nbRenforts: 'Points supplémentaires à ajouter à la somme du tableau avant le facteur du Quartier Circulaire.',
  reacteurPerte: 'Défense brute à retrancher dans le scénario de perte.',
  voteSoir: 'Chantier que tu prévois de voir amélioré au vote de ce soir.',
  voteNiveau: 'Järpen prend le prochain niveau, soit une amélioration pour cette nuit.',
  pa_nbOuvriers: 'Citoyens qui consacreront des PA aux travaux selon votre organisation.',
  pa_ouvrierBudget: 'Budget prévisionnel de PA par ouvrier avant les bonus cochés.',
  pa_nbTechs: 'Techniciens prévus pour le travail en ville.',
  pa_techBudget: 'Budget de PA prévu par technicien.',
  pa_b7: 'Ajoute 1 PA par ouvrier si votre organisation inclut ce bonus.',
  pa_pdo: 'Ajoute 1 PA par ouvrier selon votre hypothèse de PDO.',
  pa_cs1: 'Nombre d’utilisations prévues des coins sieste de niveau 1.',
  pa_cs2: 'Nombre d’utilisations prévues des coins sieste de niveau 2.',
  pa_drogues: 'Citoyens éligibles à la guitare qui sont drogués ou alcoolisés.',
  pa_consommables: 'Somme des PA que l’équipe prévoit de gagner avec les consommables.',
  pa_nbCitoyens: 'Nombre de citoyens présents en ville pour estimer les bonus collectifs.',
  pa_guitareParticipants: 'Citoyens sous leur maximum de PA qui bénéficieront de la guitare.',
  pa_guitare: 'Prévoit l’utilisation d’une guitare en ville.',
  pa_des: 'Intègre le gain moyen des dés, 1 PA dans 36 cas sur 216.',
  pa_cartes: 'Intègre le gain moyen des cartes, 1 PA dans 6 cas sur 54.',
  pa_porte: 'Réserve 1 PA pour une manœuvre de porte.',
  pa_rab: 'PA que les expéditions prévoient de rendre disponibles pour les travaux.',
  pa_erreur: 'Réserve une part du budget pour les imprévus.',
  sel_scie: 'La scie se trouve cassée et peut être réparée. Une scie utilisable portée par le transformateur économise 1 PA par transformation.',
  sel_manufacture: 'Réduit de 1 PA le coût estimé de chaque transformation.',
  sel_available: 'Filtre les lignes dont les prérequis sont confirmés ou estimés remplis.',
  namedCitizen: 'Choisis le pseudo du citoyen dont tu veux planifier les travaux.',
  namedUpgrade: 'Un niveau inconnu doit être renseigné dans Prévision défense. Une action réalisée ou déjà prévue apparaît en gris.',
  residencesSearch: 'Filtre les maisons du jour par pseudo.',
  profileSelect: 'Sélectionne le profil local de la ville que tu veux préparer.',
  newProfileName: 'Donne un nom à la ville pour la retrouver dans la barre du haut.',
  myhUserkey: 'Profil → Réglages → Avancé → ID externe pour les apps',
  selSearch: 'Tape un nom pour chercher dans l’arbre. La profondeur indique le niveau de dépendance.'
};

for (const [id, text] of Object.entries(fieldHelpText)) {
  const input = document.getElementById(id);
  if (input) helpFor(input.labels?.[0] ?? input, text);
}

for (const id of ['defensiveWorksTitle','modifierWorksTitle']) {
  helpFor(document.getElementById(id), 'Construit ce matin, avant le planning.');
}
setupPlanning();load();restoreActiveProfile();refreshProfileSelect();loadProfile();

const myhDialog = document.getElementById('myhDialog');
const myhForm = document.getElementById('myhForm');
const myhStatus = document.getElementById('myhStatus');
const myhTopStatus = document.getElementById('myhTopStatus');
const myhResult = document.getElementById('myhResult');
const myhJson = document.getElementById('myhJson');
const myhRefresh = document.getElementById('myhRefresh');
const myhOpen = document.getElementById('myhOpen');
const myhLogout = document.getElementById('myhLogout');
const myhSubmit = myhForm.querySelector('button[type="submit"]');
let myhConnected = false;

myhOpen.addEventListener('click', () => myhDialog.showModal());
myhDialog.addEventListener('close', () => { myhForm.elements.userkey.value = ''; });
myhForm.addEventListener('submit', event => {
  event.preventDefault();
  const userkey = myhForm.elements.userkey.value.trim();
  myhForm.elements.userkey.value = '';
  syncMyHordes(userkey);
});
myhRefresh.addEventListener('click', () => {
  if (myhConnected) syncMyHordes();
});
myhLogout.addEventListener('click', async () => {
  try {
    const response = await fetch('/api/myhordes/session', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }
    });
    if (!response.ok) throw new Error();
  } catch {
    myhMessage('Le serveur Järpen n’a pas confirmé la déconnexion.');
    return;
  }
  myhConnected = false;
  myhForm.hidden = false;
  myhRefresh.hidden = true;
  myhLogout.hidden = true;
  myhOpen.textContent = 'Connexion MyHordes';
  myhStatus.textContent = '';
  myhTopStatus.textContent = '';
  myhResult.hidden = true;
  myhJson.textContent = '';
});

function myhMessage(message) {
  myhStatus.textContent = message;
  myhTopStatus.textContent = message;
}

function readMyHordesXml(xml) {
  const document = new DOMParser().parseFromString(xml, 'application/xml');
  const root = document.documentElement;
  if (root?.localName !== 'hordes') return { error: 'invalid_xml' };
  const error = root.querySelector('error')?.getAttribute('code');
  if (error) return { error };
  const game = document.querySelector('headers > game');
  const data = document.querySelector('hordes > data');
  const city = data && Array.from(data.children).find(element => element.localName === 'city');
  if (!game || !data || !city) return {};

  function readElement(element) {
    const attributes = Object.fromEntries(Array.from(element.attributes, attr => [attr.name, attr.value]));
    const children = Object.create(null);
    for (const child of element.children) {
      (children[child.localName] ??= []).push(readElement(child));
    }
    const text = Array.from(element.childNodes)
      .filter(node => node.nodeType === Node.TEXT_NODE || node.nodeType === Node.CDATA_SECTION_NODE)
      .map(node => node.nodeValue).join('').trim();
    return { attributes, children, ...(text ? { text } : {}) };
  }

  return {
    town: {
      id: game.getAttribute('id'),
      days: Number(game.getAttribute('days')),
      city: { name: city.getAttribute('city') },
      source: 'MyHordes XML v2',
      data: readElement(data)
    }
  };
}

async function syncMyHordes(userkey) {
  if ((!userkey && !myhConnected) || myhSubmit.disabled) return;
  if (location.protocol === 'file:' || location.hostname.endsWith('.github.io')) {
    myhMessage('Sur Windows, ouvre le site avec Lancer Järpen.cmd pour te connecter.');
    return;
  }
  myhSubmit.disabled = myhRefresh.disabled = myhLogout.disabled = true;
  myhMessage('Actualisation MyHordes en cours…');
  let failureMessage = 'Impossible de joindre le serveur Järpen. Vérifie que la fenêtre de Järpen est toujours ouverte.';
  try {
    const response = await fetch('/api/myhordes/ville', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(userkey ? { userkey } : {})
    });
    failureMessage = response.ok
      ? 'Le serveur Järpen a renvoyé une réponse illisible. Redémarre Järpen depuis le dossier de la dernière version.'
      : 'Le serveur Järpen a répondu avec le code HTTP ' + response.status +
        '. Vérifie que tu as démarré la dernière version de Järpen.';
    const payload = await response.json();
    failureMessage = 'Järpen a reçu une réponse de MyHordes, mais n’a pas pu lire les données de la ville.';
    const result = typeof payload?.townXml === 'string' ? readMyHordesXml(payload.townXml) : payload;
    const errors = {
      invalid_userkey: 'Ta userkey MyHordes est invalide.',
      user_not_found: 'Ta userkey MyHordes est invalide.',
      invalid_xml: 'MyHordes a renvoyé un document XML illisible.',
      missing_key: 'Renseigne ton ID externe pour les apps.',
      not_in_game: 'Aucune ville active associée à cette userkey.',
      disabled_feed: 'L’API est désactivée pour cette ville.',
      horde_attacking: 'MyHordes traite l’attaque nocturne. Réessaie plus tard.',
      invalid_appkey: 'La clé d’application configurée sur le serveur Järpen est invalide.',
      no_active_town: 'Aucune ville active associée à cette userkey.',
      UnknownMap: 'Cette ville est introuvable.',
      ApiDisabled: 'L’API est désactivée pour cette ville.',
      nightly_attack: 'MyHordes traite l’attaque nocturne. Réessaie plus tard.',
      rate_limit_reached: 'MyHordes limite les requêtes. Réessaie dans quelques instants.'
    };
    if (['missing_key', 'invalid_userkey', 'user_not_found'].includes(result?.error) && !userkey) {
      myhConnected = false;
      myhForm.hidden = false;
      myhRefresh.hidden = true;
      myhLogout.hidden = true;
      myhOpen.textContent = 'Connexion MyHordes';
      if (!myhDialog.open) myhDialog.showModal();
    }
    if (!response.ok || result?.error) {
      myhMessage(Object.prototype.hasOwnProperty.call(errors, result?.error) ? errors[result.error] :
        result?.error || 'MyHordes n’a pas pu récupérer cette ville.');
      return;
    }

    const town = result?.town;
    if (!/^[1-9][0-9]{0,14}$/.test(String(town?.id)) ||
        !Number.isInteger(town?.days) || town.days < 1 || !town?.city?.name) {
      myhMessage('La réponse de MyHordes ne contient pas les données attendues.');
      return;
    }

    failureMessage = 'Järpen a reçu la ville, mais n’a pas pu mettre à jour le profil local.';
    const existing = Object.entries(data.profiles || {});
    const linked = existing.find(([, profile]) => String(profile.myhordesTownId) === String(town.id));
    const sameName = existing.filter(([, profile]) => !profile.myhordesTownId && profile.name === town.city.name);
    const match = linked || (sameName.length === 1 ? sameName[0] : undefined);
    const id = match?.[0] ?? ('p_myhordes_' + town.id);
    const previous = match?.[1] ?? { name: town.city.name, days: {} };
    const priorKey = Object.keys(previous.days ?? {}).map(Number).filter(day => day < town.days).sort((a,b) => b-a)[0];
    const priorDay = previous.days?.[priorKey];
    const previousDay = previous.days?.[town.days] ?? { chantiers: priorDay?.chantiers,
      selection: { confirmed: priorDay?.selection?.confirmed ?? [] } };
    const profile = {
      ...previous, myhordesTownId: town.id, lastDay: town.days,
      days: { ...previous.days, [town.days]: autoFillDay(previousDay, MH.read(town), priorDay) },
      myhordes: { fetchedAt: new Date().toISOString(), town }
    };
    const updated = { ...data, profiles: { ...data.profiles, [id]: profile } };
    try {
      localStorage.setItem('jarpen_data', JSON.stringify(updated));
    } catch {
      myhMessage('Le navigateur n’a pas pu enregistrer la sauvegarde de la ville.');
      return;
    }
    data = updated;
    failureMessage = 'La ville a été enregistrée, mais Järpen n’a pas réussi à ouvrir son profil.';
    currentProfile = id;
    refreshProfileSelect();
    loadProfile();
    if ($id('tab-libre').classList.contains('active')) openPlanningTab('chantiers');
    myhConnected = true;
    myhForm.hidden = true;
    myhRefresh.hidden = false;
    myhLogout.hidden = false;
    myhOpen.textContent = 'MyHordes · ' + (result.player?.name || town.city.name);
    myhJson.textContent = JSON.stringify(town, null, 2);
    myhResult.hidden = false;
    myhMessage(town.city.name + ' · Jour ' + town.days + ' · Sauvegarde actualisée');
    if (myhDialog.open) myhDialog.close();
  } catch {
    myhMessage(failureMessage);
  } finally {
    myhSubmit.disabled = myhRefresh.disabled = myhLogout.disabled = false;
  }
}
restoreMyHordesSession();
