/* L'arène : des robots rapides s'affrontent sur toutes les cryptos de Binance. Argent fictif.
   Un tour toutes les 5 minutes, à la fin de chaque bougie. Ni réseau ni horloge ici : mêmes prix, mêmes décisions, sur tous les appareils.
   Règles des cinq premiers fixées le 28 décembre 2026, avant d'avoir vu un seul résultat. Ils revendent tous de la même façon : seul leur choix change.
   Élève a appris le sien et a sa propre revente : arene-eleve.js. Élève double a les mêmes leçons, mais fait deux achats par tour et en tient dix. */
(function (root) {
  'use strict';
  const ELEVE = typeof module === 'object' && module.exports ? require('./arene-eleve.js') : root.Eleve;
  const MIN = 60000, TURN = 5 * MIN, HOUR = 60 * MIN;
  const RULE = Object.freeze({
    start: 1000, part: 0.10, slots: 5, per: 1, least: 10,   // chaque robot : 1 000 $, 10 % de sa poche par achat, 5 achats à la fois, un seul achat par tour
    goal: 0.06, stop: 0.03, hold: 60,                    // revente : +6 %, -3 %, ou une heure après
    lend: 1, rate: 0,                                    // combien de fois sa poche il peut engager, et ce que l'emprunt coûte à chaque ordre : ici, personne n'emprunte
    fee: 0.0010, slip: 0.0010,                           // à chaque ordre : frais de Binance et prix un peu moins bon, plus un demi-cran de prix
    again: 3 * HOUR,                                     // un robot ne rachète pas la même crypto avant 3 heures
    traded: 300000,                                      // seulement les cryptos qui ont échangé plus de 300 000 $ en 24 heures
    ko: 100,                                             // sous 100 $, un robot est éliminé
    opened: Date.UTC(2026, 11, 27, 22),                  // départ : 27 décembre 2026, 22 h UTC
  });
  /** `pick` : la note d'une crypto pour ce robot, ou null si elle ne l'intéresse pas ; il achète la mieux notée. `choose` : un choix qui demande de tout regarder.
      Un robot peut avoir sa propre revente (`goal`, `stop`, `hold`), son nombre d'achats à la fois et par tour (`slots`, `per`), et entrer plus tard (`since`). */
  const taught = ({ hour, five } = ELEVE.RULE) => ({ goal: Infinity, stop: ELEVE.RULE.stop, hold: ELEVE.RULE.hold, hour, five, choose: (all) => ELEVE.choose(all, RULE.traded, { hour, five }) });      // ceux qui ont les leçons d'Élève : `hour` et `five`, la chute du marché qu'ils attendent
  const SURE = { from: 1, slots: 5, gap: 5, part: 0.10, goal: Infinity, stop: ELEVE.RULE.stop, hold: ELEVE.RULE.hold, day: 2e6, half: 3e-4, spread: 2e-4 };      // les achats sûrs de Fougue, entre les chutes
  const ROBOTS = [
    { id: 'radar', name: 'Radar', how: 'Achète quand le volume explose, avant que le prix bouge.', pick: (f) => (f.x15 >= 10 && Math.abs(f.r60) <= 0.015 ? f.x15 : null) },
    { id: 'fusee', name: 'Fusée', how: 'Achète quand le volume explose et que le prix monte.', pick: (f) => (f.x60 >= 5 && f.r60 >= 0.03 && f.r60 <= 0.15 && f.r5 >= 0 ? f.x60 : null) },
    { id: 'plongeur', name: 'Plongeur', how: 'Achète la crypto qui plonge alors que les autres tiennent.', pick: (f, market) => (f.r60 <= -0.05 && market > -0.015 ? -f.r60 : null) },
    { id: 'surfeur', name: 'Surfeur', how: 'Achète les plus fortes hausses du jour, si elles montent encore.', pick: (f) => (f.r24 >= 0.15 && f.r60 >= 0.02 && f.r5 >= 0 ? f.r24 : null) },
    { id: 'de', name: 'Dé', how: 'Achète au hasard, au même moment que Fusée.', choose({ now, names, free, out }) {
      const l = out.fusee ? names.filter((c) => free(c) && c !== out.fusee) : [];
      return l.length ? l[Math.floor(chance(now) * l.length)] : null;
    } },
    { id: 'eleve', name: 'Élève', how: 'Attend une chute de tout le marché, puis achète la crypto que ses leçons préfèrent.', since: Date.UTC(2026, 11, 28, 22), ...taught() },
    { id: 'double', name: 'Élève double', how: 'Comme Élève, mais achète ses deux cryptos préférées à la fois.', since: Date.UTC(2026, 11, 29, 12), ...taught(), slots: 10, per: 2 },
    // Le seul que la page montre (bot.html). Le propriétaire le veut actif, en direct : reports/memecoins/arene/eleve/rythme.md
    // Le premier soir : de gros achats dès 2 % de chute, et des petits (`small`) sans arrêt : `stake` dollars chacun, vendus dès `goal` de gain net, au stop, ou après `hold` minutes ; `gap` minutes entre deux.
    // `then` : sa règle a changé à cette date, dans le même compte ; un achat garde la revente du jour où il a été fait. Le propriétaire veut de vrais bénéfices, avec du risque : reports/memecoins/arene/eleve/plus-fort.md
    // Dans les fortes chutes, à partir de 3 %, il mise le double de sa poche, dont la moitié empruntée (`lend`) : cinq achats par tour, quinze au plus. Intérêts : 0,002 % par heure (`rate`, sur l'achat et la vente).
    // Un krach se compte sévèrement (`hard`) : un stop est servi à mi-chemin entre son prix et le plus bas de la bougie ; et si ce qui reste vaut moins de 5 % de ce qu'il tient, la plateforme vend tout.
    // Entre les chutes, un achat sûr : seulement quand ses leçons dépassent leur niveau « sûr » (`from`).
    { id: 'fougue', name: 'Fougue', how: 'Achète fort quand le marché chute, et quand ses leçons sont sûres d\'une crypto. Revend une heure après.', since: Date.UTC(2026, 11, 29, 14, 10), ...taught({ hour: -0.02, five: -0.008 }), slots: 10, per: 2,
      small: { slots: 5, gap: 10, stake: 10, goal: 0.01, stop: 0.05, hold: 720, day: 2e6, half: 3e-4, spread: 2e-4 },
      then: [{ at: Date.UTC(2026, 11, 30, 1, 0), ...taught({ hour: -0.03, five: -0.01 }), per: 5, slots: 15, part: 2 / 15, lend: 2, rate: 0.00001, hard: true,
        small: SURE },
      // Le même jour, il l'a voulu plus actif, quitte à gagner moins : il tente aussi les cryptos dont il est moins sûr, avec 3 % de sa poche au lieu de 10 (`less`), au niveau que sa leçon a calculé pour ces essais. Un achat sûr passe avant.
      { at: Date.UTC(2026, 11, 30, 11, 30), small: { ...SURE, less: 0.03 } }] },
  ];
  /** Ce qui a changé dans ce programme : un numéro toujours plus grand, et le moment à partir duquel les comptes en dépendent. Un compte avancé plus loin sans le savoir est refait ; une page ouverte avant se recharge. */
  const CHANGES = [{ id: ELEVE.LAST, at: ELEVE.LAST }, { id: Date.UTC(2026, 11, 29, 16, 31), at: ROBOTS.at(-1).since }, { id: Date.UTC(2026, 11, 29, 23, 30), at: ROBOTS.at(-1).then[0].at }, { id: Date.UTC(2026, 11, 30, 10, 45), at: ROBOTS.at(-1).then[1].at }], NEWS = Math.max(...CHANGES.map((x) => x.id));
  const sum = (a, n = a.length) => { let s = 0; for (let i = a.length - n; i < a.length; i++) s += a[i]; return s; };
  const median = (a) => { if (!a.length) return 0; const b = [...a].sort((x, y) => x - y), m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; };
  /** Un nombre au hasard entre 0 et 1, toujours le même pour le même tour. */
  const chance = (t) => { let x = Math.imul((t / TURN) | 0, 0x9E3779B1) >>> 0; x = Math.imul(x ^ (x >>> 16), 0x21F0AAAD) >>> 0; x = Math.imul(x ^ (x >>> 15), 0x735A2D97) >>> 0; return ((x ^ (x >>> 15)) >>> 0) / 4294967296; };

  /** Les règles de ce robot à cet instant : celles de tous, sauf ce qu'il a en propre, et ce qui a changé depuis (`then`). */
  const own = (r, t) => Object.assign({ ...RULE, ...r }, ...(r.then ?? []).filter((x) => t >= x.at));
  const pocket = () => ({ cash: RULE.start, open: [], wanted: null, n: 0, wins: 0, ends: { objectif: 0, stop: 0, heure: 0, retrait: 0 }, last: [], ko: null });
  /** `ticks` : {PEPE: cran de prix}. `m` : ce que le robot retient de chaque crypto : 13 prix et 12 volumes de 5 minutes, 24 prix et 24 volumes d'une heure. */
  const fresh = (ticks) => join({ v: 1, from: RULE.opened, t: null, ticks: { ...ticks }, m: {}, robots: {}, curve: [] });
  /** Ce robot est-il déjà entré ? `s.all` : tous jouent, pour revoir une chute d'avant leur arrivée (arene-revoir.js). */
  const entered = (s, since, now) => s.all || now >= (since ?? 0);
  /** Une poche pour chaque robot qui n'en a pas encore : un nouveau venu dans un compte déjà ouvert. */
  const join = (s) => { for (const { id } of ROBOTS) s.robots[id] ??= pocket(); return s; };
  /** Un compte avancé sans un robot après l'entrée de celui-ci a manqué ses achats : on ne peut plus s'en servir. À vérifier avant `join`. */
  const fits = (s) => ROBOTS.every(({ id, since }) => s.robots[id] || s.t + TURN < (since ?? s.from)) && CHANGES.every(({ id, at }) => s.t + TURN < at || s.lesson >= id) && ELEVE.knows(s.t + 2 * TURN);      // même chose pour une leçon du mois qu'il ne connaissait pas, ou qu'on n'a plus

  /** Ce que coûte un ordre. Un petit achat ne touche que des cryptos très échangées : l'écart de prix y est mesuré, bien plus fin (reports/memecoins/arene/eleve/rythme.md). */
  const costOf = (s, c, price, spread) => RULE.fee + (spread ? Math.max(spread, (s.ticks[c] ?? 0) / price / 2) : RULE.slip + (s.ticks[c] ?? 0) / price / 2);
  const worth = (s, p, price) => p.u * price * (1 - costOf(s, p.c, price, p.s) - (p.i ?? 0));      // `i` : l'intérêt d'un achat fait avec de l'argent emprunté
  const held = (r) => r.open.reduce((n, p) => n + !p.s, 0);                    // ses gros achats en cours, sans les petits
  const engaged = (r) => r.open.reduce((z, p) => z + p.k, 0);
  /** Les achats décidés, dans l'ordre : `wanted`, puis `more` pour un robot qui en fait plusieurs par tour, puis le petit achat, `tiny`. */
  const wants = (r) => [...(r.wanted ? [r.wanted] : []), ...(r.more ?? []), ...(r.tiny ? [r.tiny] : [])];
  const lastOf = (s, c) => s.m[c]?.c.at(-1);
  const valueOf = (s, r, price = (c) => lastOf(s, c)) => r.cash + r.open.reduce((z, p) => z + worth(s, p, price(p.c) ?? p.p) - p.k, 0);

  /** Ce qu'on sait d'une crypto à la fin du tour. null : cotée depuis moins de 24 heures, ou trop peu échangée. */
  function facts(m) {
    if (!m || m.c.length < 13 || m.hv.length < 24 || !m.live) return null;
    const day = sum(m.hv), p = m.c[12];
    if (day < RULE.traded) return null;
    return { r5: p / m.c[11] - 1, r60: p / m.c[0] - 1, r24: p / m.hc[0] - 1, x15: sum(m.v, 3) / (day / 96), x60: sum(m.v) / (day / 24), day };
  }

  function sell(s, r, p, t, price, why) {
    const g = worth(s, p, price) - p.k;
    r.open = r.open.filter((x) => x !== p); r.cash += g; r.n++; if (g > 0) r.wins++; r.ends[why] = (r.ends[why] ?? 0) + 1;
    r.last.push({ c: p.c, t: p.t, p: p.p, e: t, q: price, g, r: g / p.k, w: why, f: p.f, ...(p.s ? { s: 1 } : {}), ...(p.y ? { y: 1 } : {}) }); if (r.last.length > 130) r.last.shift();       // plus d'une journée : cinq à la fois, une heure au plus chacune
  }
  /** Achats décidés au tour d'avant, puis stops, puis objectifs. `done` : la bougie est finie. Sinon, seul ce qui est déjà certain : un objectif touché peut encore être suivi d'un stop. */
  function act(s, t, bars, done) {
    for (const robot of ROBOTS) {
      const r = s.robots[robot.id], { small, part, lend, rate } = own(robot, t);
      for (const w of wants(r)) if (bars[w.c]) {
        const price = bars[w.c][0], tiny = w === r.tiny ? small.spread : 0, k = Math.min(tiny ? small.stake ?? (w.y ? small.less : small.part) * r.cash : part * r.cash, lend * r.cash - engaged(r)), i = tiny ? 0 : rate;
        if (k >= RULE.least) r.open.push({ c: w.c, t, p: price, k, u: k / (price * (1 + costOf(s, w.c, price, tiny) + i)), f: w.f, ...(tiny ? { s: tiny } : {}), ...(w.y ? { y: 1 } : {}), ...(i ? { i } : {}) });      // `y` : un essai, dont il est moins sûr
      }
      if (r.tiny && (done || bars[r.tiny.c])) r.tiny = null;
      if (r.wanted && (done || bars[r.wanted.c])) r.wanted = null;
      if (r.more?.length) r.more = done ? [] : r.more.filter((w) => !bars[w.c]);
      if (done && lend > 1 && r.open.length) {                              // il a emprunté : la plateforme peut tout vendre, au pire prix de la bougie
        const low = (p) => bars[p.c]?.[2] ?? lastOf(s, p.c) ?? p.p, left = r.cash + r.open.reduce((z, p) => z + worth(s, p, low(p)) - p.k, 0);
        if (left < 0.05 * r.open.reduce((z, p) => z + p.u * low(p), 0)) { for (const p of [...r.open]) sell(s, r, p, t, low(p), 'appel'); r.cash = Math.max(0, r.cash); }
      }
      for (const p of [...r.open]) {
        const b = bars[p.c];
        if (!b) { if (done && t - p.t >= 26 * HOUR) sell(s, r, p, t + TURN, lastOf(s, p.c) ?? p.p, 'retrait'); continue; }   // retirée de Binance : vendue au dernier prix connu
        const rule = own(robot, p.t), { goal, stop, hold } = p.s ? rule.small : rule, cost = p.s ? costOf(s, p.c, p.p, p.s) : 0, low = p.p * (1 - stop), high = p.p * (1 + goal) * (1 + cost) / (1 - cost);       // l'objectif d'un petit achat est net de frais
        if (b[2] <= low) { if (!rule.hard) sell(s, r, p, t, Math.min(low, b[0]), 'stop'); else if (done) sell(s, r, p, t, (Math.min(low, b[0]) + b[2]) / 2, 'stop'); else p.hit = true; }       // stop et objectif dans la même bougie : on compte le stop
        else if (b[1] >= high) { if (done || p.s) sell(s, r, p, t, Math.max(high, b[0]), 'objectif'); else p.hit = true; }
        else if (done && t + TURN >= p.t + hold * MIN) sell(s, r, p, t + TURN, b[3], 'heure');
      }
    }
  }

  /** Un tour : la bougie de 5 minutes qui a commencé à `t` est finie. `bars` : {PEPE: [ouverture, haut, bas, clôture, volume en $]}. */
  function step(s, t, bars) {
    act(s, t, bars, true);
    observe(s.m, t, bars);
    s.t = t; s.lesson = NEWS;
    decide(s, t + TURN);
    record(s, t + TURN);
    return s;
  }
  /** Ce qu'on retient des prix d'un tour. */
  function observe(all, t, bars) {
    const full = (t + TURN) % HOUR === 0;
    for (const m of Object.values(all)) m.live = false;
    for (const c in bars) {
      const b = bars[c], m = all[c] ??= { c: [], v: [], hc: [], hv: [] };
      if (m.at !== undefined && m.at !== t - TURN) { m.c = []; m.v = []; }     // il manque des bougies : on recommence à observer
      m.at = t; m.live = true; m.c.push(b[3]); m.v.push(b[4]);
      if (m.c.length > 13) m.c.shift(); if (m.v.length > 12) m.v.shift();
      if (full && m.v.length === 12) { m.hv.push(sum(m.v)); m.hc.push(b[3]); if (m.hv.length > 24) { m.hv.shift(); m.hc.shift(); } }
    }
  }
  function decide(s, now) {
    if (now < s.from) return;
    const F = {};
    for (const c in s.m) { const f = facts(s.m[c]); if (f) F[c] = f; }
    for (const { id } of ROBOTS) { const r = s.robots[id]; if (!r.ko && valueOf(s, r) < RULE.ko) r.ko = now; }
    const names = Object.keys(F).sort(), aims = aim(s, now, F, names);
    s.count = names.length;
    for (const robot of ROBOTS) if (aims[robot.id]) {
      const r = s.robots[robot.id], { slots, per, choose } = own(robot, now), got = [aims[robot.id]];
      while (got.length < per && held(r) + got.length < slots) { const c = choose({ s, now, F, names, free: free(r, now, got), out: {} }); if (!c) break; got.push(c); }      // le même choix, refait sans ce qui est déjà pris
      const [first, ...more] = got.map((c) => ({ c, f: short(F[c]) }));
      r.wanted = first; if (more.length) r.more = more;
    }
    const market = ELEVE.market(F, names);
    for (const robot of ROBOTS) if (robot.small && names.length) {
      const r = s.robots[robot.id], rule = own(robot, now), { small } = rule, mine = r.open.filter((p) => p.s && p.t >= (rule.at ?? 0)), room = (l) => l.length < small.slots, bold = small.less && room(mine.filter((p) => !p.y));      // les achats de sa règle d'avant ne prennent la place de personne, ni ses essais celle d'un achat sûr
      if (r.ko || !entered(s, robot.since, now) || (small.from ? ELEVE.moment(market, rule) : market.hour <= rule.hour) || !(bold || room(mine)) || now - (r.bought ?? 0) < small.gap * MIN) continue;      // pendant une chute, place aux gros achats
      const list = ELEVE.best({ s, now, free: (c) => !!F[c] }, RULE.traded, small, Infinity), pick = (free) => list.find((x) => free(x.c)), top = bold && list[0]?.sure >= 1 ? pick(spare(r, now, F, true)) : null, x = top?.sure >= 1 ? top : room(mine) ? pick(spare(r, now, F)) : null;
      if (x && x.sure >= ELEVE.enough(small, now)) { r.tiny = { c: x.c, f: short(F[x.c]), ...(small.from && x.sure < 1 ? { y: 1 } : {}) }; r.bought = now; }
    }
  }
  /** Pour ses achats hors des chutes : ni une crypto qu'il tient, ni une crypto vendue depuis moins de 3 heures. `bold` : pour un achat sûr, ses essais ne comptent pas. */
  const spare = (r, now, F, bold) => (c) => F[c] && !r.open.some((p) => p.c === c && !(bold && p.y)) && !r.last.some((x) => x.c === c && !(bold && x.y) && now - x.e < RULE.again);
  /** Peut-il acheter cette crypto ? Pas s'il la tient, s'il vient de la choisir, ou s'il l'a revendue depuis moins de 3 heures. */
  const free = (r, now, got = []) => (c) => !got.includes(c) && !r.open.some((p) => p.c === c && !p.s) && !r.last.some((x) => x.c === c && !x.s && now - x.e < RULE.again);      // les petits achats ne gênent pas les gros
  /** Ce que chaque robot achèterait avec ces chiffres : {radar: 'PEPE'}. */
  function aim(s, now, F, names = Object.keys(F).sort(), skip = []) {
    const market = median(names.map((c) => F[c].r60)), out = {};
    for (const robot of ROBOTS) {
      const { id, pick, choose, since, slots } = own(robot, now), r = s.robots[id], can = free(r, now);
      if (r.ko || held(r) >= slots || !entered(s, since, now) || skip.includes(id)) continue;
      if (choose) { const c = choose({ s, now, F, names, free: can, out }); if (c) out[id] = c; continue; }
      let top = 0;
      for (const c of names) { const x = pick(F[c], market); if (x !== null && x > top && can(c)) { out[id] = c; top = x; } }
    }
    return out;
  }
  const short = (f) => ({ r60: +f.r60.toFixed(4), r24: +f.r24.toFixed(4), x: +Math.max(f.x15, f.x60).toFixed(1) });
  /** Pour l'écran : les mêmes chiffres au milieu d'un tour. `part` : la part du tour déjà écoulée, de 0 à 1. `quiet` : trop peu échangée pour être achetée. */
  function glance(s, bars, part) {
    const F = {};
    for (const c in s.m) {
      const m = s.m[c], n = m.c.length;
      if (!m.live || n < 13 || m.hv.length < 24) continue;
      const day = sum(m.hv), p = bars[c]?.[3] ?? m.c[12], now = bars[c]?.[4] ?? 0, old = 1 - part;
      F[c] = { p, r5: p / m.c[12] - 1, r60: p / m.c[1] - 1, r24: p / m.hc[0] - 1, x15: (now + m.v[11] + m.v[10] + old * m.v[9]) / (day / 96), x60: (now + sum(m.v, 11) + old * m.v[0]) / (day / 24), day, quiet: day < RULE.traded };
    }
    return F;
  }
  /** Pour l'écran : les meilleures pistes d'un robot qui n'achète que s'il est sûr, comme si le tour finissait maintenant. [{c, sure}] ; à `ELEVE.enough`, il achète. Ne modifie pas `s`. */
  function leads(s, id, bars, part, n = 3) {
    const t = s.t + TURN, now = t + TURN, { small } = own(ROBOTS.find((x) => x.id === id), now), m = structuredClone(s.m), seen = {}, F = {};
    if (!small?.from || s.robots[id].ko) return [];
    for (const c in m) if (m[c].live) { const p = m[c].c.at(-1), b = bars[c] ?? [p, p, p, p, 0]; seen[c] = [b[0], b[1], b[2], b[3], b[4] + (1 - part) * (m[c].v.at(-1) ?? 0)]; }      // au début du tour, son volume est encore presque nul : on le complète avec celui d'avant
    observe(m, t, seen);
    for (const c in m) { const f = facts(m[c]); if (f) F[c] = f; }
    const r = s.robots[id], can = spare(r, now, F), taken = wants(r).map((w) => w.c);                     // ce qu'il est en train d'acheter n'est plus une piste
    return ELEVE.best({ s: { m, ticks: s.ticks }, now, free: (c) => can(c) && !taken.includes(c) }, RULE.traded, small, n);
  }
  /** La course : un point par tour sur 12 heures, puis un par heure sur 14 jours, puis un toutes les 6 heures. */
  function record(s, now) {
    if (now < s.from) return;
    s.curve.push([now, ...ROBOTS.map(({ id, since }) => (entered(s, since, now) ? +valueOf(s, s.robots[id]).toFixed(2) : null))]);
    if (now % HOUR === 0) s.curve = s.curve.filter(([t], i) => !i || now - t <= 12 * HOUR || (t % HOUR === 0 && (now - t <= 14 * 24 * HOUR || t % (6 * HOUR) === 0)));
  }

  /** Pendant la bougie en cours : les achats décidés sont passés, les stops touchés sont vendus. Ne modifie pas `s`. */
  function during(s, t, bars) {
    const now = { ...s, robots: Object.fromEntries(ROBOTS.map(({ id }) => { const r = s.robots[id]; return [id, { ...r, open: r.open.map((p) => ({ ...p })), last: [...r.last], ends: { ...r.ends } }]; })) };
    if (s.t !== null && t === s.t + TURN) act(now, t, bars, false);
    return now;
  }

  const api = { MIN, TURN, HOUR, RULE, ROBOTS, LESSON: NEWS, CHANGES, fresh, join, fits, wants, step, during, facts, aim, glance, leads, valueOf, worth, engaged, costOf, held, lastOf, median, chance, own };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.Arene = api;
})(typeof window === 'undefined' ? globalThis : window);
