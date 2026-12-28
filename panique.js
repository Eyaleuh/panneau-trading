/* Le robot de panique : sa règle et ses comptes. Ni réseau ni horloge ici : mêmes prix, mêmes décisions, sur tous les appareils. Argent fictif.
   La règle et les frais sont ceux de l'examen (reports/memecoins/rapide/douce.py, règle dans recherche-2.md), à ne pas changer : bot/test_panique.js
   les compare trade par trade. */
(function (root) {
  'use strict';
  const MIN = 60000, HOUR = 60 * MIN;
  const RULE = Object.freeze({
    drop: -0.07, crowd: -0.035, enough: 2, look: 60,  // achat : un memecoin perd 7 % en 60 minutes, et les autres (2 au moins) 3,5 % en moyenne
    fast: -0.01, five: 5,                              // et ça tombe encore : tous ensemble, 1 % de moins en moyenne qu'il y a 5 minutes
    hold: 60, stop: 0.15,                              // vente : après 60 minutes, ou 15 % sous le prix d'achat
    fee: 0.0010, slip: 0.0010,                         // à chaque ordre : frais de Binance, et prix moins bon que prévu (mesuré : 0,08 %) ; plus un demi-cran de prix
    start: 1000, part: 0.10, slots: 10, least: 10,     // la poche : 10 % par achat, 10 achats à la fois au plus, jamais moins de 10 $
    brake: 0.10, rest: 24,                             // coupe-circuit : 10 % de pertes en 24 heures, et plus aucun achat tant qu'elles ont moins de 24 heures
    opened: Date.UTC(2026, 11, 28, 12),                // le robot commence ici, sur tous les appareils
    ticks: { PEPE: 1e-8, FLOKI: 1e-8, BONK: 1e-8, WIF: 1e-4, BOME: 1e-7, MEME: 1e-6, PEOPLE: 1e-5, TURBO: 1e-6, NEIRO: 1e-8, PNUT: 1e-4, ACT: 1e-5, PENGU: 1e-6, TRUMP: 1e-3 },
  });
  const COINS = Object.keys(RULE.ticks);
  const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;
  const costOf = (coin, price) => RULE.fee + RULE.slip + RULE.ticks[coin] / price / 2;

  /** Une poche neuve, qui n'achète rien avant `from`. `cash` : argent de départ, plus les gains et pertes des trades terminés. */
  const fresh = (from = RULE.opened) => ({ from, t: null, cash: RULE.start, past: {}, falls: {}, crowd: null, fast: null, braked: false, wanted: [], open: [], trades: [] });
  const engaged = (s) => s.open.reduce((sum, p) => sum + p.stake, 0);
  const dueOf = (p) => p.t + RULE.hold * MIN;            // l'heure de revente prévue
  const stopOf = (p) => p.price * (1 - RULE.stop);
  /** Ce que rapporterait la vente d'un achat à ce prix, frais compris. */
  const worth = (p, price) => p.units * price * (1 - costOf(p.coin, price));

  function buy(s, coin, t, price) {
    const stake = Math.min(RULE.part * s.cash, s.cash - engaged(s));
    if (s.open.length >= RULE.slots || stake < RULE.least) return;
    s.open.push({ coin, t, price, stake, units: stake / (price * (1 + costOf(coin, price))), fall: s.falls[coin], crowd: s.crowd });
  }
  function sell(s, p, t, price, why, at = t) {      // `end` : la minute de la vente ; `at` : l'heure à montrer
    const gain = worth(p, price) - p.stake;
    s.open = s.open.filter((x) => x !== p);
    s.cash += gain;
    s.trades.push({ ...p, end: t, at, sold: price, gain, r: gain / p.stake, why });
  }

  /** Coupe-circuit, ajouté après l'examen : il ne s'y serait jamais déclenché, mais il limite un effondrement comme celui du 10 octobre 2025. */
  function braked(s, t) {
    const lost = s.trades.filter((x) => x.end > t - RULE.rest * HOUR).reduce((sum, x) => sum + x.gain, 0);
    return lost <= -RULE.brake * (s.cash - lost);
  }

  /** Achats décidés à la fin de la minute d'avant, puis stops : ce qui est déjà certain pendant que la minute court. */
  function act(s, t, bars) {
    for (const coin of s.wanted) if (bars[coin]) buy(s, coin, t, bars[coin][0]);
    s.wanted = [];
    for (const p of [...s.open]) {
      const bar = bars[p.coin];
      if (!bar) continue;                                 // plus de prix : on attend qu'il revienne
      if (bar[2] <= stopOf(p)) sell(s, p, t, Math.min(stopOf(p), bar[0]), 'stop');
      else if (t >= dueOf(p)) sell(s, p, t, bar[0], 'heure');   // les prix manquaient à l'heure prévue : vente dès leur retour
    }
  }

  /** Une minute terminée. `bars` : {PEPE: [ouverture, haut, bas, clôture]}. Un memecoin sans prix n'est ni acheté, ni vendu, ni compté. */
  function step(s, t, bars) {
    if (s.t !== null && t !== s.t + MIN) { s.past = {}; s.wanted = []; }   // il manque des minutes : le robot observe de nouveau une heure
    s.t = t;
    act(s, t, bars);
    for (const p of [...s.open]) if (bars[p.coin] && t + MIN >= dueOf(p)) sell(s, p, t, bars[p.coin][3], 'heure', t + MIN);
    s.falls = {};
    for (const coin of COINS) {
      const past = s.past[coin] ??= [], close = bars[coin] ? bars[coin][3] : null;
      past.push(close);
      if (past.length > RULE.look + 1) past.shift();
      if (past.length > RULE.look && past[0] && close) s.falls[coin] = close / past[0] - 1;
    }
    const known = Object.keys(s.falls);
    s.braked = braked(s, t);
    s.crowd = known.length ? mean(Object.values(s.falls)) : null;
    const lately = COINS.filter((coin) => s.past[coin].at(-1) && s.past[coin].at(-1 - RULE.five)).map((coin) => s.past[coin].at(-1) / s.past[coin].at(-1 - RULE.five) - 1);
    s.fast = lately.length ? mean(lately) : null;
    const falling = s.fast !== null && s.fast <= RULE.fast;
    for (const coin of known) {
      const others = known.filter((x) => x !== coin).map((x) => s.falls[x]);
      if (falling && !s.braked && t + MIN >= s.from && s.falls[coin] <= RULE.drop && others.length >= RULE.enough && mean(others) <= RULE.crowd && !s.open.some((p) => p.coin === coin)) s.wanted.push(coin);
    }
    return s;
  }

  /** L'état pendant la minute en cours : les achats décidés sont passés à son ouverture, les stops touchés sont vendus. Ne modifie pas `s`. */
  function during(s, t, bars) {
    if (s.t === null || t !== s.t + MIN) return s;
    const now = { ...s, open: [...s.open], trades: [...s.trades], wanted: [...s.wanted] };
    act(now, t, bars);
    return now;
  }

  /** Le récit, du plus ancien au plus récent : les achats et les ventes d'une même minute ensemble. `kind` : achat, vente ou stop. */
  function story(s) {
    const out = [], add = (t, kind, x) => {
      const same = out.find((o) => o.t === t && o.kind === kind);
      if (same) same.items.push(x); else out.push({ t, kind, items: [x] });
    };
    for (const p of [...s.trades, ...s.open]) add(p.t, 'achat', p);
    for (const x of s.trades) add(x.at, x.why === 'stop' ? 'stop' : 'vente', x);
    return out.sort((a, b) => a.t - b.t || (a.kind === 'achat') - (b.kind === 'achat'));
  }

  /** Les moments à relire minute par minute : [début, fin]. Ailleurs, les bougies d'une heure prouvent que la règle n'a rien pu décider.
      `hours` : {PEPE: Map(heure -> [haut, bas])}. La marge couvre un memecoin dont les prix manquent une partie de l'heure. */
  function windows(hours, from, to) {
    const out = [];
    for (let h = Math.floor(from / HOUR) * HOUR; h <= to; h += HOUR) {
      const worst = COINS.map((c) => [hours[c]?.get(h - HOUR), hours[c]?.get(h)]).filter(([a, b]) => a && b).map(([a, b]) => b[1] / a[0] - 1);
      if (!worst.some((x) => x <= RULE.drop + 0.001) || mean(worst) > RULE.crowd + 0.01) continue;
      const last = out.at(-1), end = h + 3 * HOUR;       // une heure de signaux, puis le temps de tout revendre
      if (last && h - HOUR <= last[1]) last[1] = end; else out.push([h - HOUR, end]);
    }
    return out.map(([a, b]) => [Math.max(a, from - HOUR), b]);
  }

  const api = { MIN, HOUR, RULE, COINS, mean, costOf, fresh, engaged, dueOf, stopOf, worth, step, during, story, windows };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.Panique = api;
})(typeof window === 'undefined' ? globalThis : window);
