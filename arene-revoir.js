/* Revoir une chute passée du marché : les vrais prix de Binance, le même moteur, et une poche neuve de 1 000 $ fictifs pour chaque robot.
   La liste des chutes est dans arene-chutes.js, et les prix de chacune dans un petit fichier de chutes/ (écrits par chutes.js). Marche dans la page de l'arène et avec Node. */
(function (root) {
  'use strict';
  const node = typeof module === 'object' && module.exports, A = node ? require('./arene.js') : root.Arene, { TURN, MIN, HOUR } = A;
  const LEAD = HOUR, WARM = 25 * HOUR, AFTER = 2 * TURN;               // la course part une heure avant le premier achat, après 24 heures pleines d'observation, et s'arrête 10 minutes après la dernière revente
  const span = (x) => { const first = Math.floor((x.a - LEAD) / TURN) * TURN; return { from: first - WARM, first, last: Math.ceil(x.b / TURN) * TURN + AFTER }; };

  /** Les cryptos et leurs crans de prix au moment de cette chute. */
  const ticksOf = (x, past) => (x.when === 'depuis' ? { ...past.ticks, ...past.later } : past.ticks);

  /** La bougie de 5 minutes, à la part `f` (0 à 1) de sa durée : on passe par ses quatre vrais prix. Entre eux, le chemin est inventé, et l'ordre du haut et du bas n'est pas connu. */
  function part(b, f) {
    const [o, h, l, c, v] = b, way = c >= o ? [o, l, h, c] : [o, h, l, c], k = Math.min(2, Math.floor(f * 3)), p = way[k] + (way[k + 1] - way[k]) * (f * 3 - k), seen = [...way.slice(0, k + 1), p];
    return f >= 1 ? b : [o, Math.max(...seen), Math.min(...seen), p, Math.round(v * f)];
  }

  // Un fichier par chute, 40 fois plus léger que de tout relire chez Binance : ce que les robots ont en mémoire deux tours avant le départ, puis chaque bougie. Les prix y sont des nombres de crans.
  const nameOf = (x, folder = 'chutes') => `${folder}/${new Date(x.a).toISOString().slice(0, 16).replace(/[:T]/g, '-')}.json`;
  const price = (n, tick) => +(n * tick).toPrecision(12), apart = (l) => l.map((n, i) => (i ? n - l[i - 1] : n)), whole = (l) => { let z = 0; return l.map((n) => (z += n)); };
  /** Ce que les robots ont en mémoire deux tours avant le départ, après 24 heures pleines d'observation. `at` : Map(tour -> {PEPE: bougie}), depuis `from`. */
  function remember(x, ticks, at) { const { from, first } = span(x), s = A.fresh(ticks); s.from = first; for (let t = from; t < first - TURN; t += TURN) A.step(s, t, at.get(t) || {}); return s; }
  /** `s` : le compte arrêté deux tours avant le départ ; `at` : les bougies depuis. Rend {PEPE: [clôtures, volumes, clôtures d'heure, volumes d'heure, retard en tours, bougies, en direct ?]}, avec `null` pour une bougie absente. */
  function pack(s, ticks, at, first, last) {
    const out = {}, n = (p, c) => Math.round(p / ticks[c]);
    for (const c in ticks) {
      const m = s.m[c] ?? { c: [], v: [], hc: [], hv: [] }, bars = []; let old = 0;
      for (let t = first - TURN; t < last; t += TURN) { const b = at.get(t)?.[c]; if (!b) { bars.push(null); continue; } const p = n(b[3], c); bars.push(p - old, n(b[0], c) - p, n(b[1], c) - p, n(b[2], c) - p, b[4]); old = p; }
      if (m.c.length || bars.some((z) => z !== null)) out[c] = [apart(m.c.map((p) => n(p, c))), m.v, apart(m.hc.map((p) => n(p, c))), m.hv, m.at === undefined ? null : (s.t - m.at) / TURN, bars, m.live ? 1 : 0];
    }
    return out;
  }
  /** Le contraire de `pack` : la mémoire des robots, et les bougies. */
  function unpack(data, ticks, first, last) {
    const s = A.fresh(ticks), at = new Map(); s.t = first - 2 * TURN; for (let t = first - TURN; t < last; t += TURN) at.set(t, {});
    for (const c in data) {
      const [cl, v, hc, hv, late, bars, live] = data[c], q = ticks[c]; let t = first - TURN, p = 0;
      if (late !== null) s.m[c] = { c: whole(cl).map((n) => price(n, q)), v: [...v], hc: whole(hc).map((n) => price(n, q)), hv: [...hv], at: s.t - late * TURN, live: !!live };
      for (let i = 0; t < last; t += TURN) { if (bars[i] === null) { i++; continue; } p += bars[i]; at.get(t)[c] = [price(p + bars[i + 1], q), price(p + bars[i + 2], q), price(p + bars[i + 3], q), price(p, q), bars[i + 4]]; i += 5; }
    }
    return { s, at };
  }

  /** Une chute, prête à être rejouée. `s` : la mémoire des robots deux tours avant le départ ; `at` : Map(tour -> {PEPE: bougie}). L'objet rendu se lit comme le direct (arene-prix.js) : s, now, ready, time(). */
  function open(x, { s, at }, who = ['eleve', 'double']) {
    const { first, last } = span(x), base = s; base.from = first; base.all = true;
    A.step(base, first - TURN, at.get(first - TURN) || {});                                   // ce tour-là finit au départ : les robots font leurs premiers choix
    const me = { x, first, last, ready: true, s: null, now: {}, t: first, on: true, speed: 4, time: () => me.t, progress: 1, marks: [] };
    const start = () => { me.s = structuredClone(base); };
    /** Se place à l'instant `t` : tous les tours finis sont joués, celui en cours est partiel. */
    me.go = (t) => {
      me.t = Math.max(first, Math.min(last, t)); const turn = Math.floor(me.t / TURN) * TURN;
      if (!me.s || me.s.t > turn - TURN) start();
      for (let n = me.s.t + TURN; n < turn; n += TURN) A.step(me.s, n, at.get(n) || {});
      const bars = at.get(turn) || {}, f = (me.t - turn) / TURN; me.now = {}; for (const c in bars) me.now[c] = { t: turn, b: part(bars[c], f) };
    };
    /** Avance de `ms` millisecondes à l'écran. `speed` : minutes de marché par seconde. */
    me.tick = (ms) => { if (!me.on) return; me.go(me.t + ms / 1000 * me.speed * MIN); if (me.t >= last) me.on = false; };
    // Le résultat final, et les repères : chaque achat et chaque vente de `who`
    me.go(last); const end = me.end = structuredClone(me.s), seen = new Map();
    for (const id of who) for (const q of end.robots[id].last) for (const [t, kind, g] of [[q.t, 'achat', 0], [q.e, 'vente', q.g]]) { const k = `${t} ${kind}`, m = seen.get(k) ?? { t, kind, gain: 0 }; m.gain += g; seen.set(k, m); }
    me.marks = [...seen.values()].sort((a, b) => a.t - b.t); me.go(first);
    return me;
  }
  const api = { span, ticksOf, nameOf, remember, pack, unpack, part, open, LEAD, WARM };
  if (node) module.exports = api; else root.Revoir = api;
})(typeof window === 'undefined' ? globalThis : window);
