/* Revoir une chute passée du marché : les vrais prix, relus chez Binance, le même moteur, et une poche neuve de 1 000 $ fictifs pour chaque robot.
   La liste des chutes vient de arene-chutes.js. Marche dans la page de l'arène et avec Node. */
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

  /** Une chute, prête à être rejouée. `at` : Map(tour -> {PEPE: bougie}), de `from` à `last`. L'objet rendu se lit comme le direct (arene-prix.js) : s, now, ready, time(). */
  function open(x, ticks, at) {
    const { from, first, last } = span(x), base = A.fresh(ticks); base.from = first; base.all = true;
    for (let t = from; t < first; t += TURN) A.step(base, t, at.get(t) || {});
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
    // Le résultat final, et les repères : chaque achat et chaque vente d'Élève et d'Élève double
    me.go(last); const end = me.end = structuredClone(me.s), seen = new Map();
    for (const id of ['eleve', 'double']) for (const q of end.robots[id].last) for (const [t, kind, g] of [[q.t, 'achat', 0], [q.e, 'vente', q.g]]) { const k = `${t} ${kind}`, m = seen.get(k) ?? { t, kind, gain: 0 }; m.gain += g; seen.set(k, m); }
    me.marks = [...seen.values()].sort((a, b) => a.t - b.t); me.go(first);
    return me;
  }
  const api = { span, ticksOf, part, open, LEAD, WARM };
  if (node) module.exports = api; else root.Revoir = api;
})(typeof window === 'undefined' ? globalThis : window);
