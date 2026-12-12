'use strict';

const MAISONS = (() => {
  const niveaux = ['Lit de camp', 'Tente', 'Taudis', 'Baraque', 'Maison', 'Maison clôturée', 'Abri fortifié', 'Bunker', 'Château'];
  const extensions = {
    defense: { label: 'Renforts', max: 10 },
    fence: { label: 'Clôture', max: 1 },
    alarm: { label: 'Alarme rudimentaire', max: 1 },
    chest: { label: 'Rangements', max: 13 },
    curtain: { label: 'Gros rideau', max: 1 },
    kitchen: { label: 'Cuisine', max: 4 },
    lab: { label: 'Cave-laboratoire', max: 4 },
    rest: { label: 'Coin sieste', max: 3 },
    lock: { label: 'Verrou', max: 1 }
  };
  const labels = { level: 'Niveau de la maison', ...Object.fromEntries(
    Object.entries(extensions).map(([id, field]) => [id, field.label])
  )};
  const cookie = 'jarpen_maisons';
  const maxAge = 30 * 24 * 3600;

  function value(input, max) {
    if (input === '' || input == null) return null;
    const number = Number(input);
    return Number.isInteger(number) ? Math.min(max, Math.max(0, number)) : null;
  }

  function defenseFromExtensions(home) {
    const n = home.extensions?.defense ?? 0;
    return n + Math.max(0, n - 6) + (home.extensions?.fence === 1 ? 3 : 0);
  }

  function actions(home, plans) {
    return Object.entries(labels).map(([kind, label]) => {
      const current = kind === 'level' ? home.level : home.extensions?.[kind];
      const max = kind === 'level' ? niveaux.length - 1 : extensions[kind].max;
      let reason = '';
      if (home.done?.includes(kind)) reason = 'déjà fait aujourd’hui';
      else if (plans.some(plan => plan.id === home.id && plan.kind === kind)) reason = 'déjà prévu';
      else if (kind !== 'level' && !home.hero) reason = 'réservé aux héros';
      else if (current == null) reason = 'niveau à renseigner';
      else if (current >= max) reason = 'niveau maximal';
      return { kind, label, current, max, reason, target: reason ? undefined : current + 1 };
    });
  }

  function reconcile(citizens, current, prior, levels) {
    if (!Array.isArray(citizens)) return current;
    const sameDay = new Map((current ?? []).map(home => [home.id, home]));
    const earlier = new Map((prior ?? []).map(home => [home.id, home]));
    return citizens.map(citizen => {
      const today = sameDay.get(citizen.id);
      const old = today ?? earlier.get(citizen.id);
      const index = levels.indexOf(citizen.base);
      const apiLevel = index < 0 ? null : index;
      const changed = apiLevel !== null && old?.apiLevel != null && apiLevel !== old.apiLevel;
      const done = changed && today?.apiLevel != null && apiLevel > today.apiLevel;
      return {
        ...citizen, apiLevel,
        level: changed || old?.level == null ? apiLevel : old.level,
        extensions: old?.extensions ?? {},
        done: done ? [...new Set([...(today.done ?? []), 'level'])] : today?.done ?? []
      };
    });
  }

  function write(profile, day, homes, plans) {
    // The full history stays in the city profile. The cookie holds the last edited day.
    const rows = homes.map(home => [
      home.id, home.level, ...Object.keys(extensions).map(key => home.extensions?.[key] ?? null),
      Object.keys(labels).reduce((bits, key, index) => bits + (home.done?.includes(key) ? 2 ** index : 0), 0)
    ]);
    const compactPlans = plans.map(plan => [plan.id, plan.kind, plan.from, plan.to, plan.ap ?? null]);
    const compact = table => table.map(row => row.map(value => value ?? '').join('~')).join('!');
    const content = encodeURIComponent(JSON.stringify([profile, day, compact(rows), compact(compactPlans)]));
    if (content.length > 3700) return false;
    document.cookie = `${cookie}=${content}; Path=/; Max-Age=${maxAge}; SameSite=Strict${location.protocol === 'https:' ? '; Secure' : ''}`;
    return document.cookie.split('; ').includes(cookie + '=' + content);
  }

  function recover(profile, day, homes) {
    const raw = document.cookie.split('; ').find(part => part.startsWith(cookie + '='));
    if (!raw) return null;
    try {
      const [savedProfile, savedDay, rows, plans] = JSON.parse(decodeURIComponent(raw.slice(cookie.length + 1)));
      if (savedProfile !== profile || savedDay !== day || typeof rows !== 'string' || typeof plans !== 'string') return null;
      const unpack = content => content ? content.split('!').map(row => row.split('~')) : [];
      const byId = new Map(unpack(rows).map(row => [row[0], row]));
      return {
        homes: homes.map(home => {
          const row = byId.get(home.id);
          if (!row) return home;
          return {
            ...home, level: value(row[1], niveaux.length - 1),
            extensions: Object.fromEntries(Object.entries(extensions).map(([key, field], i) => [key, value(row[i + 2], field.max)])),
            done: Object.keys(labels).filter((_, i) => Number(row.at(-1)) & (1 << i))
          };
        }),
        plans: unpack(plans).map(([id, kind, from, to, ap]) => ({ id, kind, from: Number(from), to: Number(to), ap: value(ap, 999) }))
      };
    } catch { return null; }
  }

  return { niveaux, extensions, labels, value, defenseFromExtensions, actions, reconcile, write, recover };
})();
