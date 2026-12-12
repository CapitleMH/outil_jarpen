'use strict';

const MH = (() => {
  const keys = {
    grandFosse: ['small_gather', 'grand fosse'],
    murailleEvo: ['item_home_def', 'muraille evolutive'],
    tourelles: ['item_tube', 'aqua tourelles', 'tourelles a eau'],
    lanceGrenade: ['item_boomfruit', 'lance grenades', 'lance grenade'],
    fdd: ['item_meca_parts', 'fixation de defense'],
    ad: ['item_shield', 'ajustement defensif'],
    qc: ['small_strategy', 'quartier circulaire'],
    hf: ['small_city_up', 'habitations fortifiees'],
    spa: ['item_soul_blue_static', 'source purificatrice', 'source purificatrice d ame'],
    manu: ['small_factory', 'manufacture'],
    pu: ['small_urban', 'plan d urbanisme'],
    workshop: ['small_refine', 'atelier'],
    portal: ['small_door_closed', 'portail'],
    reactor: ['small_arma', 'reacteur', 'reacteur nucleaire', 'reacteur sovietique']
  };

  function name(value) {
    return String(typeof value === 'object' && value !== null ? value.fr ?? '' : value ?? '')
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  }
  function icon(value) {
    return String(value ?? '').split(/[?#]/)[0].split('/').pop().replace(/\.[^.]*$/, '').replace(/\.[a-f0-9]{6,}$/i, '');
  }
  function number(value) {
    if (value === undefined || value === null || value === '') return undefined;
    const result = Number(value);
    return Number.isFinite(result) ? result : undefined;
  }
  function flag(value) {
    return value === true || value === 1 || value === '1' || value === 'true';
  }

  const observedTowns = new WeakMap();
  const wallDefense = 30;
  const wallId = '28';

  function wallReading(observed) {
    if (observed?.wall) return observed.wall;
    if (!Array.isArray(observed?.builtIds) && !Array.isArray(observed?.builtNames)) {
      return {built:undefined,defense:0};
    }
    const built = observed.builtIds?.includes(wallId) || observed.builtNames?.includes('muraille') || false;
    return {built,defense:built ? wallDefense : 0};
  }

  function reactorBuilt(observed) {
    return observed?.levels?.reactor !== undefined ? observed.levels.reactor > 0 :
      Boolean(observed?.builtIds?.includes('126') || observed?.builtNames?.some(label => keys.reactor.includes(label)));
  }

  function read(town) {
    if (observedTowns.has(town)) return observedTowns.get(town);
    const xml = town.source === 'MyHordes XML v2';
    const root = town.data?.children ?? {};
    const children = (node, key) => node ? (node.children?.[key] ?? []).map(item => item.attributes) : undefined;
    const cityNode = root.city?.[0];
    const city = xml ? cityNode?.attributes ?? {} : town.city;
    const defense = xml ? children(cityNode, 'defense')?.[0] ?? {} : city.defense ?? {};
    const buildings = xml ? children(cityNode, 'building') : city.buildings;
    const upgrades = xml ? children(root.upgrades?.[0], 'up') : city.upgrades?.list;
    const citizens = xml ? children(root.citizens?.[0], 'citizen') : town.citizens;
    const bank = xml ? children(root.bank?.[0], 'item') : city.bank;
    const estimation = xml
      ? children(root.estimations?.[0], 'e')?.find(row => Number(row.day) === town.days)
      : city.estimations;
    const levels = {};
    let special = {};
    if (Array.isArray(buildings)) {
      const completed = buildings.map(building => ({
        ...building, level: number(building.hasLevels) ??
          number(upgrades?.find(up => String(up.buildingId) === String(building.id))?.level) ?? 0
      }));
      for (const [id, aliases] of Object.entries(keys)) {
        const entry = completed.find(building => aliases.includes(icon(building.img ?? building.icon)) ||
          aliases.includes(name(building['name-fr'] ?? building.name)) ||
          (id === 'spa' && String(building.id) === '157') || (id === 'reactor' && String(building.id) === '126'));
        levels[id] = entry ? 1 + entry.level : 0;
      }
      special = {
        workshop: Math.max(0, levels.workshop - 1), portal: Math.max(0, levels.portal - 1)
      };
      for (const id of Object.keys(special)) delete levels[id];
    }
    const inTown = Array.isArray(citizens) && citizens.every(c => c.out !== undefined && c.out !== null)
      ? citizens.filter(c => !flag(c.dead) && !flag(c.out))
      : undefined;
    const job = citizen => name(typeof citizen.job === 'object' && citizen.job !== null
      ? citizen.job.uid ?? citizen.job.name : citizen.job);
    const technician = citizen => ['tech', 'technician', 'technicien'].includes(job(citizen));
    const residents = Array.isArray(citizens) ? citizens.filter(citizen => !flag(citizen.dead)) : undefined;
    const roster = residents?.filter(c => /^[1-9]\d{0,14}$/.test(String(c.id)) && typeof c.name === 'string').map(c => ({
      id: String(c.id), name: c.name, base: number(c.baseDef),
      hero: flag(c.hero), guardian: ['shield', 'guardian', 'gardien'].includes(job(c))
    }));
    const housing = residents?.length && residents.every(c =>
      number(c.baseDef) !== undefined && c.hero != null && c.job != null)
      ? residents.map(c => ({ base: number(c.baseDef), hero: flag(c.hero),
        guardian: ['shield', 'guardian', 'gardien'].includes(job(c)) }))
      : undefined;
    const bankHas = key => bank?.some(item =>
      (icon(item.img) === 'item_' + key || item.uid === key) && !flag(item.broken) && Number(item.count) > 0);
    const wall = buildings?.find(building => String(building.id) === wallId ||
      ['small_wallimprove','small_wall'].includes(icon(building.img ?? building.icon)) ||
      name(building['name-fr'] ?? building.name) === 'muraille');
    const baseBuildings = number(defense.buildings);
    const buildingUpgrades = number(defense.upgrades);
    const guardianDefense = number(xml ? defense.citizen_guardians : defense.citizenGuardians);
    const defenseBonus = number(defense.bonus);
    const observed = {
      levels, special, buildings, bank, housing, roster,
      wall: Array.isArray(buildings) ? {built:Boolean(wall), defense:wall ? number(wall.def) ?? wallDefense : 0} : undefined,
      builtNames: Array.isArray(buildings) ? buildings.map(building => name(building.name)) : undefined,
      builtIds: Array.isArray(buildings) ? buildings.map(building => String(building.id)) : undefined,
      completedPA: !xml && Array.isArray(buildings) ? Object.fromEntries(buildings
        .filter(building => number(building.paCurrent) !== undefined).map(building => [String(building.id), number(building.paCurrent)])) : undefined,
      chantiers: xml ? undefined : city.chantiers,
      openIds: !xml && Array.isArray(city.chantiers) ? city.chantiers.map(project => String(project.id)) : undefined,
      max: number(estimation?.max), min: number(estimation?.min), maxed: flag(estimation?.maxed),
      total: number(defense.total), overallScale: defenseBonus === undefined ? undefined : 1 - defenseBonus, houses: number(xml ? defense.citizen_homes : defense.citizenHomes),
      build: baseBuildings !== undefined ? baseBuildings + (buildingUpgrades ?? 0) : undefined,
      base: number(defense.base), items: number(defense.items), itemFactor: number(defense.itemsMul),
      souls: number(defense.souls) ?? (!xml && number(defense.total) !== undefined ? 0 : undefined), guardians: guardianDefense === undefined ? undefined : guardianDefense / 5,
      guardianDefense, water: number(city.water), nightWater: xml ? undefined : number(city.news?.water),
      door: city.door == null ? undefined : flag(city.door), devastated: flag(city.devast),
      pAs: {
        nbCitoyens: inTown?.length,
        nbTechs: inTown?.every(c => c.job != null) ? inTown.filter(technician).length : undefined,
        guitare: bankHas('guitar'), des: bankHas('dice'), cartes: bankHas('cards')
      }
    };
    observedTowns.set(town, observed);
    return observed;
  }

  const scale = level => [1, 1.10, 1.11, 1.12, 1.13][level] ?? 1;
  const itemScale = level => [1, 1.5, 2, 2.5, 3][level] ?? 1;
  const worksRatio = level => level === 5 ? .65 : level === 4 ? .75 : 1 - Math.min(.06 * level, .28);
  const constructionPA = (total, already, workshop) => Math.max(0, Math.round(total * worksRatio(workshop)) - already);
  const houseContribution = (total, circular) => Math.floor(total * (circular ? .8 : .4));

  function redSoulPercent(count, purifierLevel) {
    const multiplier = purifierLevel >= 2 ? 2 : 4;
    return 100 + Math.min(20, multiplier * Math.max(0, Math.floor(number(count) ?? 0)));
  }

  function purificationDefense(count, purifierLevel) {
    // The SPA action grants 5, plus 5 at level 1 and another 10 at level 3.
    const perSoul = purifierLevel < 0 ? 0 : purifierLevel === 0 ? 5 : purifierLevel < 3 ? 10 : 20;
    return Math.max(0, Math.floor(number(count) ?? 0)) * perSoul;
  }

  function unallocatedDefense(observed, totalFactor, itemFactor, estimatedSouls) {
    if (observed?.total === undefined) return 0;
    const remainder = Math.round(observed.total / totalFactor) - (observed.base ?? 10) -
      (observed.build ?? 0) - Math.floor((observed.items ?? 0) * itemFactor) -
      (observed.guardianDefense ?? (observed.guardians ?? 0) * 5) - (observed.houses ?? 0);
    // XML does not separate soul defense from the other contributions in the reported total.
    const souls = observed.souls ?? Math.min(estimatedSouls, Math.max(0, remainder));
    return remainder - souls;
  }

  function forecast(p) {
    const upper = p.max;
    const lower = p.min == null ? upper : Math.min(upper, p.min);
    const target = upper - (upper - lower) * Math.max(0, Math.min(1, p.margin));
    const purified = Math.min(p.redSouls, Math.max(0, Math.floor(p.purify)));
    const remainingSouls = p.redSouls - purified;
    const initialPercent = redSoulPercent(p.redSouls, p.currentPurifierLevel);
    const finalPercent = redSoulPercent(remainingSouls, p.purifierLevel);
    const attack = Math.round(target * finalPercent / initialPercent);
    const allowance = Math.min(attack, Math.max(0, Math.floor(p.allowance)));
    const net = attack - allowance;

    if (p.devastated) return {attack, net, allowance, purified, remainingSouls, required:null, displayedTarget:null};
    if (net === 0) return {attack, net, allowance, purified, remainingSouls, required:0, displayedTarget:0};

    const rawBeforeVote = p.base + p.buildings + p.items + p.guards + p.houses + p.other + p.souls;
    const rawAtAttack = rawBeforeVote + p.voteGain - p.reactorLoss;
    const attackScale = Math.round(p.scale * 100);
    const beforeVoteScale = Math.round(p.beforeVoteScale * 100);
    // Invert MyHordes' rounding, keeping the planned vote and losses out of the displayed target.
    const extraRaw = Math.ceil((net * 100 - 50 - rawAtAttack * attackScale) / attackScale);
    const required = Math.max(0, extraRaw);
    const displayedTarget = Math.round(Math.max(0, rawBeforeVote + extraRaw) * beforeVoteScale / 100);
    return { attack, net, allowance, purified, remainingSouls, required, displayedTarget };
  }

  return { read, name, icon, number, flag, scale, itemScale, constructionPA, houseContribution, wallDefense, wallReading, reactorBuilt, redSoulPercent, purificationDefense, unallocatedDefense, forecast };
})();
