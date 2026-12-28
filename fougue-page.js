/* L'écran de Fougue : relie les vraies données (fougue-direct.js) et les décisions (fougue.js). Tout nom de memecoin est affiché comme
 * simple texte : n'importe qui peut nommer un memecoin comme il veut. */
(function () {
'use strict';
const K = window.FOUGUE, F = window.Fougue, D = window.Direct, C = window.Cartes, R = window.Replay, MIN = 60e3, HOUR = 60 * MIN, KEY = 'fougue-v1', OPENED = Date.now(), {N0, N1, N2, usd, signed, pct} = F, {$, put, el, tie, time, tone, capital, since, few, part} = C;
const LINES = innerWidth > 760 ? 14 : 9;
const S = {state: load(), leader: false, busy: false, pick: null, kind: 'tout', who: '', lines: LINES, open: null, cut: false};

// --- Mémoire : le compte dans ce navigateur, et chaque événement pendant 48 heures pour pouvoir revoir une session ----------
function load() {
  try { const s = JSON.parse(localStorage.getItem(KEY)); if (s?.v === 3 && ['rule', 'luck'].every((w) => Array.isArray(s.accounts?.[w]?.open) && Number.isFinite(s.accounts[w].realized)) && Array.isArray(s.log)) return s; } catch { /* mémoire illisible : on repart de zéro */ }
  return F.fresh(Date.now());
}
let savedAt = 0, saveFailed = false;
function save(force) {
  if (!S.leader || (!force && Date.now() - savedAt < 5000)) return;
  try { localStorage.setItem(KEY, JSON.stringify(S.state)); saveFailed = false; } catch { saveFailed = true; }
  savedAt = Date.now(); flush(!!force);
}
const past = {db: null, wait: [], flying: [], t: 0}, REST = `${KEY}-reste`;
const openPast = () => new Promise((ok) => { try { const r = indexedDB.open('fougue', 1); r.onupgradeneeded = () => r.result.createObjectStore('lots', {keyPath: 'id'}); r.onsuccess = () => ok(r.result); r.onerror = r.onblocked = () => ok(null); } catch { ok(null); } });
/** Une opération sur l'historique. Sans historique (navigation privée), tout le reste marche quand même. */
const ask = (mode, f) => new Promise((ok) => { if (!past.db) return ok(null); try { const t = past.db.transaction('lots', mode), out = {}; f(t.objectStore('lots'), out); t.oncomplete = () => ok(out.value ?? null); t.onerror = t.onabort = () => ok(null); } catch { ok(null); } });
function flush(force = true) { const lot = past.wait; if (!lot.length || (!force && lot.length < 200 && Date.now() - past.t < 20000)) return; past.wait = []; past.t = Date.now(); past.flying = lot; store(lot).then(() => { if (past.flying === lot) past.flying = []; }); }
const store = (lot) => ask('readwrite', (s) => s.put({id: +lot[0].id, last: +lot.at(-1).id, t: lot.at(-1).ts, events: lot}));
/** La page se ferme : l'historique n'a plus le temps d'écrire. Les derniers événements sont posés à côté, et rangés à la réouverture. */
function stash() { if (!S.leader) return; const lot = [...past.flying, ...past.wait]; try { if (lot.length) localStorage.setItem(REST, JSON.stringify(lot)); } catch { /* plus de place : le replay perdra quelques secondes */ } }
async function unstash() { try { const lot = JSON.parse(localStorage.getItem(REST)) ?? [], last = (await lastLot())?.last ?? 0, left = lot.filter((e) => +e.id > last); if (left.length) await store(left); localStorage.removeItem(REST); } catch { /* reste illisible : ignoré */ } }
/** Photo du compte : le point de départ d'un replay. */
const snap = () => { flush(); return ask('readwrite', (s) => s.put({id: S.state.id + 0.5, last: S.state.id, t: Date.now(), snap: structuredClone(S.state)})); };
const allLots = () => ask('readonly', (s, out) => { s.getAll().onsuccess = (e) => { out.value = e.target.result; }; });
const lastLot = () => ask('readonly', (s, out) => { s.openCursor(null, 'prev').onsuccess = (e) => { out.value = e.target.result?.value; }; });
const prune = () => ask('readwrite', (s) => { s.openCursor().onsuccess = (e) => { const c = e.target.result; if (c && c.value.t < Date.now() - 48 * HOUR) { c.delete(); c.continue(); } }; });

// --- Décider ----------------------------------------------------------------------------------------
const MONEY = ['position_opened', 'position_closed']; let last = 0, news = false;
const emit = (e) => { past.wait.push(e); if (MONEY.includes(e.type)) save(true); if (MONEY.includes(e.type) || e.type === 'entry_rejected') news = true; };
const followed = () => [...D.coins.values()].filter((c) => c.vaults && c.B > 0);
async function beat(gap = 1000) {
  const now = Date.now(), {rule, luck} = S.state.accounts;
  if (!S.leader || S.busy || now - last < gap || now - D.solAt > MIN || !(D.sol > 0)) return;
  last = now;
  if (now - S.state.seen > 90000 && (rule.open.length || luck.open.length)) {  // page rouverte : rejoue les minutes manquées
    S.busy = true;
    try {
      for (const who of ['rule', 'luck']) for (const p of [...S.state.accounts[who].open]) {
        const rows = await D.candles(p.pool), at = rows.find((r) => r[0] >= p.t - 2 * MIN), k = at ? 10 ** Math.round(Math.log10(p.p0 / at[4])) : 1;  // même prix, à un nombre de décimales près
        F.catchUp(S.state, who, p, rows.map(([t, ...v]) => [t, ...v.map((x) => x * k)]), D.sol, K, emit);
      }
    } finally { S.state.seen = Date.now(); S.busy = false; save(true); }
    return;
  }
  const coins = followed();
  for (const c of D.coins.values()) if (c.isNew) { delete c.isNew; F.tell(S.state, now, 'pool_detected', {token: F.tokenOf(c), liquidityUsd: Math.round(c.reserve ?? 0), createdAt: c.born}, K, emit); }
  F.step(S.state, new Map(coins.map((c) => [c.mint, c])), now, D.sol, K, emit);
  const cut = coins.length > 0 && !coins.some((c) => c.live); if (cut !== S.cut && now - OPENED > 30000) { S.cut = cut; F.tell(S.state, now, 'bot_error', {message: cut ? 'Connexion à Solana perdue : aucune décision, reprise automatique' : 'Connexion à Solana retrouvée'}, K, emit); news = true; }
  // Un memecoin refusé par un filtre laisse sa place pendant une demi-heure, un par candidat qui attend.
  const keep = new Set([...D.keep(), S.pick]); let places = D.waiting(); for (const c of coins) if (places > 0 && c.failed && F.observed(c, now, K) && now - c.from > K.observe + 2 * MIN && !keep.has(c.mint)) { places--; D.rest(c, 30 * MIN); }
  save(); if (news && !document.hidden && !view.replay) { news = false; paint(); }
}

// --- Choisir ce qu'on montre --------------------------------------------------------------------------
/** Ce que l'écran montre : le direct, ou une session rejouée. Les décisions, elles, ne regardent que le direct. */
const live = {replay: false, get state() { return S.state; }, get now() { return Date.now(); }, get sol() { return D.sol; }, get births() { return D.births; }, list: followed, coin: (mint) => D.coins.get(mint)};
let view = live;
const mine = () => view.state.accounts.rule, heldBy = (mint) => mine().open.find((p) => p.token.address === mint);
/** Le memecoin montré dans les cartes : celui qu'on a touché, sinon une position, sinon le meilleur score. */
function picked() {
  const on = (mint) => { const c = view.coin(mint); return c?.vaults && c.B > 0 ? c : null; };
  return on(S.pick) ?? mine().open.map((p) => on(p.token.address)).find(Boolean) ?? view.list().filter((x) => x.data).sort((a, b) => (b.score ?? -1) - (a.score ?? -1))[0] ?? null;
}
const choose = (mint, keep) => { S.pick = S.pick === mint && !keep ? null : mint; paint(); };
/** Depuis la créature : montre le détail, et y descend sur un téléphone. */
const show = (mint) => { choose(mint, true); if (innerWidth <= 760) $('follow').scrollIntoView({behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth', block: 'start'}); };
function badge(c) { const b = el('span', 'coin'), text = () => b.replaceChildren(String(c.sym).slice(0, 2)); if (c.img) { const i = new Image(); i.alt = ''; i.referrerPolicy = 'no-referrer'; i.src = c.img; i.onerror = text; b.append(i); } else text(); return b; }
/** Garde une ligne par clé, dans l'ordre voulu, sans tout recréer : un clic ou une lecture en cours n'est pas perdu. */
function lines(ul, list, keyOf, make, update) {
  const old = ul.rows ??= new Map(), want = list.map((x) => { const k = keyOf(x); let r = old.get(k); if (!r) { r = make(x); old.set(k, r); } update(r, x); return r.li; });
  for (const k of old.keys()) if (!list.some((x) => keyOf(x) === k)) old.delete(k);
  if (want.length !== ul.children.length || want.some((li, i) => ul.children[i] !== li)) ul.replaceChildren(...want);
}

// --- Cartes -------------------------------------------------------------------------------------------
let order = [], sortedAt = 0;
function paintPools(now, chosen) {
  const all = view.list(), ul = $('pools'), A = mine();
  if (Math.abs(now - sortedAt) > 5000 || order.length < Math.min(8, all.length)) { sortedAt = now; order = [...all].sort((a, b) => !!heldBy(b.mint) - !!heldBy(a.mint) || (b.score ?? -1) - (a.score ?? -1) || a.born - b.born).map((c) => c.mint); }
  const list = order.map((m) => view.coin(m)).filter((c) => all.includes(c)).slice(0, 8);
  put($('found'), all.length ? `${all.length} suivis` : ''); $('born').hidden = !view.state.found; put($('born'), `${N0.format(A.n + A.open.length)} achetés sur ${N0.format(view.state.found)} trouvés.${view.births ? ` ${N0.format(view.births)} créés sur pump.fun depuis l'ouverture.` : ''}`);
  if (!list.length) { ul.rows?.clear(); if (!ul.querySelector('.none')) ul.replaceChildren(el('li', 'none', 'Les premiers arrivent dans quelques secondes.')); return; }
  lines(ul, list, (c) => c.mint, (c) => {
    const li = el('li'), b = el('button'), n = el('span', 'n'), name = el('span', 'cut'), age = el('span', 'm'), score = el('span', 'm s'), meter = el('span', 'meter'), bar = el('i');
    meter.append(bar); n.append(name, age); b.append(el('span', 'coin'), n, score, meter); b.addEventListener('click', () => choose(c.mint)); li.append(b); return {li, b, name, age, score, bar};
  }, (r, c) => {
    if (r.img !== c.img + c.sym) { r.img = c.img + c.sym; r.b.firstChild.replaceWith(badge(c)); } const none = c.score === null || c.score === undefined;
    put(r.name, c.sym); put(r.age, c.born ? since(now - c.born) : ''); put(r.score, none ? '…' : c.score); r.bar.style.width = `${none ? 0 : c.score}%`; r.bar.className = c.score >= K.entry ? 'ok' : ''; r.b.setAttribute('aria-pressed', c === chosen); r.b.title = c.name || c.sym;
  });
}
function paintFilters(c) {
  put($('fname'), c?.sym ?? ''); const ul = $('filters'), list = c?.checks ?? [], key = JSON.stringify(list); if (ul.key === key) return; ul.key = key;
  if (!list.length) return ul.replaceChildren(el('li', 'none', 'En attente d\'un memecoin à contrôler.'));
  ul.replaceChildren(...list.map((x) => {
    const li = el('li', x.passed === null ? 'wait' : x.passed ? 'yes' : 'no'), name = el('span', 'f', x.name), sw = el('span', 'switch'); sw.setAttribute('role', 'img'); sw.setAttribute('aria-label', x.passed === null ? 'pas encore vérifié' : x.passed ? 'réussi' : 'échec');
    if (x.passed) name.append(el('i', '', x.value)); li.append(name, sw); if (x.passed === false) li.append(el('small', '', capital(x.detail))); li.title = capital(x.detail); return li;
  }));
}
function paintScore(c, now) {
  const ul = $('five'), left = c ? Math.ceil((K.observe - (c.from ? now - c.from : 0)) / 1000) : 0, none = !c || c.score === null || c.score === undefined; put($('sname'), c?.sym ?? '');
  put($('total'), none ? '…' : `${c.score} / 100`); $('total').className = !none && c.score >= K.entry ? 'up' : '';
  if (!c?.data) { ul.rows?.clear(); if (!ul.querySelector('.none')) ul.replaceChildren(el('li', 'none', 'En attente d\'un memecoin à noter.')); return; }
  const pts = F.points(c.signals, K), facts = F.facts(c.data); if (c.data.in1 === null && left > 0) facts.inflow = `observation, encore ${left} s`;
  lines(ul, Object.entries(K.weights), ([k]) => k, ([k]) => { const li = el('li'), p = el('p'), v = el('span', 'm'), meter = el('span', 'meter'), bar = el('i'), fact = el('small'); p.append(el('span', '', F.LABELS[k]), v); meter.append(bar); li.append(p, meter, fact); return {li, v, bar, fact}; },
    (r, [k, w]) => { put(r.v, pts[k] === null ? `… / ${w}` : `${N1.format(pts[k])} / ${w}`); r.bar.style.width = `${100 * (pts[k] ?? 0) / w}%`; put(r.fact, capital(facts[k])); });
}
/** Position suivie, ou memecoin suivi : courbe, prix d'achat, et stop qui monte. */
function paintFollow(c, now) {
  const A = mine(), p = c && heldBy(c.mint), discs = $('discs'), open = [...A.open].sort((a, b) => a.t - b.t); put($('ftitle'), p ? 'Position suivie' : 'Memecoin suivi'); put($('ftoken'), c?.sym ?? '');
  discs.hidden = !open.length || (open.length === 1 && !!p);
  lines(discs, open, (x) => x.id, (x) => { const li = el('li'), b = el('button'); b.append(badge({sym: x.token.symbol, img: x.token.imageUrl})); b.addEventListener('click', () => choose(x.token.address, true)); li.append(b); return {li, b}; },
    (r, x) => { const gain = x.now / x.cost - 1, text = `${x.token.symbol}, ${signed(gain, part)}`; r.b.className = gain >= 0 ? 'win' : 'lose'; r.b.setAttribute('aria-pressed', x === p); if (r.b.title !== text) { r.b.title = text; r.b.setAttribute('aria-label', text); } });
  const nums = $('fnums'), cell = (i, label, v, cls = '') => { const b = nums.children[i]; put(b.firstChild, label); put(b.lastChild, v); b.lastChild.className = cls; }, sol = view.sol;
  if (!c) { put($('fgain'), '…'); put($('fsub'), 'En attente d\'un memecoin.'); $('track').replaceChildren(); return; }
  if (p) {
    const gain = p.now / p.cost - 1; put($('fgain'), signed(gain, part)); $('fgain').className = tone(gain); put($('fsub'), p.exit ? 'Vente en cours' : !c.live ? 'Prix perdu, reconnexion' : `${signed(p.now - p.cost)}, depuis ${since(now - p.t)}`);
    C.track($('track'), [...p.path, [now, p.at, p.stop]].map(([t, x, stop]) => [t, x * sol, stop * sol]), p.p0 * sol, p.at - p.p0); cell(0, 'Achat', few(p.p0 * sol)); cell(1, 'Prix', few(p.at * sol)); cell(2, `Stop ${signed(p.stop / p.p0 - 1, pct)}`, few(p.stop * sol), 'down');
  } else {
    const first = c.tape[0], gain = first ? F.price(c) / first.p - 1 : 0; put($('fgain'), signed(gain, part) || '…'); $('fgain').className = tone(gain); put($('fsub'), first ? `Pas acheté. Le prix depuis ${since(now - first.t)}.` : '');
    C.track($('track'), [...c.tape.map((x) => [x.t, x.p * sol]), [now, F.price(c) * sol]], 0, gain); cell(0, 'Prix', few(F.price(c) * sol)); cell(1, 'Caisse', usd(c.pool$ ?? 0, 0)); cell(2, 'Score', c.score ?? '…');
  }
}
function paintWhales(c) {
  const top = c?.data?.top10 ?? null, b = c?.big; put($('wname'), c?.sym ?? ''); C.dial($('dial'), top === null ? null : Math.min(100, top));
  put($('wtext'), top === null ? 'Vérification des porteurs en cours.' : tie(`Les 10 premiers ont ${N0.format(top)} % des jetons.`)); put($('wbig'), top === null ? '' : b ? tie(`À ${time(b.t).slice(0, 5)}, ${b.buy ? 'achat' : 'vente'} de ${N1.format(b.share)} % des jetons d'un coup.`) : 'Aucun gros mouvement vu.');
}
function paintStake() {
  const A = mine(), used = A.open.reduce((s, p) => s + p.cost, 0) / Math.max(1, F.balance(A, K)), last = [...A.open.map((p) => [p.t, p.token.symbol]), ...A.done.slice(0, 5).map((d) => [d.t0, d.token.symbol])].sort((a, b) => b[0] - a[0])[0];
  put($('stake'), usd(K.stake, 0)); put($('engaged'), `${N0.format(100 * used)} % du solde engagé`); put($('laststake'), last ? `Dernière mise : ${last[1]}, à ${time(last[0]).slice(0, 5)}.` : 'Aucune mise pour l\'instant.'); C.gauge($('gauge'), used);
}
function paintPast(now) {
  const A = mine(); put($('exitat'), A.done[0] ? time(A.done[0].t1) : ''); C.ticket($('ticket'), A.done[0]); C.minis($('minis'), view.list(), now, choose); C.bars($('bars'), A.done, A.open); const [win, lose] = C.hours($('stack'), A.done, now); put($('gains'), win ? signed(win) : ''); put($('losses'), lose ? signed(-lose) : '');
}
const KINDS = {tout: 'Tout', achat: 'Achats', vente: 'Ventes', stop: 'Stops', refus: 'Refus'};
function paintLog() {
  const log = view.state.log.filter((e) => (e.account ?? 'rule') === 'rule'), key = [log[0]?.id, log.length, S.kind, S.who, S.lines, S.open].join('|'); if (S.shown === key) return; S.shown = key;
  for (const b of $('tools').querySelectorAll('button')) b.setAttribute('aria-pressed', b.dataset.kind === S.kind);
  const names = new Map(); for (const e of log) if (e.token) names.set(e.token.address, e.token.symbol); const twice = [...names.values()].filter((n, i, a) => a.indexOf(n) !== i), who = $('who'), want = [['', 'Tous les memecoins'], ...[...names].map(([a, n]) => [a, twice.includes(n) ? `${n} (${a.slice(0, 4)}…)` : n]).sort((a, b) => a[1].localeCompare(b[1]))];
  if (who.key !== JSON.stringify(want)) { who.key = JSON.stringify(want); who.replaceChildren(...want.map(([v, text]) => { const o = el('option', '', text); o.value = v; return o; })); who.value = S.who; if (who.value !== S.who) { S.who = ''; who.value = ''; } }
  const all = log.map((e) => [e, F.sentence(e)]).filter(([e, l]) => (S.kind === 'tout' || l.kind === S.kind) && (!S.who || e.token?.address === S.who)), show = all.slice(0, S.lines); put($('count'), all.length ? `${N0.format(all.length)} ligne${all.length > 1 ? 's' : ''}` : ''); $('more').hidden = all.length <= S.lines;
  $('log').replaceChildren(...(show.length ? show.map(([e, l]) => {
    const li = el('li'), b = el('button'), p = el('p'); if (l.name) p.append(el('b', '', l.name), ', '); p.append(tie(l.text)); b.append(el('span', 'm dim', time(e.ts)), el('span', `tag ${l.kind}`, l.kind.toUpperCase()), p); li.append(b);
    if (!e.signals || !e.data) { b.style.cursor = 'default'; return li; }
    b.setAttribute('aria-expanded', S.open === e.id); b.addEventListener('click', () => { S.open = S.open === e.id ? null : e.id; paint(); });
    if (S.open === e.id) { const sub = el('div', 'sub'), facts = F.facts(e.data); for (const [k, w] of Object.entries(K.weights)) { const row = el('span'); row.append(F.LABELS[k], el('span', 'm', `${e.signals[k] === null ? '…' : N1.format(e.signals[k])} / ${w}`), el('em', '', facts[k])); sub.append(row); } b.append(sub); }
    return li;
  }) : [el('li', 'none', log.length ? 'Rien pour ce choix.' : 'Aucune décision pour l\'instant : Fougue observe chaque memecoin 3 minutes avant de se prononcer.')]));
}

// --- La scène : le solde, et la créature ------------------------------------------------------------------
const model = {mood: 'calme', curve: [[view.state.since, K.capital], [view.now, K.capital]], capital: K.capital, holds: [], scans: []};
/** L'humeur de Fougue, et la phrase qui l'explique. */
function mood(now, all, best) {
  const A = mine(), stop = F.blocked(A, K), recent = A.done.filter((d) => now - d.t1 < HOUR), sum = recent.reduce((s, d) => s + d.pnl, 0), n = A.open.length;
  if (all.length && !all.some((c) => c.live)) return ['alerte', 'En alerte : connexion à Solana perdue, elle ne décide plus rien.'];
  if (stop && !/positions/.test(stop)) return ['alerte', `En alerte : ${stop}.`];
  if (sum < -0.01 * K.capital) return ['alerte', `En alerte : ${signed(sum)} sur les ventes de la dernière heure.`];
  if (n) return ['active', `Active : elle tient ${n} position${n > 1 ? 's' : ''}, ${signed(A.open.reduce((s, p) => s + p.now - p.cost, 0))} si elle vendait maintenant.`];
  if (recent.length) return ['active', `Active : ${signed(sum)} sur les ventes de la dernière heure.`];
  return ['calme', all.length ? `Calme : elle observe ${all.length} memecoin${all.length > 1 ? 's' : ''}.${best ? ` Le plus proche d'un achat : ${best.sym}, score ${best.score}.` : ''}` : 'Calme : elle cherche des memecoins qui bougent.'];
}
function paintScene(now) {
  const A = mine(), v = F.balance(A, K), gain = Math.round(100 * (v - K.capital)) / 100, all = view.list(), rated = all.filter((c) => c.live && c.checks && !c.failed && !heldBy(c.mint)).sort((a, b) => (b.score ?? -1) - (a.score ?? -1)), stop = F.blocked(A, K);
  put($('balance'), usd(v)); $('balance').style.setProperty('--len', $('balance').textContent.length); put($('gain'), gain ? `${signed(gain)} (${signed(gain / K.capital, (x) => `${N2.format(100 * x)} %`)}) depuis le départ` : 'Aucun gain ni perte pour l\'instant'); $('gain').className = `m ${tone(gain)}`; put($('luck'), `Témoin au hasard : ${usd(F.balance(view.state.accounts.luck, K))}`);
  put($('won'), `${A.wins} sur ${A.n}`); put($('rate'), A.n ? `${N0.format(100 * A.wins / A.n)} %` : '—'); put($('slots'), `${A.open.length} sur ${K.positions}`);
  const step = Math.ceil(A.curve.length / 240) || 1; model.curve = [[view.state.since, K.capital], ...A.curve.filter((_, i) => i % step === 0), [now, v]];
  model.holds = A.open.map((p) => ({key: p.token.address, sym: p.token.symbol, img: p.token.imageUrl, gain: p.now / p.cost - 1})); model.scans = rated.slice(0, 4).map((c) => ({key: c.mint, sym: c.sym, img: c.img, score: c.score}));
  const [m, text] = mood(now, all, rated.find((c) => c.score !== null && c.score !== undefined)); model.mood = m; put($('mood'), tie(text));
  put($('when'), view.replay ? `Solde fictif, à ${time(now)}` : 'Solde fictif');
  const no = view.replay ? '' : saveFailed ? 'Le navigateur refuse d\'enregistrer : cette session sera perdue en fermant la page.' : S.leader && stop && !/positions/.test(stop) ? `${capital(stop)}.` : ''; $('alarm').hidden = !no; put($('alarm'), no);
}
/** Étiquette sous la souris : un memecoin, ou le solde à un moment. */
function readScene(x, y, what) {
  const tag = $('read'); if (!what) { tag.hidden = true; return; } tag.hidden = false;
  if (Array.isArray(what)) { const t = new Date(what[0]), day = t.toDateString() === new Date().toDateString() ? '' : `${t.toLocaleDateString('fr-FR', {day: 'numeric', month: 'short'})} `; put(tag, `${day}${time(what[0]).slice(0, 5)}, ${usd(what[1])}`); }
  else put(tag, `${what.sym}${what.gain !== undefined ? `, ${signed(what.gain, part)}` : ''}`);
  const W = $('stage').clientWidth, w = tag.offsetWidth / 2 + 8; tag.style.left = `${Math.min(W - w, Math.max(w, x))}px`; tag.style.top = `${y}px`;
}
function paint() {
  const now = view.now, all = view.list(), up = all.some((c) => c.live), c = picked();
  $('status').className = view.replay ? 'again' : up ? 'on' : all.length || D.retry ? 'off' : '';
  put($('state'), view.replay ? `Replay du ${new Date(now).toLocaleDateString('fr-FR', {day: 'numeric', month: 'short'})}` : S.busy ? 'Rattrapage des minutes manquées…' : !S.leader ? 'Déjà ouverte dans un autre onglet' : up ? `En direct, ${all.filter((x) => x.live).length} suivis` : all.length || D.retry ? 'Déconnectée, reconnexion…' : 'Connexion…'); put($('clock'), `${new Date(now).toISOString().slice(11, 19)} UTC`);
  paintScene(now); paintPools(now, c); paintFilters(c); paintFollow(c, now); paintWhales(c); paintStake(); paintPast(now); paintScore(c, now); paintLog(); if (view.replay) paintBar();
}

// --- Revoir une session ----------------------------------------------------------------------------------
const SPEEDS = [1, 5, 20], dayName = (t) => { const d = new Date(t), today = new Date(), gap = Math.round((new Date(today).setHours(12, 0, 0, 0) - new Date(t).setHours(12, 0, 0, 0)) / 864e5); return gap === 0 ? 'Aujourd\'hui' : gap === 1 ? 'Hier' : d.toLocaleDateString('fr-FR', {day: 'numeric', month: 'short'}); }, hm = (t) => time(t).slice(0, 5), many = (n, word) => `${n || 'aucun'} ${word}${n > 1 ? 's' : ''}`.replace('aucun vente', 'aucune vente');
/** La liste des sessions gardées dans ce navigateur, la plus récente d'abord. */
async function openSessions() {
  const box = $('sessions'), ul = $('slist'); box.hidden = false; $('rewind').setAttribute('aria-expanded', 'true'); ul.replaceChildren(el('li', 'none', 'Lecture des sessions…')); flush(); await new Promise((r) => setTimeout(r, 30));
  const list = R.sessions(await allLots() ?? [], K).reverse(); S.sessions = list;
  ul.replaceChildren(...(list.length ? list.map((s, i) => {
    const li = el('li'), b = el('button'), gain = Math.round(100 * (s.end - s.start)) / 100, now = i === 0 && Date.now() - s.to < 2 * MIN, p = el('span'); p.append(el('b', '', `${dayName(s.from)}, de ${hm(s.from)} à ${now ? 'maintenant' : hm(s.to)}`), el('small', '', `${since(s.to - s.from)}, ${many(s.buys, 'achat')}, ${many(s.sells, 'vente')}`));
    b.append(p, el('span', `m ${tone(gain)}`, gain ? signed(gain) : usd(0))); b.addEventListener('click', () => startReplay(s)); li.append(b); return li;
  }) : [el('li', 'none', 'Aucune session à revoir pour l\'instant. Garde la page ouverte au moins une minute.')]));
}
function closeSessions() { $('sessions').hidden = true; $('rewind').setAttribute('aria-expanded', 'false'); }
let lastTick = 0;
function startReplay(s) {
  closeSessions(); view = R.play(s, K); S.pick = null; S.shown = ''; sortedAt = 0; order = []; lastTick = Date.now(); $('bar').hidden = false; document.body.classList.add('replaying');
  const span = Math.max(1, s.to - s.from); $('marks').replaceChildren(...s.trades.map((t) => { const i = el('i', t.sold ? (t.pnl > 0 ? 'win' : 'lose') : 'buy'); i.style.left = `${100 * (t.t - s.from) / span}%`; i.title = `${hm(t.t)}, ${t.sold ? 'vente' : 'achat'} ${t.sym}`; return i; }));
  scrollTo({top: 0}); paint();
}
function stopReplay() { view = live; S.pick = null; S.shown = ''; sortedAt = 0; order = []; $('bar').hidden = true; document.body.classList.remove('replaying'); paint(); }
function paintBar() {
  const v = view, span = Math.max(1, v.to - v.from), next = v.next(), r = $('seek'), over = v.now >= v.to; for (const b of $('speeds').children) b.setAttribute('aria-pressed', +b.dataset.x === v.speed);
  $('play').setAttribute('aria-label', over ? 'Rejouer' : v.playing ? 'Pause' : 'Lecture'); $('playicon').setAttribute('d', over ? 'M12 5a7 7 0 1 1-6.6 4.7M12 1.5V8.5L8 5Z' : v.playing ? 'M8 5V19M16 5V19' : 'M8 5L18 12L8 19Z');
  const at = String(Math.round(1000 * (v.now - v.from) / span)); if (r.value !== at) r.value = at; r.setAttribute('aria-valuetext', time(v.now)); r.style.setProperty('--at', `${at / 10}%`); put($('at'), `${time(v.now)} sur ${time(v.to)}`); $('next').disabled = next === null;
}
setInterval(() => { const now = Date.now(), ms = Math.min(1000, now - lastTick); lastTick = now; if (!view.replay || document.hidden || !view.playing) return; view.tick(ms); paint(); }, 100);

// --- Départ ------------------------------------------------------------------------------------------------
{ let d = ''; for (let i = 0; i <= 60; i++) { const a = Math.PI / 2 - i / 60 * Math.PI * 3.6, r = 9.6 * (1 - i / 60 * 0.86); d += `${i ? 'L' : ''}${(18 + Math.cos(a) * r).toFixed(2)} ${(11.4 + Math.sin(a) * r).toFixed(2)}`; } $('logo').setAttribute('d', `M12 32.5C16 29.5 18 26 ${d}`); }
for (const [k, label] of Object.entries(KINDS)) { const b = el('button', '', label); b.dataset.kind = k; b.addEventListener('click', () => { S.kind = k; S.lines = LINES; paint(); }); $('who').before(b); }
$('who').addEventListener('change', (e) => { S.who = e.target.value; S.lines = LINES; paint(); }); $('more').addEventListener('click', () => { S.lines += 25; paint(); });
$('reset').addEventListener('click', (e) => {
  const b = e.currentTarget; if (b.dataset.sure !== '1') { b.dataset.sure = '1'; put(b, 'Tout effacer ? Touche encore'); setTimeout(() => { b.dataset.sure = ''; put(b, 'Recommencer à 1 000 $'); }, 4000); return; }
  b.dataset.sure = ''; put(b, 'Recommencer à 1 000 $'); if (!S.leader) return; S.state = F.fresh(Date.now()); past.wait = []; past.flying = []; localStorage.removeItem(REST); ask('readwrite', (s) => s.clear()).then(snap); S.shown = ''; save(true); paint();
});
const scene = window.Scene.mount($('scene'), model, {clear: () => { const top = $('stage').getBoundingClientRect().top; return Math.max(...['money', 'stats'].map((x) => $(x).getBoundingClientRect().bottom - top)); }, onPick: show, onRead: readScene});
$('rewind').addEventListener('click', () => { if ($('sessions').hidden) openSessions(); else closeSessions(); }); $('sclose').addEventListener('click', closeSessions); $('back').addEventListener('click', stopReplay);
for (const x of SPEEDS) { const b = el('button', '', `x${x}`); b.dataset.x = x; b.setAttribute('aria-label', `Vitesse ${x}`); b.addEventListener('click', () => { if (view.replay) { view.speed = x; if (view.now < view.to) view.playing = true; paint(); } }); $('speeds').append(b); }
$('play').addEventListener('click', () => { if (!view.replay) return; if (view.now >= view.to) { view.seek(view.from); view.playing = true; } else view.playing = !view.playing; paint(); });
$('seek').addEventListener('input', (e) => { if (!view.replay) return; view.seek(view.from + e.target.value / 1000 * (view.to - view.from)); paint(); });
$('next').addEventListener('click', () => { const t = view.replay ? view.next() : null; if (t !== null) { view.seek(t); paint(); } });
for (const x of ['money', 'stats']) new ResizeObserver(() => scene.fit()).observe($(x));  // un texte qui passe sur deux lignes repousse les jetons
D.keep = () => ['rule', 'luck'].flatMap((w) => [...S.state.accounts[w].open.map((p) => p.token.address), ...S.state.accounts[w].orders.map((o) => o.mint)]);
let soon = 0;  // un échange : décider et afficher dans le tiers de seconde
D.onFound = (c) => { c.isNew = true; }; D.onChange = () => { soon ||= setTimeout(async () => { soon = 0; await beat(0); if (!document.hidden && !view.replay) paint(); }, Math.max(0, 330 - (Date.now() - last))); };
const recall = () => { for (const w of ['rule', 'luck']) for (const p of S.state.accounts[w].open) D.meet(p.token.address, p.pool, {sym: p.token.symbol, img: p.token.imageUrl ?? '', born: p.t - HOUR, dec: p.dec ?? 6, isNew: false}); };
addEventListener('pagehide', () => { stash(); save(true); }); document.addEventListener('visibilitychange', () => { if (document.hidden) save(true); else paint(); });
/** Un seul onglet à la fois décide : les autres regardent. */
const lead = async () => { past.db = await openPast(); await unstash(); const lot = await lastLot(); S.state = load(); S.state.id = Math.max(S.state.id, lot?.last ?? 0); S.leader = true; S.shown = ''; recall(); prune(); snap(); setInterval(() => { prune(); snap(); }, HOUR); return new Promise(() => {}); };
if (navigator.locks) navigator.locks.request(KEY, lead); else lead();
setInterval(() => { if (!S.leader) { S.state = load(); S.shown = ''; } }, 4000);
if (location.hash === '#essai') window.essai = {S, K, F, D, C, R, model, scene, past, view: () => view, snap, allLots, paint, beat, load, save, picked, ask, lastLot, flush};
recall(); D.start(); setInterval(beat, 1000); setInterval(() => { if (!document.hidden && !view.replay) paint(); }, 500); paint();
})();
