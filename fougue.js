/* Fougue : les décisions, en argent fictif, sur les memecoins tout neufs. Aucune connexion ici : la page apporte les prix.
 *
 * Tout passe par des événements, au format du brief (reports/maquette-fougue/BRIEF.md) : `step` en produit, `reduce` les applique. Le solde,
 * les totaux et le journal viennent d'eux seuls. Deux comptes : `rule` suit le score ; `luck` achète au même moment un memecoin tiré au
 * sort parmi ceux qui passent les six filtres. Si le score ne fait pas mieux que le hasard, il ne vaut rien.
 *
 * Un memecoin `c` : mint, sym, img, pool, born, B et Q (jetons et SOL dans sa caisse), live, from (début du suivi), tape (échanges vus :
 * t, p = prix en SOL, q = SOL entrés ou sortis), gecko (portefeuilles et volumes de 5 min et 1 h), rug (créateur, porteurs, verrous), dev.
 */
(function (root) {
'use strict';
const MIN = 60e3, clamp = (x) => Math.max(0, Math.min(1, x)), scale = (x, [a, b]) => clamp((x - a) / (b - a)), log = Math.log10;
const nf = (d) => new Intl.NumberFormat('fr-FR', {minimumFractionDigits: d, maximumFractionDigits: d}), N0 = nf(0), N1 = nf(1), N2 = nf(2);
const usd = (x, d = 2) => `${(d ? N2 : N0).format(x)} $`, signed = (x, f = usd) => `${x > 0 ? '+' : x < 0 ? '−' : ''}${f(Math.abs(x))}`, pct = (x) => `${(Math.abs(x) < 0.0995 ? N1 : N0).format(100 * x)} %`;

// --- Ce que la caisse donne vraiment ---------------------------------------------------------------
const price = (c) => c.B > 0 ? c.Q / c.B : 0;
/** Jetons reçus pour `money` $, frais et glissement compris. */
const bought = (c, money, sol, K) => { const x = money / sol * (1 - K.fee); return c.B * x / (c.Q + x) * (1 - K.slip); };
/** Vente immédiate : `net` reçu et `fees` payés, en $. Une caisse vidée ne rend rien. */
function sold(c, qty, sol, K) {
  const gross = c.Q * qty / (c.B + qty) * sol, net = gross * (1 - K.fee) * (1 - K.slip) - K.gas;
  return {net: Math.max(0, net), fees: gross * K.fee + K.gas};
}

// --- Score : cinq signaux, de 0 à 1 ----------------------------------------------------------------
const LABELS = {inflow: 'Entrées d\'argent', newWallets: 'Nouveaux acheteurs', whales: 'Gros porteurs', liquidity: 'Caisse et volume', dev: 'Créateur'};
const WEAK = {inflow: 'l\'argent n\'entre pas assez vite', newWallets: 'trop peu de nouveaux acheteurs', whales: 'trop de jetons chez les gros porteurs', liquidity: 'caisse mal proportionnée aux échanges', dev: 'le créateur garde ou vend trop de jetons'};
/** Les chiffres bruts derrière le score. null = inconnu, ou trop vieux pour s'y fier. */
function measure(c, now, K) {
  const g = c.gecko && !(now - c.gecko.t > K.tooOld.gecko) ? c.gecko : null, r = c.rug && !(now - c.rug.t > K.tooOld.rug) ? c.rug : null, seen = c.live && c.from ? now - c.from : 0;
  const d = {in1: null, in5: null, only: null, traders: null, sellers: null, churn: null, pool: c.Q > 0 ? c.pool$ : null, top10: null, rise: null, held: null, sold: null, bad: false, locked: null, mintable: null, freezable: null, tax: null, linked: null};
  if (seen >= K.observe && c.Q > 0) {
    const flow = (ms) => c.tape.reduce((sum, x) => x.t > now - ms && x.t >= c.from ? sum + x.q : sum, 0) / c.Q;  // rien d'avant un trou
    d.in1 = flow(MIN); d.in5 = flow(5 * MIN) * 5 * MIN / Math.min(5 * MIN, seen);  // suivi depuis moins de 5 minutes : ramené à 5 minutes
  }
  // Un portefeuille qui achète et revend dans les 5 minutes n'est pas un nouvel acheteur : c'est souvent un robot.
  if (g) Object.assign(d, {only: Math.max(0, g.traders5 - g.sellers5), traders: g.traders5, sellers: g.sellers60, churn: c.pool$ > 0 ? g.volume60 / c.pool$ : null});
  if (r) Object.assign(d, {top10: r.top10, rise: r.top10 - r.top10First, held: r.devShare, sold: c.dev?.sold > 0, bad: !!r.badDev, locked: r.locked, mintable: !!r.mintable, freezable: !!r.freezable, tax: r.tax, linked: r.linked});
  return d;
}
/** null = pas encore connu. Dans le doute, pas de score, donc pas d'achat. */
function signals(d, K) {
  const S = K.scales, known = (...x) => !x.includes(null);
  return {
    inflow: known(d.in1, d.in5) ? 0.35 * scale(d.in1, S.flow1) + 0.40 * scale(d.in5, S.flow5) + 0.25 * scale(d.in1 - d.in5 / 5, S.speedUp) : null,
    newWallets: known(d.only, d.traders) ? 0.5 * scale(log(Math.max(1, d.only)), S.buyers.map(log)) + 0.5 * (d.traders ? scale(d.only / d.traders, S.buyersOnly) : 0) : null,
    whales: known(d.top10, d.rise) ? 0.7 * (1 - scale(d.top10, S.top10)) + 0.3 * (1 - scale(d.rise, S.top10Rise)) : null,
    liquidity: known(d.churn, d.pool) ? 0.6 * scale(d.churn, S.churnLow) * (1 - scale(log(Math.max(0.01, d.churn)), S.churnHigh.map(log))) + 0.4 * scale(d.pool, S.depth) : null,
    dev: known(d.held, d.sold) ? (d.bad ? 0 : 0.6 * (1 - scale(d.held, S.devShare)) + (d.sold ? 0 : 0.4)) : null,
  };
}
const points = (s, K) => Object.fromEntries(Object.entries(K.weights).map(([k, w]) => [k, s[k] === null ? null : Math.round(10 * w * s[k]) / 10]));
const scoreOf = (s, K) => Object.values(s).includes(null) ? null : Math.round(Object.entries(K.weights).reduce((sum, [k, w]) => sum + w * s[k], 0));
/** Les données utilisées par chaque signal, en clair. */
function facts(d) {
  const no = 'pas encore connu', part = (x) => signed(x, (v) => `${N1.format(100 * v)} %`);
  return {
    inflow: d.in1 === null ? no : `${part(d.in1)} de la caisse en 1 min, ${part(d.in5)} en 5 min`,
    newWallets: d.only === null ? no : `${N0.format(d.only)} n'ont fait qu'acheter, sur ${N0.format(d.traders)} actifs en 5 min`,
    whales: d.top10 === null ? no : `${N0.format(d.top10)} % chez les 10 premiers${d.rise >= 0.5 ? `, ${N1.format(d.rise)} de plus depuis le début du suivi` : ''}`,
    liquidity: d.churn === null || d.pool === null ? no : `caisse de ${usd(d.pool, 0)}, échangée ${N1.format(d.churn)} fois en 1 h`,
    dev: d.held === null ? no : d.bad ? 'a déjà lancé des memecoins vidés' : d.held < 0.05 ? `ne garde aucun jeton${d.sold ? ', il vient de tout vendre' : ''}` : `garde ${N1.format(d.held)} % des jetons${d.sold ? ', et il en vend' : ''}`,
  };
}

// --- Six filtres : un seul échec bloque l'achat, quel que soit le score -------------------------------
function checks(d, K) {
  const S = K.safety, say = (name, known, passed, value, yes, no) => ({name, passed: known === null ? null : passed, value: known === null ? '…' : value, detail: known === null ? 'pas encore vérifié' : passed ? yes : no}), n = (x) => N0.format(x ?? 0);
  return [
    say('Caisse verrouillée', d.locked, d.locked >= S.locked, `${n(d.locked)} %`, `verrouillée à ${n(d.locked)} %`, d.locked >= 0.5 ? `la caisse n'est verrouillée qu'à ${n(d.locked)} %` : 'la caisse n\'est pas verrouillée'),
    say('Création de jetons bloquée', d.mintable, d.mintable === false, 'oui', 'plus personne ne peut en créer', 'le créateur peut encore créer des jetons'),
    say('10 premiers porteurs', d.top10, d.top10 <= S.top10, `${n(d.top10)} %`, `ils ont ${n(d.top10)} % des jetons`, `les 10 premiers porteurs ont ${n(d.top10)} % des jetons`),
    say('Revente possible', d.freezable === null || d.sellers === null ? null : true, !d.freezable && !d.tax && d.sellers >= S.sellers, `${n(d.sellers)} vendeurs`, `${n(d.sellers)} vendeurs en 1 h`,
      d.freezable ? 'le créateur peut bloquer les reventes' : d.tax ? `une taxe de ${d.tax} % est prise à la revente` : `seulement ${n(d.sellers)} vendeurs en 1 h`),
    say('Caisse assez grosse', d.pool, d.pool >= S.pool, usd(d.pool ?? 0, 0), usd(d.pool ?? 0, 0), `la caisse n'a que ${usd(d.pool ?? 0, 0)}, il en faut ${usd(S.pool, 0)}`),
    say('Pas de portefeuilles liés', d.linked, d.linked <= S.linked, `${n(d.linked)} %`, `${n(d.linked)} % chez des portefeuilles liés`, `${n(d.linked)} % des jetons sont chez des portefeuilles liés entre eux`),
  ];
}
/** Analyse complète d'un memecoin, gardée sur lui pour l'affichage. */
function examine(c, now, sol, K) {
  c.pool$ = 2 * c.Q * sol; c.data = measure(c, now, K); c.signals = signals(c.data, K); c.score = scoreOf(c.signals, K); c.checks = checks(c.data, K);
  c.passed = c.checks.every((x) => x.passed === true); c.failed = c.checks.find((x) => x.passed === false) ?? null;
  return c;
}
const observed = (c, now, K) => !!c.live && c.B > 0 && !!c.from && now - c.from >= K.observe && now - c.born <= K.maxAge;

// --- Comptes : tout vient des événements --------------------------------------------------------------
const account = () => ({realized: 0, fees: 0, n: 0, wins: 0, gain: 0, loss: 0, open: [], orders: [], done: [], curve: [], last: {}, day: null, frozen: false});
const fresh = (now) => ({v: 3, since: now, seen: now, id: 0, found: 0, told: {}, accounts: {rule: account(), luck: account()}, log: []});
/** Ce que vaudrait le compte en vendant tout maintenant, frais compris. */
const balance = (A, K) => K.capital + A.realized + A.open.reduce((sum, p) => sum + p.now - p.cost, 0);
const cash = (A, K) => K.capital + A.realized - A.open.reduce((sum, p) => sum + p.cost, 0);
/** Met à jour une position avec la caisse du moment. */
function follow(p, c, sol, K) { p.at = price(c); p.top = Math.max(p.top, p.at); p.now = sold(c, p.qty, sol, K).net; }
/** Garde les achats et les ventes bien plus longtemps que les refus, qui sont nombreux. */
function note(s, e) {
  s.log.unshift(e); const no = s.log.filter((x) => x.type === 'entry_rejected').length;
  if (no > 250) s.log.splice(s.log.findLastIndex((x) => x.type === 'entry_rejected'), 1); else if (s.log.length > 450) s.log.pop();
}

function reduce(s, e, K) {
  if (!(+e.id > s.id)) return s;  // déjà appliqué : une reprise ne compte rien deux fois
  s.id = +e.id;
  const A = s.accounts[e.account ?? 'rule'], p = e.positionId && A.open.find((x) => x.id === e.positionId);
  switch (e.type) {
    case 'pool_detected': s.found++; break;
    case 'entry_rejected': case 'bot_error': note(s, e); break;
    case 'price_tick': for (const who of ['rule', 'luck']) for (const x of s.accounts[who].open) if (x.token.address === e.token.address) {
      follow(x, {Q: e.reserve, B: e.reserve / e.level}, e.sol, K); if (who === 'luck') continue;
      x.path.push([e.ts, e.level, x.stop]); if (x.path.length > 600) x.path = x.path.filter((_, i) => i % 2 || i > 400);  // pour la courbe
    } break;
    case 'position_opened': A.open.push({id: e.positionId, token: e.token, pool: e.pool, dec: e.decimals, t: e.ts, qty: e.qty, cost: e.costUsd, fees: e.feesUsd, p0: e.level, top: e.level, at: e.level, stop: e.stopLevel, Q0: e.reserve, now: e.worthUsd, score: e.score, path: [[e.ts, e.level, e.stopLevel]]}); note(s, e); break;
    case 'stop_moved': if (p) { p.stop = e.level; if (!(e.level < 1.05 * p.said)) { p.said = e.level; note(s, e); } } break;  // le journal ne redit pas chaque petit pas
    case 'position_closed':
      if (!p) break;
      A.open = A.open.filter((x) => x !== p); A.last[p.token.address] = e.ts; A.realized += e.pnlUsd; A.fees += e.feesUsd; A.n++; A.wins += e.pnlUsd > 0; A[e.pnlUsd > 0 ? 'gain' : 'loss'] += Math.abs(e.pnlUsd);
      A.done.unshift({token: p.token, t0: p.t, t1: e.ts, cost: p.cost, pnl: e.pnlUsd, reason: e.reason, score: p.score}); A.done.length = Math.min(A.done.length, 400); note(s, e); break;
    case 'balance_updated': A.curve.push([e.ts, e.balanceUsd]); if (A.curve.length > 2000) A.curve = A.curve.filter((_, i) => i % 2 || i > 1400); break;
  }
  return s;
}
/** Pourquoi le compte ne peut pas acheter, ou rien. */
function blocked(A, K) {
  if (A.frozen) return `poche gelée : ${pct(K.freeze)} du capital perdu`;
  if (A.day && balance(A, K) <= A.day.start * (1 - K.dayLoss)) return `perte de ${pct(K.dayLoss)} aujourd'hui, pause jusqu'à demain`;
  if (A.open.length + A.orders.length >= K.positions) return `déjà ${K.positions} positions ouvertes`;
  if (cash(A, K) - A.orders.length * (K.stake + K.gas) < K.stake + K.gas) return 'plus assez d\'argent fictif';
  return '';
}
const dayOf = (now) => { const d = new Date(now); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
/** Données gardées avec chaque décision, à 4 chiffres : bien assez, et plus léger. */
const tidy = (d) => Object.fromEntries(Object.entries(d).map(([k, v]) => [k, typeof v === 'number' ? +v.toPrecision(4) : v]));
const tokenOf = (c) => ({address: c.mint, symbol: c.sym, ...(c.img ? {imageUrl: c.img} : {})});
const held = (A, mint) => A.open.some((p) => p.token.address === mint) || A.orders.some((o) => o.mint === mint);
/** Crée un événement au format du brief, l'applique à `s`, puis le transmet. */
function tell(s, now, type, fields, K, emit = () => {}) { const e = {id: String(s.id + 1), ts: now, mode: 'paper', type, ...fields}; reduce(s, e, K); emit(e); return e; }

/** Un pas, environ une fois par seconde. `coins` : les memecoins suivis. `emit` reçoit chaque événement, déjà appliqué à `s`. */
function step(s, coins, now, sol, K, emit = () => {}, random = Math.random) {
  if (!(sol > 0)) return s;
  const fire = (type, fields) => tell(s, now, type, fields, K, emit), {rule, luck} = s.accounts, why = (c) => ({score: c.score, signals: points(c.signals, K), data: tidy(c.data)});
  for (const c of coins.values()) {  // ce qu'on voit : score, filtres, prix. Gardé pour pouvoir revoir la session.
    examine(c, now, sol, K); const o = c.out ??= {}, p = price(c), token = tokenOf(c);
    if (c.score !== null && (!(Math.abs(c.score - o.score) < 3) || now - o.scored >= MIN)) { Object.assign(o, {score: c.score, scored: now}); fire('token_scored', {token, ...why(c), ...(c.big ? {big: {...c.big, share: +c.big.share.toFixed(2)}} : {})}); }
    const key = c.checks.map((x) => x.passed).join(); if (key !== o.checks && !c.checks.some((x) => x.passed === null)) { o.checks = key; fire('safety_checked', {token, checks: c.checks, passed: c.passed}); }
    if (c.live && p > 0 && p !== o.price && !(now - o.priced < (held(rule, c.mint) || held(luck, c.mint) ? 5000 : 30000))) { Object.assign(o, {price: p, priced: now}); fire('price_tick', {token, price: p * sol, level: p, reserve: c.Q, sol}); }
  }
  for (const who of ['rule', 'luck']) {
    const A = s.accounts[who];
    for (const p of [...A.open]) {
      const c = coins.get(p.token.address), on = {account: who, positionId: p.id, token: p.token};
      if (!c?.live || !(c.B > 0)) continue;  // prix perdu : on ne décide rien à l'aveugle
      follow(p, c, sol, K);
      if (p.exit) {
        if (now - p.exit.t >= K.latency) { const out = sold(c, p.qty, sol, K); fire('position_closed', {...on, price: p.at * sol, pnlUsd: out.net - p.cost, feesUsd: p.fees + out.fees, costUsd: p.cost, reason: p.exit.why, score: c.score}); }
        continue;
      }
      const trail = p.top >= p.p0 * (1 + K.trailFrom) ? p.top * (1 - K.trailGap) : 0;
      if (trail > p.stop * 1.002) fire('stop_moved', {...on, from: p.stop * sol, to: trail * sol, level: trail, over: trail / p.p0 - 1});
      p.weak = c.score !== null && c.score < K.weak ? p.weak ?? now : null;
      const out = c.Q <= p.Q0 * K.drain ? 'signal : la caisse se vide' : p.at <= p.stop ? (p.stop > p.p0 * (1 - K.stop) * 1.001 ? 'stop suiveur' : 'stop')
        : p.weak && now - p.weak >= K.weakFor ? `signal : score tombé à ${c.score}` : '';
      if (out) p.exit = {t: now, why: out};
    }
    for (const o of A.orders.filter((x) => now - x.t >= K.latency)) {
      A.orders = A.orders.filter((x) => x !== o);
      const c = coins.get(o.mint); if (!c) continue;
      if (!c.live || !c.passed) { const no = c.failed?.detail ?? 'prix ou contrôle perdu'; if (c.failed) (s.told[c.mint] ??= {})[c.failed.name] = now; fire('entry_rejected', {account: who, token: tokenOf(c), reason: `achat annulé au dernier moment : ${no}`, ...why(c)}); continue; }
      const qty = bought(c, K.stake, sol, K), level = price(c), stopLevel = level * (1 - K.stop);
      fire('position_opened', {account: who, positionId: `${who}-${s.id + 1}`, token: tokenOf(c), pool: c.pool, decimals: c.rug.decimals ?? 6, sizeUsd: K.stake, price: level * sol, stop: stopLevel * sol, qty, costUsd: K.stake + K.gas, feesUsd: K.stake * K.fee + K.gas, level, stopLevel, reserve: c.Q, worthUsd: sold(c, qty, sol, K).net, score: o.score, signals: o.signals, data: o.data});
    }
    if (A.day?.d !== dayOf(now)) A.day = {d: dayOf(now), start: balance(A, K)};
    if (!A.frozen && balance(A, K) <= K.capital * (1 - K.freeze)) A.frozen = true;
    if (!A.curve.length || now - A.curve.at(-1)[0] >= MIN) fire('balance_updated', {account: who, balanceUsd: Math.round(balance(A, K) * 100) / 100});
  }
  const seen = [...coins.values()].filter((c) => observed(c, now, K) && c.score !== null).sort((x, y) => y.score - x.score), safe = seen.filter((c) => c.passed);
  const refuse = (c, key, reason) => {  // une même raison n'est redite que toutes les 10 minutes
    const t = s.told[c.mint] ??= {}; if (now - t[key] < 10 * MIN) return;
    t[key] = now; fire('entry_rejected', {token: tokenOf(c), reason: `score ${c.score}, ${reason}`, ...why(c)});
  };
  for (const [mint, t] of Object.entries(s.told)) if (Object.values(t).every((x) => now - x > 60 * MIN)) delete s.told[mint];
  for (const c of seen) {
    if (held(rule, c.mint)) continue;
    if (c.score < K.entry) { refuse(c, 'score', `il en faut ${K.entry} : ${WEAK[Object.entries(c.signals).sort((a, b) => a[1] - b[1])[0][0]]}`); continue; }
    if (!c.passed) { if (c.failed) refuse(c, c.failed.name, `mais ${c.failed.detail}`); continue; }
    if (now - rule.last[c.mint] < K.again) { refuse(c, 'déjà vendu', `mais déjà vendu il y a moins de ${N0.format(K.again / 36e5)} h`); continue; }
    const no = blocked(rule, K); if (no) { refuse(c, no, `mais ${no}`); continue; }
    rule.orders.push({mint: c.mint, t: now, ...why(c)});
    if (blocked(luck, K)) continue;
    const free = safe.filter((x) => !held(luck, x.mint)), others = free.filter((x) => x !== c), pick = others.length ? others : free;
    if (pick.length) { const x = pick[Math.floor(random() * pick.length)]; luck.orders.push({mint: x.mint, t: now, ...why(x)}); }
  }
  s.seen = now;
  return s;
}

/** Rattrape le temps où la page était fermée, pour une position. `rows` : bougies d'une minute [t, o, h, l, c], prix en SOL. */
function catchUp(s, who, p, rows, sol, K, emit = () => {}) {
  const on = {account: who, positionId: p.id, token: p.token}, k = p.Q0 * p.Q0 / p.p0, pool = (x) => ({Q: Math.sqrt(k * x), B: Math.sqrt(k / x)});
  for (const [t, , h, l, last] of rows) {
    if (t < p.t || t < s.seen - MIN) continue;
    const worst = Math.min(l, last);
    if (worst <= p.stop) {  // vendu au plus bas de la minute : le pire
      const out = sold(pool(worst), p.qty, sol, K);
      tell(s, t + MIN, 'position_closed', {...on, price: worst * sol, pnlUsd: out.net - p.cost, feesUsd: p.fees + out.fees, costUsd: p.cost, reason: `${p.stop > p.p0 * (1 - K.stop) * 1.001 ? 'stop suiveur' : 'stop'}, page fermée`}, K, emit); return;
    }
    p.top = Math.max(p.top, h);
    const trail = p.top >= p.p0 * (1 + K.trailFrom) ? p.top * (1 - K.trailGap) : 0;
    if (trail > p.stop * 1.002) tell(s, t + MIN, 'stop_moved', {...on, from: p.stop * sol, to: trail * sol, level: trail, over: trail / p.p0 - 1}, K, emit);
  }
}

/** Une ligne du journal, en français simple. */
function sentence(e) {
  const name = e.token?.symbol ?? '';
  if (e.type === 'position_opened') return {kind: 'achat', name, text: `score ${e.score}. ${usd(e.sizeUsd, 0)} misés, stop à −${pct(1 - e.stop / e.price)}.`};
  if (e.type === 'position_closed') return {kind: 'vente', name, text: `${signed(e.pnlUsd)} (${signed(e.pnlUsd / e.costUsd, pct)}). ${e.reason[0].toUpperCase()}${e.reason.slice(1)}.`, gain: e.pnlUsd};
  if (e.type === 'stop_moved') return {kind: 'stop', name, text: `le stop monte à ${signed(e.over, pct)} du prix d'achat.`};
  if (e.type === 'entry_rejected') return {kind: 'refus', name, text: `${e.reason}.`};
  return {kind: 'info', name: '', text: `${e.message ?? ''}.`};
}

root.Fougue = {tell, tokenOf, price, bought, sold, measure, signals, points, scoreOf, facts, checks, examine, observed, fresh, balance, cash, reduce, blocked, step, catchUp, sentence, LABELS, usd, signed, pct, N0, N1, N2};
if (typeof module !== 'undefined') module.exports = root.Fougue;
})(typeof window !== 'undefined' ? window : globalThis);
