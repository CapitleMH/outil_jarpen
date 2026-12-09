'use strict';

const TRAVAUX = (() => {
  const clean = value => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const items = new Map(), byId = new Map(), byName = new Map(), byIcon = new Map();
  for (const [key, id, label, sprite, icon] of OBJETS_MH) {
    items.set(key, {key, label, sprite});
    byId.set(String(id), key);
    byName.set(clean(label), key);
    if (!byIcon.has(icon)) byIcon.set(icon, key);
  }
  const legacy = {ferraille:'metal', structure:'metal_beam', planche:'wood2', poutre:'wood_beam',
    tole:'plate_raw', pve:'meca_parts', beton:'concrete_wall', explo:'explo', rustine:'rustine', detona:'deto'};
  const common = new Set(['water','wood_bad','wood_log','wood2','wood_beam','metal_bad','metal','metal_beam','plate_raw','plate']);
  function qty(value) {
    const n = Number(value);
    return Number.isFinite(n) ? Math.min(Number.MAX_SAFE_INTEGER, Math.max(0, Math.floor(n))) : 0;
  }
  const add = (bag, key, n) => { if (n > 0) bag[key] = (bag[key] || 0) + n; };
  function identify(item) {
    const uid = String(item?.uuid ?? item?.uid ?? '').replace(/_#00$/, '');
    const name = item?.['name-fr'] || item?.name?.fr || item?.name;
    const icon = MH.icon(item?.img).replace(/^item_/, '');
    const id = byId.get(String(item?.id));
    const named = byName.get(clean(name));
    if (item?.uuid && items.has(uid)) return uid;
    // Some distinct inventory entries share a translated name or icon.
    if (id && (!named || clean(items.get(id).label) === clean(name))) return id;
    return (items.has(uid) && uid) || named || id || byIcon.get(icon) ||
      'autre ' + (String(name?.fr ?? name ?? uid).trim() || 'objet');
  }
  function stock(rows) {
    const good = {}, broken = {};
    for (const row of rows ?? []) add(MH.flag(row.broken) ? broken : good, identify(row), qty(row.count));
    return {good, broken};
  }
  function needs(rows) {
    const result = {};
    for (const row of rows ?? []) if (row.rsc) add(result, identify(row.rsc), qty(row.amount));
    return result;
  }
  function fromLegacy(values = {}) {
    const result = {};
    for (const [key, uid] of Object.entries(legacy)) add(result, uid, qty(values[key]));
    return result;
  }
  const label = key => items.get(key)?.label ?? key.replace(/^autre /, '');
  // Reserve finished materials across the entire selection before dismantling any surplus.
  function allocate(required, bank = {}, arrivals = {}, cost = 3) {
    const available = {}, direct = {}, missing = {}, usedBank = {}, usedArrivals = {}, recipes = {};
    for (const key of new Set([...Object.keys(bank), ...Object.keys(arrivals)])) {
      available[key] = qty(bank[key]) + qty(arrivals[key]);
    }
    function take(key, requested) {
      const n = Math.min(requested, available[key] || 0);
      if (!n) return 0;
      available[key] -= n;
      const actual = Math.min(n, qty(bank[key]) - (usedBank[key] || 0));
      add(usedBank, key, actual);
      add(usedArrivals, key, n - actual);
      return n;
    }
    const gaps = {};
    for (const [key, n] of Object.entries(required)) {
      direct[key] = take(key, n);
      add(gaps, key, n - direct[key]);
    }
    function craft(from, to, n) { add(recipes, from + '>' + to, n); }
    function family(raws, middle, high) {
      let mid = gaps[middle] || 0;
      if (high) {
        const reverse = take(high, mid);
        craft(high, middle, reverse);
        mid -= reverse;
        const upper = gaps[high] || 0;
        craft(middle, high, upper);
        mid += upper - take(middle, upper);
        delete gaps[high];
      }
      for (const raw of raws) {
        const have = take(raw, mid);
        craft(raw, middle, have);
        mid -= have;
      }
      craft(raws[0], middle, mid);
      add(missing, raws[0], mid);
      delete gaps[middle];
    }
    family(['wood_bad','wood_log'], 'wood2', 'wood_beam');
    family(['metal_bad'], 'metal', 'metal_beam');
    family(['plate_raw'], 'plate');
    for (const [key, n] of Object.entries(gaps)) add(missing, key, n);
    const operations = Object.values(recipes).reduce((a,b) => a+b, 0);
    return {required, direct, usedBank, usedArrivals, missing, recipes, operations, transformations:operations * cost};
  }
  function plan(projects, context, reservationsNeeded = false) {
    const required = {}, reservations = {};
    let pa = 0, defense = 0, waterGain = 0, previous = 0;
    for (const p of projects) {
      pa += p.pa; defense += p.def; waterGain += p.waterGain || 0;
      for (const [key, n] of Object.entries(p.needs)) add(required, key, n);
      if (reservationsNeeded) {
        const {transformations} = allocate(required, context.bank, context.arrivals, context.cost);
        reservations[clean(p.nom)] = p.pa + transformations - previous;
        previous = transformations;
      }
    }
    const materials = allocate(required, context.bank, context.arrivals, context.cost);
    const total = pa + materials.transformations;
    return {...materials, pa, defense, total, ratio: total ? defense / total : null, waterGain, reservations};
  }
  function arrivalsAfterRefresh(arrivals, before, after) {
    if (!before || !after) return arrivals;
    const next = {};
    for (const [key, n] of Object.entries(arrivals ?? {})) {
      add(next, key, Math.max(0, n - Math.max(0, (after[key] || 0) - (before[key] || 0))));
    }
    return next;
  }
  return {clean, items, label, common, qty, stock, needs, fromLegacy, allocate, plan, arrivalsAfterRefresh};
})();
