/* Le replay de Fougue : découpe l'historique en sessions, puis en rejoue une, événement par événement, avec le même moteur que le direct
 * (`Fougue.reduce`). Le compte rejoué est donc exactement celui d'origine. Aucune connexion et aucune décision ici.
 *
 * L'historique est une suite de lots {id, last, t, events, snap} : `snap` est une photo du compte, prise à l'ouverture de la page puis
 * chaque heure. Sans photo ni premier événement, un morceau d'historique ne peut pas être rejoué juste : il n'est pas proposé.
 */
(function (root) {
'use strict';
const F = typeof module !== 'undefined' ? require('./fougue.js') : root.Fougue, MIN = 60e3, GAP = 5 * MIN, copy = (x) => structuredClone(x);
const mine = (e) => (e.account ?? 'rule') === 'rule', trade = (e) => mine(e) && (e.type === 'position_opened' || e.type === 'position_closed');

/** Une session : un moment où la page est restée ouverte, sans trou de plus de 5 minutes. Les plus courtes qu'une minute sont ignorées. */
function sessions(lots, K) {
  const out = []; let s = null, cur = null, at = 0;
  for (const lot of [...lots].sort((a, b) => a.id - b.id)) {
    if (lot.snap && (!s || lot.snap.id > s.id)) { s = copy(lot.snap); cur = null; }  // début, ou trou dans l'historique : on repart de la photo
    for (const e of lot.events ?? []) {
      if (!s) { if (+e.id !== 1) continue; s = F.fresh(e.ts); }
      if (!(+e.id > s.id)) continue;
      const t = Math.max(at, e.ts); if (!cur || t - at > GAP) out.push(cur = {from: t, to: t, base: copy(s), events: [], at: [], trades: []});  // `at` : l'heure, sans jamais reculer
      at = cur.to = t; cur.events.push(e); cur.at.push(t); if (trade(e)) cur.trades.push({t, sold: e.type === 'position_closed', pnl: e.pnlUsd ?? 0, sym: e.token.symbol}); F.reduce(s, e, K);
      cur.end = F.balance(s.accounts.rule, K);
    }
  }
  return out.filter((x) => x.to - x.from >= MIN).map((x) => ({...x, start: F.balance(x.base.accounts.rule, K), buys: x.trades.filter((y) => !y.sold).length, sells: x.trades.filter((y) => y.sold).length}));
}

/** Rejoue une session. Renvoie une vue qui a la même forme que le direct : {state, now, sol, list(), coin(mint)}. */
function play(session, K) {
  const v = {replay: true, from: session.from, to: session.to, trades: session.trades, speed: 1, playing: true}; let i = 0;
  const reset = () => { v.state = copy(session.base); v.now = v.from; v.sol = 0; v.cut = false; v.coins = new Map(); i = 0; };
  /** Reconstruit ce qu'on savait de chaque memecoin, à partir des événements. */
  function absorb(e, t) {
    if (e.type === 'bot_error') v.cut = /perdue/.test(e.message); if (!e.token) return; let c = v.coins.get(e.token.address);
    if (!c) v.coins.set(e.token.address, c = {mint: e.token.address, name: '', born: 0, B: 0, Q: 0, live: true, vaults: true, from: t, tape: [], score: null, data: null, signals: null, checks: null, failed: null, big: null});
    Object.assign(c, {sym: e.token.symbol, img: e.token.imageUrl ?? c.img ?? '', seen: t});
    if (e.type === 'pool_detected') c.born = e.createdAt ?? 0;
    if (e.type === 'token_scored') Object.assign(c, {score: e.score, data: e.data, big: e.big ?? c.big, signals: Object.fromEntries(Object.entries(K.weights).map(([k, w]) => [k, e.signals[k] === null ? null : e.signals[k] / w]))});
    if (e.type === 'safety_checked') Object.assign(c, {checks: e.checks, passed: e.passed, failed: e.checks.find((x) => x.passed === false) ?? null});
    if (e.type === 'price_tick') { c.tape.push({t, p: e.level, q: c.Q ? e.reserve - c.Q : 0}); if (c.tape.length > 900) c.tape.splice(0, 300); Object.assign(c, {Q: e.reserve, B: e.reserve / e.level, pool$: 2 * e.reserve * e.sol}); v.sol = e.sol; }
  }
  /** Va à un instant, en avant ou en arrière. */
  v.seek = (t) => {
    t = Math.max(v.from, Math.min(v.to, t)); if (t < v.now) reset();
    while (i < session.events.length && session.at[i] <= t) { F.reduce(v.state, session.events[i], K); absorb(session.events[i], session.at[i]); i++; }
    v.now = t; return v;
  };
  /** Fait avancer la session de `ms` millisecondes réelles, à la vitesse choisie. */
  v.tick = (ms) => { if (!v.playing) return; v.seek(v.now + ms * v.speed); if (v.now >= v.to) v.playing = false; };
  v.next = () => v.trades.find((x) => x.t > v.now)?.t ?? null;
  v.coin = (mint) => v.coins.get(mint);
  /** Suivis à cet instant : vus depuis moins de 100 secondes, ou achetés. */
  v.list = () => [...v.coins.values()].filter((c) => (c.live = !v.cut, c.B > 0) && (v.now - c.seen < 100000 || v.state.accounts.rule.open.some((p) => p.token.address === c.mint)));
  reset(); return v.seek(v.from);
}

root.Replay = {sessions, play, GAP};
if (typeof module !== 'undefined') module.exports = root.Replay;
})(typeof window !== 'undefined' ? window : globalThis);
