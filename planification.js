'use strict';

const $id = id => document.getElementById(id);
const numberFR = new Intl.NumberFormat('fr-FR', {maximumFractionDigits:2});
const fmt = n => n == null ? '—' : numberFR.format(n);
const fmtRatio = plan => fmt(plan.ratio);
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const safeBB = text => String(text).replace(/\[/g,'(').replace(/\]/g,')');
const rp = (title, lines) => '[rp=' + safeBB(title) + ']\n' + lines.join('\n') + '\n[/rp]';
const projectRef = CATALOGUE_MH.map(p => ({id:String(p.id),parent:p.parent,order:p.order,nom:p.name,
  pa:p.pa, fullPA:p.pa, def:p.defense,tmp:p.temporary,icon:p.icon,needs:TRAVAUX.needs(p.resources),waterGain:EAU_CHANTIERS[p.id] || 0}));
const resourceKeys = [...new Set([...projectRef.flatMap(p => Object.keys(p.needs)),...TRAVAUX.common])]
  .sort((a,b) => TRAVAUX.label(a).localeCompare(TRAVAUX.label(b),'fr'));
const sortedBag = bag => Object.entries(bag || {}).filter(([,n])=>n>0).sort(([a],[b])=>TRAVAUX.label(a).localeCompare(TRAVAUX.label(b),'fr'));
const bagText = bag => sortedBag(bag).map(([k,n])=>n+' × '+TRAVAUX.label(k)).join(', ') || 'aucun';
const projectRatio = (p,context) => fmtRatio(TRAVAUX.plan([p],context))+' déf./PA';
const entry = (id, label, value='', type='text', attrs='') => `<label class="plan-field">${esc(label)}<input id="${id}" type="${type}" value="${esc(value)}" ${attrs}></label>`;
const option = (k, name) => '<option value="'+esc(k)+'">'+esc(name)+'</option>';
const options = keys => keys.map(k=>option(k,TRAVAUX.label(k))).join('');
const copyBlock = (id, text) => `<details class="fold"><summary>BBCode pour le forum</summary><pre class="text-out" id="${id}">${esc(text)}</pre><button type="button" class="btn-copy" onclick="copierTexte('${id}',this)">Copier le BBCode</button></details>`;
const table = (heads, rows) => '<div class="table-scroll" tabindex="0"><table class="plan-table"><thead><tr>'+heads.map(h=>'<th scope="col">'+esc(h)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map((v,i)=>i===0?'<th scope="row">'+v+'</th>':'<td>'+v+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
const iconLabel = key => {
  const idx = TRAVAUX.items.get(key)?.sprite;
  return (idx >= 0 ? '<i aria-hidden="true" class="item-pixel" style="background-position:-'+(idx%24*16)+'px -'+(Math.floor(idx/24)*16)+'px"></i> ' : '')+esc(TRAVAUX.label(key));
};
function projectWarnings(projects) {
  return projects.flatMap(p => [p.tmp && p.nom+' est temporaire',p.waterGain && p.nom+' ajoute '+p.waterGain+' au puits à sa construction',
    p.needs.water && p.nom+' demande '+p.needs.water+' rations en banque',p.local && p.autres && p.nom+' demande aussi '+p.autres].filter(Boolean));
}
function materialDetails(plan) {
  if (!Object.keys(plan.required).length) return '<p>Aucun objet requis.</p>';
  const list = sortedBag(plan.required).map(([k,n])=>[iconLabel(k),fmt(n),fmt(plan.direct[k]),fmt(n-plan.direct[k])]);
  const recipes = Object.entries(plan.recipes).map(([pair,n])=>{const [a,b]=pair.split('>');return n+' × '+TRAVAUX.label(a)+' → '+TRAVAUX.label(b);});
  return table(['Objet','Requis','Déjà couvert¹','À fabriquer ou trouver'],list)+
    '<p class="field-hint">¹ En banque ou prévu sous sa forme finale.</p><details class="fold"><summary>Atelier et prélèvements · '+plan.operations+' transformation(s)</summary>'+
    '<p>En banque · '+esc(bagText(plan.usedBank))+'</p><p>Apports prévus utilisés · '+esc(bagText(plan.usedArrivals))+'</p><p>'+esc(recipes.join(' · ') || 'Aucune transformation')+'</p></details>';
}
function planBB(title, projects, plan) {
  return rp(title,[...projects.map(p=>safeBB(p.nom)+' · '+p.pa+' :pa: · '+p.def+' :def:'+(p.tmp?' (temporaire)':'')),
    'Total · '+plan.total+' :pa: dont '+plan.transformations+' :pa: à l’atelier · '+plan.defense+' :def: · '+fmtRatio(plan)+' déf./PA',
    '[collapse=Détails des ressources]','Recettes · '+bagText(plan.required),'Déjà en banque utilisé · '+bagText(plan.usedBank),
    'Apports prévus utilisés · '+bagText(plan.usedArrivals),'Reste à rapporter · '+bagText(plan.missing),
    ...projectWarnings(projects).map(safeBB),'[/collapse]']);
}
const emptyInventory = {good:{},broken:{}};
const inventories = new WeakMap();
function inventoryOf(observed) {
  if (!observed) return emptyInventory;
  if (observed.inventory) return observed.inventory;
  if (!inventories.has(observed)) {
    inventories.set(observed, Array.isArray(observed.bank)?TRAVAUX.stock(observed.bank):
      {good:TRAVAUX.fromLegacy(observed.stock),broken:{}});
  }
  return inventories.get(observed);
}
function cityContext() {
  const day = getDayData(currentProfile,currentDay);
  return {bank:inventoryOf(readObservedDay()).good, arrivals:day.arrivals || emptyInventory.good,
    cost:3-Number($id('sel_scie').checked)-Number($id('sel_manufacture').checked)};
}
function readLocal(key, fallback) {
  try {return JSON.parse(localStorage.getItem('jarpen_'+key)) ?? fallback;} catch {return fallback;}
}
const free = readLocal('libre',{ids:[],arrivals:{},saw:false,manufacture:false});
const presets = readLocal('objectifs',{});
let comparisons = readLocal('comparaisons',[]);
const persistFree = () => localStorage.setItem('jarpen_libre',JSON.stringify(free));
const freeContext = () => ({bank:{},arrivals:free.arrivals,cost:3-Number(free.saw)-Number(free.manufacture)});
const freeProjects = () => projectRef.filter(p=>free.ids.includes(p.id));
let freeTree;
function loadPresetCookies() {
  for (const pair of document.cookie.split('; ')) {
    const [name,raw] = pair.split('=');
    if (!/^jarpen_obj_[a-z0-9-]+$/.test(name)) continue;
    try {
      const row = JSON.parse(decodeURIComponent(raw));
      if (typeof row.name === 'string' && Array.isArray(row.ids)) presets[name.slice(11)] = row;
    } catch { /* An incomplete browser cookie can be recovered from local storage. */ }
  }
}
function modal(id, title, body) {
  const node=document.createElement('dialog');
  node.className='myh-dialog plan-dialog';node.id=id;node.setAttribute('aria-labelledby',id+'Title');
  node.innerHTML='<header><h2 class="card-title" id="'+id+'Title">'+esc(title)+'</h2><form method="dialog"><button class="small-btn">Fermer</button></form></header>'+body;
  document.body.append(node);
}
function setupPlanning() {
  loadPresetCookies();
  modal('guideDialog','Guide de la Sainte-Järpen',`<ol class="guide-steps">
    <li><strong>Ouvre ta ville.</strong> Choisis « Connexion MyHordes », colle ton ID externe pour les apps et ouvre ta ville active. « Actualiser » relève le jour, le puits, la banque et les chantiers visibles. « Gérer la ville » permet aussi de commencer à la main.</li>
    <li><strong>Vérifie le registre.</strong> Les flèches changent de jour. Dans Chantiers, règle les niveaux et le vote du soir. Dans Prévision défense, vérifie les maisons et l’attaque puis lance le calcul. Les boutons ? donnent le détail des champs.</li>
    <li><strong>Fixe ton budget de PA.</strong> Dans Points d’action, renseigne ouvriers, techniciens et bonus. Finalise l’estimation pour ouvrir le plan de la ville. La jauge tient compte des chantiers et améliorations de maison réservés.</li>
    <li><strong>Prépare les ressources.</strong> Ouvre Banque et indique les quantités supplémentaires que les expéditions devraient encore ramener aujourd’hui. À l’actualisation, la hausse du stock réduit l’apport restant du même objet. Corrige-le si le dépôt a une autre origine.</li>
    <li><strong>Choisis les travaux.</strong> Dans Sélection chantiers, coche les projets disponibles. Les composants déjà prêts réduisent les passages à l’atelier. Une transformation fait passer de souche à planche, puis de planche à poutre. Même principe pour débris, ferraille et structure. Une scie réparée portée par le transformateur économise 1 PA par transformation. L’indice déf./PA comprend ces transformations. Dans Maisons, choisis le citoyen et son amélioration.</li>
    <li><strong>Essaie une variante.</strong> La Sélection libre ouvre tout le catalogue, même sans ville. Tu peux simuler un stock, enregistrer une liste comme objectif puis ajouter des variantes au comparateur. Chaque colonne conserve les conditions de l’essai.</li>
    <li><strong>Prépare la suite.</strong> Dans Bilan, choisis les chantiers visés et le dernier jour prévu. Renseigne tes dépenses et trouvailles dans le registre des jours. Chaque partie propose un BBCode à copier sur le forum.</li></ol>`);
  modal('bankDialog','Banque et apports du jour','<div id="bankBody"></div>');
  modal('compareDialog','Comparateur de sélections','<div id="compareBody"></div>');
  $id('guideOpen').onclick=()=>$id('guideDialog').showModal();
  $id('bankOpen').onclick=openBank;
  $id('tab-libre').innerHTML=`<div class="two-col"><section class="card"><h2 class="card-title">Sélection libre</h2>
    <p class="field-hint">Tous les plans sont ouverts. Cet essai utilise son propre stock et les coûts de référence du catalogue.</p>
    ${entry('freeSearch','Rechercher un chantier','','search')}
    <div id="freeList" class="catalog-scroll"></div></section>
    <section class="card free-summary"><h2 class="card-title">Mon essai</h2>
    <div class="plan-actions"><button class="small-btn" id="freeCompare">Ajouter au comparateur</button><button class="small-btn" onclick="openComparator()">Comparateur</button></div>
    <div id="freeSummary"></div>
    <details class="fold"><summary>Stock simulé et outils</summary><label class="checkbox-row"><input id="freeSaw" type="checkbox"> Scie portée</label>
    <label class="checkbox-row"><input id="freeManufacture" type="checkbox"> Manufacture construite</label><div id="freeSupply"></div></details>
    <details class="fold"><summary>Objectifs enregistrés</summary><form id="presetForm" class="plan-actions">${entry('presetName','Nom de la sélection','','text','maxlength="60" required')}
    <button class="small-btn">Enregistrer la sélection</button></form><div id="presetList"></div></details></section></div>`;
  $id('freeSearch').oninput=()=>scheduleProjectSearch(renderFreeList);
  $id('freeList').onchange=e=>{
    const id=e.target.value;
    if (e.target.checked) {if (!free.ids.includes(id)) free.ids.push(id);} else free.ids=free.ids.filter(k=>k!==id);
    persistFree();renderFreeSummary();
  };
  $id('freeCompare').onclick=()=>capturePlan('libre');
  $id('freeSaw').checked=free.saw;$id('freeManufacture').checked=free.manufacture;
  for (const [id,key] of [['freeSaw','saw'],['freeManufacture','manufacture']]) $id(id).onchange=()=>{
    free[key]=$id(id).checked;persistFree();renderFreeList();renderFreeSummary();
  };
  $id('presetForm').onsubmit=e=>{
    e.preventDefault();const name=$id('presetName').value.trim();
    if (!free.ids.length || !name) return;
    const existing = Object.keys(presets).find(k=>presets[k].name===name);
    const key=existing || cryptoId(); const record={name,ids:[...free.ids]};
    presets[key]=record;
    document.cookie='jarpen_obj_'+key+'='+encodeURIComponent(JSON.stringify(record))+'; Path=/; Max-Age=31536000; SameSite=Lax';
    localStorage.setItem('jarpen_objectifs',JSON.stringify(presets));renderPresets();
  };
}
function cryptoId() { return Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,8); }
function planningNavigation(id) {
  const isFree=id==='libre';
  $id('main-content').classList.toggle('hidden',!currentProfile || isFree);
  $id('no-profile-msg').style.display=currentProfile || isFree?'none':'';
  $id('paGauge').hidden=isFree || !currentProfile || !finalizedPA();
  if (isFree) {renderFreeList();renderFreeSummary();renderPresets();renderSupplyEditor('freeSupply',true);}
  if (id==='bilan' && currentProfile) renderBilan();
}
let searchFrame;
function scheduleProjectSearch(render) {
  cancelAnimationFrame(searchFrame);
  searchFrame = requestAnimationFrame(render);
}
function renderFreeList() {
  freeTree ??= catalogueTree(projectRef);
  const search=MH.name($id('freeSearch').value), chosen=new Set(free.ids), ctx=freeContext();
  $id('freeList').innerHTML=freeTree.filter(p=>MH.name(p.nom).includes(search)).map(p=>`<div class="catalog-tree-row" style="--depth:${Math.min(7,p.depth)}"><label class="catalog-row">
    <input type="checkbox" value="${p.id}" ${chosen.has(p.id)?'checked':''}><i class="catalog-sprite" style="background-position:-${p.icon%16*24}px -${Math.floor(p.icon/16)*24}px"></i>
    <span>${esc(p.nom)}<small>${p.def} déf. · ${p.pa} PA · ${projectRatio(p,ctx)}${p.tmp?' · Temporaire':''}</small></span></label></div>`).join('') || '<p>Aucun chantier trouvé.</p>';
}
function renderFreeSummary() {
  const projects=freeProjects(), plan=TRAVAUX.plan(projects,freeContext());
  $id('freeCompare').disabled=!projects.length;
  $id('presetForm').querySelector('button').disabled=!projects.length;
  $id('freeSummary').innerHTML=projects.length?`<p class="plan-total">${plan.total} PA <span>· ${plan.defense} déf. · ${fmtRatio(plan)} déf./PA</span></p>
    <p>${projects.length} chantier(s) · ${plan.pa} PA de construction + ${plan.transformations} PA d’atelier.</p>
    <details class="fold"><summary>Chantiers choisis</summary>${projects.map(p=>esc(p.nom)).join(' · ')}</details>
    ${materialDetails(plan)}<p><strong>Reste à rapporter</strong> · ${esc(bagText(plan.missing))}</p>
    ${copyBlock('bbFree',planBB('Sélection libre :build:',projects,plan))}`:'<p class="empty-state">Coche un chantier pour commencer ton essai.</p>';
}
function renderPresets() {
  const list=$id('presetList');list.replaceChildren();
  for (const [key,p] of Object.entries(presets)) {
    const row=document.createElement('div');row.className='plan-actions';
    const load=document.createElement('button');load.className='small-btn';load.textContent=p.name+' · '+p.ids.length+' chantier(s)';
    load.onclick=()=>{free.ids=[...p.ids];persistFree();$id('presetName').value=p.name;renderFreeList();renderFreeSummary();};
    const remove=document.createElement('button');remove.className='small-btn';remove.textContent='Supprimer';remove.setAttribute('aria-label','Supprimer '+p.name);
    remove.onclick=()=>{delete presets[key];document.cookie='jarpen_obj_'+key+'=; Path=/; Max-Age=0; SameSite=Lax';localStorage.setItem('jarpen_objectifs',JSON.stringify(presets));renderPresets();};
    row.append(load,remove);list.append(row);
  }
}
function renderSupplyEditor(id,simulation) {
  const node=$id(id), values=simulation?free.arrivals:(getDayData(currentProfile,currentDay).arrivals || {});
  node.innerHTML=`<p class="field-hint">${simulation?'Indique les objets disponibles dans cet essai.':'Saisis le total encore attendu pour chaque objet. Une hausse de stock constatée au prochain relevé réduit cette estimation.'} Une quantité de 0 retire la ligne.</p>
    <form class="plan-actions"><label class="plan-field">Objet<select name="item">${options(resourceKeys)}</select></label>
    <label class="plan-field">Quantité<input name="count" type="number" min="0" step="1" value="1" required></label>
    <button class="small-btn">Enregistrer</button></form><div class="supply-lines"></div>`;
  const form=node.querySelector('form');
  const select=form.elements.namedItem('item'), count=form.elements.namedItem('count');
  const list=node.querySelector('.supply-lines');
  for(const [k,n] of sortedBag(values)){
    const button=document.createElement('button');button.className='small-btn';button.innerHTML=iconLabel(k)+' × '+n;
    button.onclick=()=>{select.value=k;count.value=n;count.focus();};list.append(button);
  }
  select.onchange=()=>{count.value=values[select.value] ?? 1;};
  form.onsubmit=e=>{
    e.preventDefault();const k=select.value,n=TRAVAUX.qty(count.value),next={...values};
    if(n) next[k]=n;else delete next[k];
    if(simulation){free.arrivals=next;persistFree();renderFreeList();renderFreeSummary();renderSupplyEditor(id,true);}
    else {setDayData(currentProfile,currentDay,{arrivals:next});renderSelectionResume();renderSelectionList();if($id('tab-bilan').classList.contains('active'))renderBilan();renderBank();}
  };
}
function openBank(){if(!currentProfile)return;renderBank();$id('bankDialog').showModal();}
function renderBank(){
  const o=readObservedDay(),inv=inventoryOf(o), stockKnown=Array.isArray(o?.bank)||Boolean(o?.inventory);
  const day=getDayData(currentProfile,currentDay);
  const keys=[...new Set([...Object.keys(inv.good),...Object.keys(inv.broken)])].sort((a,b)=>TRAVAUX.label(a).localeCompare(TRAVAUX.label(b),'fr'));
  $id('bankBody').innerHTML='<p>'+esc(getProfile(currentProfile).name)+' · J'+currentDay+' · '+(stockKnown?'Dernier inventaire relevé':o?.stock?'Ancien relevé partiel':'Inventaire non renseigné')+'</p>'+
    '<details class="fold" open><summary>Apports de matériaux attendus</summary><div id="citySupply"></div></details>'+
    (keys.length?table(['Objet','Utilisable','Cassé'],keys.map(k=>[iconLabel(k),fmt(inv.good[k]||0),fmt(inv.broken[k]||0)])):'<p>'+ (stockKnown?'La banque est vide.':'Actualise MyHordes pour relever la banque.')+'</p>')+
    copyBlock('bbBank',rp('Banque · J'+currentDay,['Disponibles · '+bagText(inv.good),'Cassés · '+bagText(inv.broken),'Encore attendus · '+bagText(day.arrivals)]));
  renderSupplyEditor('citySupply',false);
}
function capturePlan(source) {
  const city=source==='ville', projects=city?selectionBudget().projects.filter(p=>!p.reason):freeProjects();
  if (!projects.length) return;
  const context=city?cityContext():freeContext(),p=TRAVAUX.plan(projects,context);
  comparisons.push({name:(city?'Plan de ville':'Essai libre')+' '+(comparisons.length+1),origin:city?getProfile(currentProfile).name+' · J'+currentDay:'Sélection libre',
    projects:projects.map(b=>b.nom),unit:context.cost,pa:p.pa,total:p.total,transformations:p.transformations,defense:p.defense,ratio:p.ratio,required:p.required,missing:p.missing});
  saveComparisons();openComparator();
}
function saveComparisons(){localStorage.setItem('jarpen_comparaisons',JSON.stringify(comparisons));}
function openComparator(){renderComparator();if(!$id('compareDialog').open)$id('compareDialog').showModal();}
function renderComparator(){
  const node=$id('compareBody');
  if(!comparisons.length){node.innerHTML='<p>Ajoute une sélection depuis le plan de ville ou la sélection libre.</p>';return;}
  const rows=[], lines=[];
  function metric(label,fn){rows.push([esc(label),...comparisons.map(p=>esc(fn(p)))]);}
  metric('Origine',p=>p.origin);metric('Construction (PA)',p=>p.pa);metric('Atelier (PA)',p=>p.transformations);
  metric('PA par transformation',p=>p.unit);metric('Total (PA)',p=>p.total);metric('Défense',p=>p.defense);metric('Défense / PA',p=>fmt(p.ratio));
  const keys=new Set(comparisons.flatMap(p=>[...Object.keys(p.required),...Object.keys(p.missing)]));
  for (const k of [...keys].sort((a,b)=>TRAVAUX.label(a).localeCompare(TRAVAUX.label(b),'fr'))) {
    rows.push([iconLabel(k),...comparisons.map(p=>(p.required[k]||0)+' / '+(p.missing[k]||0))]);
  }
  for(const p of comparisons)lines.push('[collapse='+safeBB(p.name)+']',safeBB(p.origin)+' · '+p.projects.map(safeBB).join(', '),
    p.total+' :pa: dont '+p.transformations+' à l’atelier · '+p.defense+' :def: · '+fmt(p.ratio)+' déf./PA','Recettes · '+bagText(p.required),'À rapporter · '+bagText(p.missing),'[/collapse]');
  node.innerHTML='<p>Chaque colonne garde le stock et les coûts du moment où tu l’as ajoutée. Les quantités indiquent « recette / reste à rapporter ».</p>'+
    table(['Sélection',...comparisons.map(p=>p.name)],rows)+'<div class="compare-names">'+comparisons.map((p,i)=>`<div class="plan-actions"><label class="plan-field">Nom de la sélection<input maxlength="60" data-name="${i}" value="${esc(p.name)}"></label><button class="small-btn" data-remove="${i}">Retirer</button><details class="fold"><summary>${p.projects.length} chantier(s)</summary>${esc(p.projects.join(' · '))}</details></div>`).join('')+'</div>'+copyBlock('bbCompare',rp('Comparatif des chantiers :build:',lines));
  node.querySelectorAll('[data-name]').forEach(input=>input.onchange=()=>{const p=comparisons[Number(input.dataset.name)];p.name=input.value.trim()||p.name;saveComparisons();renderComparator();});
  node.querySelectorAll('[data-remove]').forEach(button=>button.onclick=()=>{comparisons.splice(Number(button.dataset.remove),1);saveComparisons();renderComparator();});
}

const ledgerFields = [['pa','PA de chantier et d’atelier'],['waterUsed','Eau consommée'],['waterMade','Eau produite ou rapportée']];
// Chantiers agissant sur les multiplicateurs de défense, les gardiens ou la veille.
const defenseSupport = new Set(['53','66','67','70','72','97','111','143','157']);
const balanceMetrics = rows => '<dl class="balance-metrics">'+rows.map(([name,value])=>'<div><dt>'+esc(name)+'</dt><dd>'+esc(value)+'</dd></div>').join('')+'</dl>';

function updateBalance(changes) {
  const profile=getProfile(currentProfile);
  profile.bilan={...profile.bilan,...changes};
  save();renderBilan();
}

function ledgerRollup(entries,key,item) {
  const values=entries.map(([,row])=>item?row[key]?.[item]:row[key]).filter(n=>Number.isFinite(n));
  const total=values.reduce((sum,n)=>sum+n,0);
  return {total:values.length?total:null, avg:values.length?total/values.length:null, days:values.length};
}

function renderBilan() {
  const profile=getProfile(currentProfile);
  if (!profile) return;
  const container=$id('tab-bilan');
  const current=getDayData(currentProfile,currentDay), observed=readObservedDay(), state=profile.bilan || {};
  const scope=state.scope || 'all';
  const scopeLabel=scope==='defense'?'Tous les chantiers de défense':presets[scope]?.name || 'Tous les chantiers';
  const selectedIds=new Set(presets[scope]?.ids);
  const all=catalogue().filter(p=>!p.local || p.live);
  const projects=all.filter(p=>scope==='defense'?p.def>0 || defenseSupport.has(p.id):!presets[scope] || selectedIds.has(p.id));
  const left=projects.filter(p=>!p.complete);
  const target=Math.max(currentDay,state.target ?? currentDay+9), days=target-currentDay+1;
  const context=cityContext(), plan=TRAVAUX.plan(left,context);
  const allPA=projects.reduce((sum,p)=>sum+p.fullPA,0);
  const invested=Array.isArray(observed?.chantiers)?left.reduce((sum,p)=>sum+p.fullPA-p.pa,0):null;
  const log=Object.entries(state.ledger || {}).filter(([day])=>Number(day)<=currentDay).sort(([a],[b])=>Number(a)-Number(b));
  const pa=ledgerRollup(log,'pa'), usedWater=ledgerRollup(log,'waterUsed'), madeWater=ledgerRollup(log,'waterMade');
  const sources=state.sources || [];
  const waterSources=[...left.filter(p=>p.waterGain).map(p=>[p.nom,p.waterGain]),...sources.map(s=>[s.name,s.daily*days+s.once])];
  const generated=waterSources.reduce((sum,[,n])=>sum+n,0);
  const remainingRations=plan.missing.water || 0;
  const turrets = all.find(p=>p.id === '42');
  const turboLevel = Math.max(0, (current.chantiers?.tourelles ?? 0)-1);
  const turretWater = turrets?.complete ? ([0,2,4,6,9,12][turboLevel] ?? 12)*days : 0;
  let poolWater = 0;
  if (all.some(p=>p.id==='158' && p.complete)) {
    for (const [first,last,n] of [[1,10,1],[11,20,3],[21,25,6],[26,29,12],[30,Infinity,18]]) {
      poolWater += Math.max(0,Math.min(last,target)-Math.max(first,currentDay)+1)*n;
    }
  }
  const recurringWater=turretWater+poolWater;
  const operatingWater=(state.dailyWater ?? 0)*days + recurringWater;
  const waterNeeded=remainingRations+operatingWater;
  const well=state.wells?.[currentDay] ?? observed?.water;
  const netWater=Math.max(0,waterNeeded-(well ?? 0)-generated);
  const rare=new Set([...Object.keys(plan.required).filter(k=>!TRAVAUX.common.has(k)),...log.flatMap(([,row])=>[...Object.keys(row.found||{}),...Object.keys(row.used||{})])]);
  const rareRows=[...rare].sort((a,b)=>TRAVAUX.label(a).localeCompare(TRAVAUX.label(b),'fr')).map(k=>{
    const found=ledgerRollup(log,'found',k), used=ledgerRollup(log,'used',k);
    const need=plan.required[k]||0, bank=context.bank[k]||0, expected=context.arrivals[k]||0, missing=plan.missing[k]||0;
    return {k,found,used,need,bank,expected,missing};
  });
  const title=safeBB(profile.name)+' · J'+currentDay+' → J'+target+' · '+safeBB(scopeLabel);
  const paRows=[['Total de construction du périmètre',fmt(allPA)+' PA'],['PA dépensés saisis en ville',fmt(pa.total)],
    ['Moyenne des jours saisis',fmt(pa.avg)],['Construction restante',fmt(plan.pa)+' PA'],
    ['Atelier restant',fmt(plan.transformations)+' PA'],['Cible à tenir / jour',fmt(plan.total/days)+' PA']];
  const waterRows=[['Eau au puits',fmt(well)],['Rations en banque',fmt(context.bank.water || 0)],['Rations prévues',fmt(context.arrivals.water || 0)],
    ['Rations requises par les chantiers restants',fmt(plan.required.water || 0)],['Rations encore à fournir',fmt(remainingRations)],
    ['Entretien des chantiers construits',fmt(recurringWater)],['Demande à couvrir depuis le puits',fmt(waterNeeded)],['Production prévue',fmt(generated)],['Production prévue / jour',fmt(generated/days)],
    ['Eau à trouver en plus',fmt(netWater)],['Cible supplémentaire / jour',fmt(netWater/days)],
    ['Eau consommée saisie · moyenne / jour',fmt(usedWater.total)+' · '+fmt(usedWater.avg)],
    ['Eau obtenue saisie · moyenne / jour',fmt(madeWater.total)+' · '+fmt(madeWater.avg)]];
  const currentLogDay=container.querySelector('#logDay')?.value;
  const previousJournal=container.querySelector('#journal')?.open ?? false;
  const optionsScope=[option('all','Tous'),option('defense','Tous défense'),...Object.entries(presets).map(([id,p])=>option(id,p.name))].join('');
  const summary=metrics=>metrics.map(([label,value])=>label+' · '+value);
  container.innerHTML=`
    <section class="card"><h2 class="card-title">Bilan de la ville</h2>
      <form class="plan-actions" id="balanceOptions">
        <label class="plan-field">Chantiers visés<select id="balanceScope">${optionsScope}</select></label>
        ${entry('balanceTarget','Dernier jour visé',target,'number','min="'+currentDay+'" step="1" required')}
        ${entry('balanceWater','Autres besoins en eau par jour',state.dailyWater ?? 0,'number','min="0" step="1" required')}
        <button class="small-btn">Mettre à jour</button>
      </form>
      <p class="field-hint">${left.length} chantier(s) restant(s) sur ${projects.length} · ${days} jour(s), aujourd’hui inclus. Enregistre une liste dans Sélection libre pour créer un objectif personnalisé. Les moyennes constatées portent sur les jours renseignés, pour toute la ville.</p>
      ${!Array.isArray(observed?.builtIds)?'<details class="fold"><summary>Renseigner les chantiers terminés</summary><p class="field-hint">À utiliser pour un profil manuel ou un jour sans relevé de construction.</p><div id="manualBuiltList"></div></details>':''}
    </section>
    <section class="card"><h2 class="card-title"><img src="./pa.gif" alt="" width="17" height="17"> PA</h2>
      ${balanceMetrics(paRows)}
      <p class="field-hint">${pa.days} jour(s) de dépenses saisis. Progression publiée sur les chantiers en cours du périmètre · ${fmt(invested)} points de chantier. Total estimé au tarif de construction connu, atelier futur calculé avec le stock et les outils du jour. Le flux XML avec userkey ne donne pas les PA déjà investis sur les chantiers inachevés.</p>
      ${copyBlock('bbBilanPA',rp('Bilan PA :pa:',[title,...summary(paRows),'Jours renseignés · '+pa.days,'Progression publiée des chantiers en cours · '+fmt(invested)]))}
    </section>
    <section class="card"><h2 class="card-title">Eau</h2>
      ${balanceMetrics(waterRows)}
      <p class="field-hint">Pour couvrir les recettes, prévois le transfert des rations du puits vers la banque. Les chantiers producteurs créditent le puits à leur achèvement. L’entretien retient le niveau actuel des aqua-tourelles et le barème de la piscine déjà construite. Renseigne les autres usages au-dessus et les fournitures externes ci-dessous. Le total est calculé à l’échéance et l’ordre des constructions compte en jeu.${well==null?' Le solde utilise 0 comme stock de puits tant qu’il reste inconnu.':''}</p>
      <details class="fold"><summary>Puits et sources de production</summary>
        <div id="waterControls">
        <form class="plan-actions" id="wellForm">${entry('wellManual','Eau au puits (vide = relevé API)',state.wells?.[currentDay] ?? '','number','min="0" step="1"')}<button class="small-btn">Enregistrer le puits</button></form>
        <form class="plan-actions" id="sourceForm">${entry('waterName','Source d’eau','','text','maxlength="60" required')}
          ${entry('waterDaily','Par jour',0,'number','min="0" step="1" required')}
          ${entry('waterOnce','Ponctuelle',0,'number','min="0" step="1" required')}<button class="small-btn">Ajouter la source</button></form>
          ${waterSources.length?table(['Source de production','Total prévu'],waterSources.map(([name,n])=>[esc(name),fmt(n)])):'<p>Aucune production prévue.</p>'}
          <div class="plan-actions">${sources.map((s,i)=>'<button class="small-btn" data-source="'+i+'">Retirer '+esc(s.name)+'</button>').join('')}</div>
        </div></details>
      ${copyBlock('bbBilanEau',rp('Bilan eau',[title,...summary(waterRows),'[collapse=Sources prévues]',...waterSources.map(([name,n])=>safeBB(name)+' · '+n+'.'),'[/collapse]']))}
    </section>
    <section class="card"><h2 class="card-title">Objets rares et spécifiques</h2>
      <p class="field-hint">Objets de recette en dehors des familles bois, métal courant, tôle et eau. Les apports du jour et le stock réduisent les besoins. Une case vide dans le registre laisse la quantité inconnue. Saisis 0 pour compter une journée sans trouvaille ou dépense.</p>
      ${rareRows.length?table(['Objet','Requis','Banque','Apports','À trouver','Cible / j','Trouvés · moy. / j','Utilisés · moy. / j'],
        rareRows.map(r=>[iconLabel(r.k),fmt(r.need),fmt(r.bank),fmt(r.expected),fmt(r.missing),fmt(r.missing/days),fmt(r.found.total)+' · '+fmt(r.found.avg),fmt(r.used.total)+' · '+fmt(r.used.avg)])):'<p>Aucun objet rare à suivre pour cette sélection.</p>'}
      ${copyBlock('bbBilanRares',rp('Bilan objets rares :build:',[title,...rareRows.map(r=>safeBB(TRAVAUX.label(r.k))+' · requis '+r.need+' · banque '+r.bank+' · apports '+r.expected+' · à trouver '+r.missing+' (cible '+fmt(r.missing/days)+'/j) · trouvés '+fmt(r.found.total)+' (moy. '+fmt(r.found.avg)+'/j) · utilisés '+fmt(r.used.total)+' (moy. '+fmt(r.used.avg)+'/j)')]))}
    </section>
    <details class="card fold" id="journal" ${previousJournal?'open':''}><summary>Registre des jours</summary>
      <p class="field-hint">L’API externe fournit des relevés de ville au moment de l’actualisation. Le flux JSON avec appkey publie aussi l’eau perdue lors de la dernière nuit dans la gazette. Renseigne ici les totaux de chaque jour, y compris les zéros confirmés.</p>
      <div id="ledgerBody"></div>
      ${renderBalanceHistory(profile,log)}
    </details>`;
  $id('balanceScope').value=optionExists($id('balanceScope'),scope)?scope:'all';
  $id('balanceScope').onchange=()=>updateBalance({scope:$id('balanceScope').value,target:TRAVAUX.qty($id('balanceTarget').value),dailyWater:TRAVAUX.qty($id('balanceWater').value)});
  $id('balanceOptions').onsubmit=e=>{e.preventDefault();updateBalance({scope:$id('balanceScope').value,target:TRAVAUX.qty($id('balanceTarget').value),dailyWater:TRAVAUX.qty($id('balanceWater').value)});};
  $id('sourceForm').onsubmit=e=>{
    e.preventDefault();const name=$id('waterName').value.trim(),daily=TRAVAUX.qty($id('waterDaily').value),once=TRAVAUX.qty($id('waterOnce').value);
    if(name&&(daily||once)){updateBalance({sources:[...sources,{name,daily,once}]});$id('waterControls').parentElement.open=true;}
  };
  $id('waterControls').querySelectorAll('[data-source]').forEach(button=>button.onclick=()=>{
    updateBalance({sources:sources.filter((s,i)=>i!==Number(button.dataset.source))});$id('waterControls').parentElement.open=true;
  });
  $id('wellForm').onsubmit=e=>{
    e.preventDefault();const wells={...state.wells};
    if($id('wellManual').value==='')delete wells[currentDay];else wells[currentDay]=TRAVAUX.qty($id('wellManual').value);
    updateBalance({wells});$id('waterControls').parentElement.open=true;
  };
  if ($id('manualBuiltList')) {
    const node=$id('manualBuiltList');
    node.innerHTML='<div class="manual-built">'+all.map(p=>`<label class="checkbox-row"><input type="checkbox" value="${esc(p.id)}" ${p.complete?'checked':''}>${esc(p.nom)}</label>`).join('')+'</div><button class="small-btn" type="button">Enregistrer les chantiers terminés</button>';
    node.querySelector('button').onclick=()=>{
      setDayData(currentProfile,currentDay,{manualBuilt:[...node.querySelectorAll('input:checked')].map(e=>e.value)});
      renderSelectionList();renderSelectionResume();renderBilan();
    };
  }
  renderLedger(Math.min(currentDay,Number(currentLogDay) || currentDay),state);
}
function optionExists(select,value){return [...select.options].some(o=>o.value===value);}
function renderBalanceHistory(profile,log){
  const reported=new Map(log.map(([day,row])=>[Number(day),row]));
  const snapshots=Object.entries(profile.days ?? {}).filter(([day,row])=>Number(day)<=currentDay && row.myhordesObserved);
  const nightWater=new Map(snapshots.filter(([d,row])=>Number(d)>1 && row.myhordesObserved.nightWater != null)
    .map(([d,row])=>[Number(d)-1,row.myhordesObserved.nightWater]));
  const keys=[...new Set([...snapshots.map(([d])=>Number(d)),...reported.keys(),...nightWater.keys()])].sort((a,b)=>b-a);
  if(!keys.length) return '<p class="field-hint">Aucun relevé sauvegardé.</p>';
  const rows=keys.map(d=>{
    const observed=profile.days?.[d]?.myhordesObserved, row=reported.get(d)||{};
    return ['<button type="button" class="small-btn" data-history-day="'+d+'" onclick="renderLedger('+d+',getProfile(currentProfile).bilan || {})">J'+d+'</button>',
      fmt(row.pa),fmt(row.waterUsed),fmt(row.waterMade),fmt(nightWater.get(d)),fmt(observed?.water),observed?.inventory?'Relevée':'—'];
  });
  return table(['Jour','PA saisis','Eau utilisée','Eau obtenue','Eau perdue la nuit (gazette)','Puits API','Banque API'],rows);
}
function renderLedger(day,state) {
  const row=state.ledger?.[day] || {};
  const keys=resourceKeys.filter(k=>!TRAVAUX.common.has(k));
  const node=$id('ledgerBody');
  node.innerHTML=`<form class="plan-actions" id="ledgerTotals">
    ${entry('logDay','Jour à modifier',day,'number','min="1" max="'+currentDay+'" step="1" required')}
    ${ledgerFields.map(([key,label])=>entry('log_'+key,label,row[key] ?? '','number','min="0" step="1"')).join('')}
    <button class="small-btn">Enregistrer les totaux</button></form>
    <form class="plan-actions" id="ledgerObjects"><label class="plan-field">Objet rare<select id="logItem">${options(keys)}</select></label>
    ${entry('logFound','Trouvés','','number','min="0" step="1"')}${entry('logUsed','Utilisés','','number','min="0" step="1"')}
    <button class="small-btn">Enregistrer l’objet</button></form>
    <div class="supply-lines">${[...new Set([...Object.keys(row.found||{}),...Object.keys(row.used||{})])].map(k=>'<button class="small-btn" data-log-item="'+esc(k)+'">'+iconLabel(k)+' · '+fmt(row.found?.[k])+' trouvé(s), '+fmt(row.used?.[k])+' utilisé(s)</button>').join('')}</div>`;
  $id('logDay').onchange=()=>renderLedger(Math.max(1,Math.min(currentDay,TRAVAUX.qty($id('logDay').value))),state);
  const saveLog=next=>{
    updateBalance({ledger:{...state.ledger,[day]:next}});
    renderLedger(day,getProfile(currentProfile).bilan);
  };
  const read=id=>$id(id).value===''?undefined:TRAVAUX.qty($id(id).value);
  $id('ledgerTotals').onsubmit=e=>{
    e.preventDefault();const next={...row};
    for(const [key] of ledgerFields) next[key]=read('log_'+key);
    saveLog(next);
  };
  function loadItem(){
    const key=$id('logItem').value;
    $id('logFound').value=row.found?.[key]??'';
    $id('logUsed').value=row.used?.[key]??'';
  }
  $id('logItem').onchange=loadItem;loadItem();
  node.querySelectorAll('[data-log-item]').forEach(b=>b.onclick=()=>{$id('logItem').value=b.dataset.logItem;loadItem();});
  $id('ledgerObjects').onsubmit=e=>{
    e.preventDefault();const key=$id('logItem').value, next={...row,found:{...row.found},used:{...row.used}};
    for(const [map,id] of [[next.found,'logFound'],[next.used,'logUsed']]){
      const n=read(id);if(n==null)delete map[key];else map[key]=n;
    }
    saveLog(next);
  };
}
