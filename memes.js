/* Poche memecoins : règles et comptes, en argent fictif. Aucune connexion ici : la page apporte les prix, ce fichier décide.
 *
 * Un memecoin `c` : mint, sym, B et Q (jetons et SOL qui restent dans sa caisse), born (arrivée sur le marché ouvert), live (prix suivi en direct), from (début
 * du suivi), tape (échanges vus, et le tout premier prix avec q = 0), stats (dernière heure), safe (contrôle anti-arnaque). Prix = Q / B, en SOL.
 *
 * Deux comptes tournent ensemble : `rule` suit la règle ; `luck` achète au même moment un memecoin tiré au sort parmi ceux qui
 * passent les contrôles. Si la règle ne fait pas mieux que le hasard, elle ne vaut rien.
 */
(function (root) {
'use strict';
const MIN = 60e3, HOUR = 60 * MIN;
const LIMITS = {capital: 1000, stake: 20, open: 5, day: 0.10, freeze: 0.50};
const COST = {fee: 0.0125, slip: 0.01, gas: 0.15};  // à chaque achat ou vente : frais de PumpSwap au plus haut, glissement, frais de réseau en $
const RULE = {young: 20 * MIN, old: 48 * HOUR, pool: 20000, volume: 20000, swaps: 150, locked: 50, danger: 40,
  watch: 3 * MIN, rise: 0.05, wild: 0.60, seen: 15, push: 1.2, peak: 0.97, trail: 0.25, drain: 0.5, hold: 2 * HOUR, again: 6 * HOUR, delay: 2000};

const N0 = new Intl.NumberFormat('fr-FR', {maximumFractionDigits: 0}), dollars = (x) => `${N0.format(x)} $`;
const pct = (x) => `${x > 0 ? '+' : ''}${(100 * x).toFixed(Math.abs(x) < 0.0995 ? 1 : 0).replace('.', ',')} %`;
const since = (ms) => ms < HOUR ? `${Math.max(0, Math.floor(ms / MIN))} min` : ms < 48 * HOUR ? `${Math.floor(ms / HOUR)} h` : `${Math.floor(ms / 24 / HOUR)} jours`;

// --- Ce que la caisse donne vraiment ---------------------------------------------------------------
/** Jetons reçus pour `usd` : plus l'achat est gros face à la caisse, plus il fait monter son propre prix. */
const bought = (c, usd, sol) => { const x = usd / sol * (1 - COST.fee); return c.B * x / (c.Q + x) * (1 - COST.slip); };
/** Dollars reçus en vendant tout maintenant. Une caisse vidée ne rend rien. */
const sold = (c, qty, sol) => Math.max(0, c.Q * qty / (c.B + qty) * (1 - COST.fee) * (1 - COST.slip) * sol - COST.gas);
const price = (c) => c.B > 0 ? c.Q / c.B : 0;

// --- Contrôles et signal ---------------------------------------------------------------------------
/** Six contrôles. `ok` vaut null tant que l'information manque : dans le doute, pas d'achat. */
function checks(c, now, sol) {
  const age = now - c.born, pool = 2 * c.Q * sol, s = c.stats, r = c.safe, say = (name, ok, text) => ({name, ok, text});
  return [
    say('Âge', age >= RULE.young && age <= RULE.old, `sur le marché depuis ${since(age)}${age < RULE.young ? ' : trop tôt' : age > RULE.old ? ' : plus tout neuf' : ''}`),
    say('Caisse', pool >= RULE.pool, `${dollars(pool)} dans la caisse${pool >= RULE.pool ? '' : `, il en faut ${dollars(RULE.pool)}`}`),
    say('Activité', s ? s.volume >= RULE.volume && s.swaps >= RULE.swaps : null, s ? `${N0.format(s.swaps)} échanges et ${dollars(s.volume)} en 1 h` : 'activité pas encore connue'),
    say('Arnaque', r ? !r.dangers.length && r.score <= RULE.danger : null, !r ? 'contrôle anti-arnaque en cours' : r.dangers.length ? `danger : ${r.dangers.join(', ')}` : `note de risque ${r.score} sur 100${r.score > RULE.danger ? `, il en faut ${RULE.danger} au plus` : ''}`),
    say('Verrou', r ? r.locked >= RULE.locked : null, !r ? 'verrou pas encore connu' : r.locked >= RULE.locked ? `caisse verrouillée à ${N0.format(r.locked)} %` : `verrouillée à ${N0.format(r.locked)} % : elle peut être vidée`),
    say('Direct', !!c.live, c.live ? 'suivi en direct' : 'pas suivi en direct'),
  ];
}
const safe = (c, now, sol) => c.B > 0 && c.Q > 0 && checks(c, now, sol).every((x) => x.ok === true);

/** Élan : en 3 minutes, le prix monte sans s'emballer, reste près de son plus haut, et les achats dépassent les ventes. */
function signal(c, now) {
  const watched = c.from ? now - c.from : 0;
  if (!c.live || watched < RULE.watch) return {on: false, near: 0, rise: 0, text: c.live ? `encore ${Math.ceil((RULE.watch - watched) / 1000)} s d'observation` : 'pas suivi en direct'};
  const start = now - RULE.watch, recent = c.tape.filter((x) => x.t > start), before = c.tape.findLast((x) => x.t <= start);
  const p = price(c), rise = p / (before ?? recent[0] ?? {p}).p - 1, top = Math.max(p, ...recent.map((x) => x.p));
  const buys = recent.reduce((a, x) => a + Math.max(0, x.q), 0), sells = recent.reduce((a, x) => a - Math.min(0, x.q), 0);
  const near = Math.max(0, Math.min(1, rise / RULE.rise));
  const n = recent.filter((x) => x.q).length, no = n < RULE.seen ? `${n} échanges en 3 min, il en faut ${RULE.seen}`
    : rise < RULE.rise ? `${pct(rise)} en 3 min, il faut ${pct(RULE.rise)}`
    : rise > RULE.wild ? `${pct(rise)} en 3 min : trop brutal`
    : p < top * RULE.peak ? 'retombe déjà sous son plus haut'
    : buys < sells * RULE.push ? 'trop de ventes face aux achats' : '';
  return {on: !no, near: no ? Math.min(near, 0.95) : 1, rise, text: no || `${pct(rise)} en 3 min, achats ${(buys / Math.max(sells, 1e-9)).toFixed(1).replace('.', ',')} fois les ventes`.replace(/\d{4,},\d fois les ventes/, 'sans aucune vente')};
}

// --- Comptes ---------------------------------------------------------------------------------------
const account = () => ({cash: LIMITS.capital, open: [], orders: [], done: [], sum: {n: 0, wins: 0, gain: 0, loss: 0}, curve: [], last: {}, day: null, frozen: false});
const fresh = (now) => ({v: 1, since: now, seen: now, rule: account(), luck: account(), log: []});
/** Ce que vaudrait le compte en vendant tout maintenant, frais compris. */
const value = (a) => a.cash + a.open.reduce((sum, p) => sum + p.now, 0);
/** Pourquoi le compte ne peut pas acheter, ou rien. */
function blocked(a) {
  if (a.frozen) return `poche gelée : ${N0.format(100 * LIMITS.freeze)} % du capital perdu`;
  if (a.day && value(a) <= a.day.start * (1 - LIMITS.day)) return `perte de ${N0.format(100 * LIMITS.day)} % aujourd'hui : pause jusqu'à demain`;
  if (a.open.length + a.orders.length >= LIMITS.open) return `${LIMITS.open} achats ouverts, le maximum`;
  if (a.cash - a.orders.length * (LIMITS.stake + COST.gas) < LIMITS.stake + COST.gas) return 'plus assez d\'argent fictif';
  return '';
}
const today = (now) => { const d = new Date(now); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };

function close(s, who, p, got, now, why) {
  const a = s[who], gain = got - p.paid;
  a.cash += got; a.open = a.open.filter((x) => x !== p); a.last[p.mint] = now;
  a.sum.n++; a.sum.wins += gain > 0; a.sum[gain > 0 ? 'gain' : 'loss'] += Math.abs(gain);
  a.done.unshift({mint: p.mint, sym: p.sym, pool: p.pool, t0: p.t, t1: now, paid: p.paid, got, why, buy: p.why}); a.done.length = Math.min(a.done.length, 300);
  note(s, who, now, 'vente', p, `vendu ${pct(gain / p.paid)} : ${why}`, gain);
}
function note(s, who, now, kind, c, text, gain) {
  s.log.unshift({t: now, who, kind, sym: c.sym, mint: c.mint, text, gain}); s.log.length = Math.min(s.log.length, 200);
}

/** Un pas : exécute les ordres décidés il y a 2 secondes, puis décide les ventes et les achats. `coins` : mint -> memecoin. */
function step(s, coins, now, sol, random = Math.random) {
  if (!(sol > 0)) return s;
  for (const who of ['rule', 'luck']) {
    const a = s[who];
    for (const p of [...a.open]) {
      const c = coins.get(p.mint);
      if (!c?.live || !(c.B > 0)) continue;  // prix perdu : on ne décide rien à l'aveugle
      const at = price(c);
      p.top = Math.max(p.top, at); p.at = at; p.now = sold(c, p.qty, sol);
      if (p.exit && now - p.exit.t >= RULE.delay) { close(s, who, p, p.now, now, p.exit.why); continue; }
      p.exit ??= c.Q <= p.Q0 * RULE.drain ? {t: now, why: 'la caisse se vide'}
        : at <= p.top * (1 - RULE.trail) ? {t: now, why: `prix ${N0.format(100 * RULE.trail)} % sous son plus haut`}
        : now - p.t >= RULE.hold ? {t: now, why: `${RULE.hold / HOUR} h écoulées`} : undefined;
    }
    for (const o of [...a.orders]) {
      if (now - o.t < RULE.delay) continue;
      a.orders = a.orders.filter((x) => x !== o);
      const c = coins.get(o.mint);
      if (!c?.live || !safe(c, now, sol)) { if (c) note(s, who, now, 'annulé', c, 'achat annulé : un contrôle ne passe plus'); continue; }
      const p = {mint: c.mint, sym: c.sym, pool: c.pool, qty: bought(c, LIMITS.stake, sol), paid: LIMITS.stake + COST.gas, t: now, top: price(c), at: price(c), p0: price(c), Q0: c.Q, why: o.why};
      p.now = sold(c, p.qty, sol); a.cash -= p.paid; a.open.push(p);
      note(s, who, now, 'achat', c, `acheté ${LIMITS.stake} $ : ${o.why}`);
    }
    if (a.day?.d !== today(now)) a.day = {d: today(now), start: value(a)};
    if (!a.frozen && value(a) <= LIMITS.capital * (1 - LIMITS.freeze)) a.frozen = true;
    if (!a.curve.length || now - a.curve.at(-1)[0] >= MIN) {
      a.curve.push([now, Math.round(value(a) * 100) / 100]);
      if (a.curve.length > 1500) a.curve = a.curve.filter((_, i) => i % 2 || i > 1000);
    }
  }
  const held = (a, mint) => a.open.some((p) => p.mint === mint) || a.orders.some((o) => o.mint === mint);
  const ready = [...coins.values()].filter((c) => safe(c, now, sol));
  const wanted = ready.map((c) => [c, signal(c, now)]).filter(([c, g]) => g.on && !held(s.rule, c.mint) && !(now - s.rule.last[c.mint] < RULE.again)).sort((x, y) => y[1].rise - x[1].rise);
  for (const [c, g] of wanted) {
    if (blocked(s.rule)) break;
    s.rule.orders.push({mint: c.mint, t: now, why: g.text});
    if (blocked(s.luck)) continue;
    const free = ready.filter((x) => !held(s.luck, x.mint)), others = free.filter((x) => x !== c), pool = others.length ? others : free;
    if (pool.length) s.luck.orders.push({mint: pool[Math.floor(random() * pool.length)].mint, t: now, why: 'tiré au sort, au même moment'});
  }
  s.seen = now;
  return s;
}

/** Rattrape le temps où la page était fermée, pour un achat ouvert. `rows` : bougies d'une minute [t, o, h, l, c], prix en SOL. */
function catchUp(s, who, p, c, rows, now, sol) {
  const k = p.Q0 * p.Q0 / p.p0, at = (x) => ({Q: Math.sqrt(k * x), B: Math.sqrt(k / x)});  // caisse estimée à ce prix
  for (const [t, , h, l, last] of rows) {
    if (t < p.t || t < s.seen - MIN) continue;
    const end = t + MIN, low = Math.min(l, last);
    if (low <= p.top * (1 - RULE.trail)) return close(s, who, p, sold(at(low), p.qty, sol), end, `prix ${N0.format(100 * RULE.trail)} % sous son plus haut, page fermée`);  // au plus bas de la minute : le pire
    p.top = Math.max(p.top, h);
    if (end - p.t >= RULE.hold) return close(s, who, p, sold(at(last), p.qty, sol), end, `${RULE.hold / HOUR} h écoulées, page fermée`);
  }
  if (now - p.t >= RULE.hold && c?.B > 0) close(s, who, p, sold(c, p.qty, sol), now, `${RULE.hold / HOUR} h écoulées, page fermée`);
}

root.Memes = {LIMITS, COST, RULE, MIN, HOUR, bought, sold, price, checks, safe, signal, fresh, value, blocked, step, catchUp, pct, dollars, since};
if (typeof module !== 'undefined') module.exports = root.Memes;
})(typeof window !== 'undefined' ? window : globalThis);
