/* L'écran de Fougue : relie les vraies données (fougue-direct.js) et les décisions (fougue.js). Tout nom de memecoin est affiché comme
 * simple texte : n'importe qui peut nommer un memecoin comme il veut. */
(function () {
'use strict';
const K = window.FOUGUE, F = window.Fougue, D = window.Direct, MIN = 60e3, HOUR = 60 * MIN, KEY = 'fougue-v1', OPENED = Date.now(), {N0, N1, N2, usd, signed, pct} = F;
const $ = (id) => document.getElementById(id), put = (e, text) => { if (e.textContent !== String(text)) e.textContent = text; };
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const time = (t) => new Date(t).toLocaleTimeString('fr-FR', {hour: '2-digit', minute: '2-digit', second: '2-digit'}), tone = (x) => x > 0 ? 'up' : x < 0 ? 'down' : '', capital = (s) => s[0].toUpperCase() + s.slice(1);
const since = (ms) => ms < MIN ? `${Math.max(0, Math.round(ms / 1000))} s` : ms < HOUR ? `${Math.floor(ms / MIN)} min` : ms < 48 * HOUR ? `${Math.floor(ms / HOUR)} h` : `${Math.floor(ms / 24 / HOUR)} j`;
const few = (x) => x >= 1 ? N2.format(x) : x > 0 ? new Intl.NumberFormat('fr-FR', {maximumSignificantDigits: 4}).format(x) : '0';
const S = {state: load(), leader: false, busy: false, pick: null, kind: 'tout', who: '', lines: 9, open: null, cut: false};

// --- Mémoire : le compte dans ce navigateur, et chaque événement pendant 48 heures pour pouvoir revoir une session ----------
function load() {
  try { const s = JSON.parse(localStorage.getItem(KEY)); if (s?.v === 3 && ['rule', 'luck'].every((w) => Array.isArray(s.accounts?.[w]?.open) && Number.isFinite(s.accounts[w].realized)) && Array.isArray(s.log)) return s; } catch { /* mémoire illisible : on repart de zéro */ }
  return F.fresh(Date.now());
}
let savedAt = 0, saveFailed = false;
function save(force) {
  if (!S.leader || (!force && Date.now() - savedAt < 5000)) return;
  try { localStorage.setItem(KEY, JSON.stringify(S.state)); saveFailed = false; } catch { saveFailed = true; }
  savedAt = Date.now(); flush();
}
const past = {db: null, wait: []};
const openPast = () => new Promise((ok) => { try { const r = indexedDB.open('fougue', 1); r.onupgradeneeded = () => r.result.createObjectStore('lots', {keyPath: 'id'}); r.onsuccess = () => ok(r.result); r.onerror = r.onblocked = () => ok(null); } catch { ok(null); } });
/** Une opération sur l'historique. Sans historique (navigation privée), tout le reste marche quand même. */
const ask = (mode, f) => new Promise((ok) => { if (!past.db) return ok(null); try { const t = past.db.transaction('lots', mode), out = {}; f(t.objectStore('lots'), out); t.oncomplete = () => ok(out.value ?? null); t.onerror = t.onabort = () => ok(null); } catch { ok(null); } });
function flush() { const lot = past.wait; if (!lot.length) return; past.wait = []; ask('readwrite', (s) => s.put({id: +lot[0].id, last: +lot.at(-1).id, t: lot.at(-1).ts, events: lot})); }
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
  for (const c of D.coins.values()) if (c.isNew) { delete c.isNew; F.tell(S.state, now, 'pool_detected', {token: F.tokenOf(c), liquidityUsd: Math.round(c.reserve ?? 0)}, K, emit); }
  F.step(S.state, new Map(coins.map((c) => [c.mint, c])), now, D.sol, K, emit);
  const cut = coins.length > 0 && !coins.some((c) => c.live); if (cut !== S.cut && now - OPENED > 30000) { S.cut = cut; F.tell(S.state, now, 'bot_error', {message: cut ? 'Connexion à Solana perdue : aucune décision, reprise automatique' : 'Connexion à Solana retrouvée'}, K, emit); news = true; }
  // Un memecoin refusé par un filtre laisse sa place pendant une demi-heure, un par candidat qui attend.
  const keep = new Set([...D.keep(), S.pick]); let places = D.waiting(); for (const c of coins) if (places > 0 && c.failed && F.observed(c, now, K) && now - c.from > K.observe + 2 * MIN && !keep.has(c.mint)) { places--; D.rest(c, 30 * MIN); }
  save(); if (news && !document.hidden) { news = false; paint(); }
}

// --- Choisir ce qu'on montre --------------------------------------------------------------------------
const mine = () => S.state.accounts.rule, heldBy = (mint) => mine().open.find((p) => p.token.address === mint);
/** Le memecoin montré dans les cartes : celui qu'on a touché, sinon une position, sinon le meilleur score. */
function picked() {
  const on = (mint) => { const c = D.coins.get(mint); return c?.vaults && c.B > 0 ? c : null; };
  return on(S.pick) ?? mine().open.map((p) => on(p.token.address)).find(Boolean) ?? followed().filter((x) => x.data).sort((a, b) => (b.score ?? -1) - (a.score ?? -1))[0] ?? null;
}
const choose = (mint) => { S.pick = S.pick === mint ? null : mint; paint(); };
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
  const all = followed(), ul = $('pools'), A = mine();
  if (now - sortedAt > 5000 || order.length < Math.min(10, all.length)) { sortedAt = now; order = [...all].sort((a, b) => !!heldBy(b.mint) - !!heldBy(a.mint) || (b.score ?? -1) - (a.score ?? -1) || a.born - b.born).map((c) => c.mint); }
  const list = order.map((m) => D.coins.get(m)).filter((c) => c?.vaults && c.B > 0).slice(0, 10);
  put($('found'), all.length ? `${all.length} suivis` : ''); $('born').hidden = !S.state.found; put($('born'), `${N0.format(A.n + A.open.length)} achetés sur ${N0.format(S.state.found)} trouvés.${D.births ? ` ${N0.format(D.births)} créés sur pump.fun depuis l'ouverture.` : ''}`);
  if (!list.length) { ul.rows?.clear(); if (!ul.querySelector('.none')) ul.replaceChildren(el('li', 'none', 'Les premiers arrivent dans quelques secondes.')); return; }
  lines(ul, list, (c) => c.mint, (c) => {
    const li = el('li'), b = el('button'), n = el('span', 'n'), name = el('span', 'cut'), age = el('span', 'm'), score = el('span', 'm s'), meter = el('span', 'meter'), bar = el('i');
    meter.append(bar); n.append(name, age); b.append(el('span', 'coin'), n, score, meter); b.addEventListener('click', () => choose(c.mint)); li.append(b); return {li, b, name, age, score, bar};
  }, (r, c) => {
    if (r.img !== c.img + c.sym) { r.img = c.img + c.sym; r.b.firstChild.replaceWith(badge(c)); } const none = c.score === null || c.score === undefined;
    put(r.name, c.sym); put(r.age, since(now - c.born)); put(r.score, none ? '…' : c.score); r.bar.style.width = `${none ? 0 : c.score}%`; r.bar.className = c.score >= K.entry ? 'ok' : ''; r.b.setAttribute('aria-pressed', c === chosen); r.b.title = c.name || c.sym;
  });
}
function paintFilters(c) {
  put($('fname'), c?.sym ?? ''); const ul = $('filters'), list = c?.checks ?? [], key = JSON.stringify(list); if (ul.key === key) return; ul.key = key;
  if (!list.length) return ul.replaceChildren(el('li', 'none', 'En attente d\'un memecoin à contrôler.'));
  ul.replaceChildren(...list.map((x) => { const li = el('li', x.passed === null ? 'wait' : x.passed ? 'yes' : 'no'), sw = el('span', 'switch'); sw.setAttribute('role', 'img'); sw.setAttribute('aria-label', x.passed === null ? 'pas encore vérifié' : x.passed ? 'réussi' : 'échec'); li.append(el('span', '', x.name), sw, el('small', '', x.passed === null ? x.detail : capital(x.detail))); return li; }));
}
function paintScore(c, now) {
  const ul = $('five'), left = c ? Math.ceil((K.observe - (c.from ? now - c.from : 0)) / 1000) : 0, none = !c || c.score === null || c.score === undefined; put($('sname'), c?.sym ?? '');
  put($('total'), none ? '…' : `${c.score} / 100`); $('total').className = !none && c.score >= K.entry ? 'up' : '';
  if (!c?.data) { ul.rows?.clear(); if (!ul.querySelector('.none')) ul.replaceChildren(el('li', 'none', 'En attente d\'un memecoin à noter.')); return; }
  const pts = F.points(c.signals, K), facts = F.facts(c.data); if (c.data.in1 === null && left > 0) facts.inflow = `observation, encore ${left} s`;
  lines(ul, Object.entries(K.weights), ([k]) => k, ([k]) => { const li = el('li'), p = el('p'), v = el('span', 'm'), meter = el('span', 'meter'), bar = el('i'), fact = el('small'); p.append(el('span', '', F.LABELS[k]), v); meter.append(bar); li.append(p, meter, fact); return {li, v, bar, fact}; },
    (r, [k, w]) => { put(r.v, pts[k] === null ? `… / ${w}` : `${N1.format(pts[k])} / ${w}`); r.bar.style.width = `${100 * (pts[k] ?? 0) / w}%`; put(r.fact, capital(facts[k])); });
}
function paintHeld(now) {
  const A = mine(), ul = $('held'), free = K.positions - A.open.length - A.orders.length, sum = A.open.reduce((s, p) => s + p.now - p.cost, 0);
  put($('worth'), A.open.length ? `${signed(sum)} en tout` : ''); put($('free'), A.open.length ? `${free ? `${free} place${free > 1 ? 's' : ''} libre${free > 1 ? 's' : ''}` : 'Aucune place libre'} sur ${K.positions}. ${usd(K.stake, 0)} par achat.` : `Aucune position. Fougue achète pour ${usd(K.stake, 0)} quand un score atteint ${K.entry} et que les six filtres passent.`);
  lines(ul, [...A.open].sort((a, b) => a.t - b.t), (p) => p.id, (p) => {
    const li = el('li'), b = el('button'), name = el('b', 'cut', p.token.symbol), g = el('span', 'g'), sub = el('small'), d = el('span', 'm d'), rail = el('span', 'rail'), ends = el('span', 'ends'), from = el('span'), to = el('span'), marks = ['stop', 'in', 'now'].map((x) => el('i', x));
    rail.append(...marks); ends.append(from, to); b.append(badge({sym: p.token.symbol, img: p.token.imageUrl}), name, g, sub, d, rail, ends); b.addEventListener('click', () => choose(p.token.address)); li.append(b); return {li, b, g, sub, d, from, to, marks};
  }, (r, p) => {
    const gain = p.now / p.cost - 1, hi = Math.max(p.top, p.at, p.p0) * 1.03, lo = Math.min(p.stop, p.at, p.p0) * 0.97, at = (x) => `${100 * (x - lo) / (hi - lo)}%`, c = D.coins.get(p.token.address);
    put(r.g, signed(gain, (x) => `${N1.format(100 * x)} %`)); r.g.className = `g ${tone(gain)}`; put(r.sub, p.exit ? 'vente en cours' : !c?.live ? 'prix perdu, reconnexion' : `depuis ${since(now - p.t)}`); put(r.d, signed(p.now - p.cost)); r.d.className = `m d ${tone(gain)}`;
    [p.stop, p.p0, p.at].forEach((x, i) => { r.marks[i].style.left = at(x); }); r.marks[2].className = `now${p.at < p.p0 ? ' bad' : ''}`; put(r.from, `stop ${signed(p.stop / p.p0 - 1, pct)}`); put(r.to, `prix ${few(p.at * D.sol)} $`); r.b.setAttribute('aria-label', `${p.token.symbol}, ${r.g.textContent}, voir son score`);
  });
}
const KINDS = {tout: 'Tout', achat: 'Achats', vente: 'Ventes', stop: 'Stops', refus: 'Refus'};
function paintLog() {
  const log = S.state.log.filter((e) => (e.account ?? 'rule') === 'rule'), key = [log[0]?.id, log.length, S.kind, S.who, S.lines, S.open].join('|'); if (S.shown === key) return; S.shown = key;
  for (const b of $('tools').querySelectorAll('button')) b.setAttribute('aria-pressed', b.dataset.kind === S.kind);
  const names = new Map(); for (const e of log) if (e.token) names.set(e.token.address, e.token.symbol); const twice = [...names.values()].filter((n, i, a) => a.indexOf(n) !== i), who = $('who'), want = [['', 'Tous les memecoins'], ...[...names].map(([a, n]) => [a, twice.includes(n) ? `${n} (${a.slice(0, 4)}…)` : n]).sort((a, b) => a[1].localeCompare(b[1]))];
  if (who.key !== JSON.stringify(want)) { who.key = JSON.stringify(want); who.replaceChildren(...want.map(([v, text]) => { const o = el('option', '', text); o.value = v; return o; })); who.value = S.who; if (who.value !== S.who) { S.who = ''; who.value = ''; } }
  const all = log.map((e) => [e, F.sentence(e)]).filter(([e, l]) => (S.kind === 'tout' || l.kind === S.kind) && (!S.who || e.token?.address === S.who)), show = all.slice(0, S.lines); put($('count'), all.length ? `${N0.format(all.length)} ligne${all.length > 1 ? 's' : ''}` : ''); $('more').hidden = all.length <= S.lines;
  $('log').replaceChildren(...(show.length ? show.map(([e, l]) => {
    const li = el('li'), b = el('button'), p = el('p'); if (l.name) p.append(el('b', '', l.name), ', '); p.append(l.text); b.append(el('span', 'm dim', time(e.ts)), el('span', `tag ${l.kind}`, l.kind.toUpperCase()), p); li.append(b);
    if (!e.signals || !e.data) { b.style.cursor = 'default'; return li; }
    b.setAttribute('aria-expanded', S.open === e.id); b.addEventListener('click', () => { S.open = S.open === e.id ? null : e.id; paint(); });
    if (S.open === e.id) { const sub = el('div', 'sub'), facts = F.facts(e.data); for (const [k, w] of Object.entries(K.weights)) { const row = el('span'); row.append(F.LABELS[k], el('span', 'm', `${e.signals[k] === null ? '…' : N1.format(e.signals[k])} / ${w}`), el('em', '', facts[k])); sub.append(row); } b.append(sub); }
    return li;
  }) : [el('li', 'none', log.length ? 'Rien pour ce choix.' : 'Aucune décision pour l\'instant : Fougue observe chaque memecoin 3 minutes avant de se prononcer.')]));
}

// --- Le solde, et son relief ------------------------------------------------------------------------------
const scene = $('scene'), g = scene.getContext('2d'); let W = 0, H = 0, dots = [];
/** Courbe du solde, minute par minute, en relief. L'échelle couvre au moins 1 % du capital : un petit mouvement reste petit. */
function paintCurve(A, v, now) {
  const step = Math.ceil(A.curve.length / 240) || 1, pts = [[S.state.since, K.capital], ...A.curve.filter((_, i) => i % step === 0), [now, v]], key = `${W}x${H}|${pts.length}|${v.toFixed(2)}`; if (!W || scene.key === key) return; scene.key = key;
  let lo = Math.min(...pts.map((p) => p[1])), hi = Math.max(...pts.map((p) => p[1])); const room = K.capital * 0.01 - (hi - lo); if (room > 0) { lo -= room / 2; hi += room / 2; }
  const n = pts.length - 1, X = (i) => i / n * (W - 14), Y = (x) => H - 64 - (x - lo) / (hi - lo) * H * 0.27, path = (lag, dy) => { g.beginPath(); g.moveTo(0, H); pts.forEach((_, i) => g.lineTo(i === n ? W : X(i), Y(pts[Math.max(0, i - lag)][1]) + dy)); g.lineTo(W, H); g.closePath(); };
  dots = pts.map((p, i) => [X(i), Y(p[1]), p]); const sky = g.createLinearGradient(0, 0, 0, H), land = g.createLinearGradient(0, H * 0.5, 0, H); sky.addColorStop(0, '#e6f3f7'); sky.addColorStop(0.62, '#cbe4ed'); sky.addColorStop(1, '#a9cfdd'); land.addColorStop(0, '#93c3d4'); land.addColorStop(1, '#74adc1');
  g.fillStyle = sky; g.fillRect(0, 0, W, H); path(Math.round(n / 4), -H * 0.05); g.fillStyle = 'rgba(255,255,255,.32)'; g.fill(); path(0, 0); g.fillStyle = land; g.fill();
  g.setLineDash([4, 5]); g.lineWidth = 1.4; g.strokeStyle = 'rgba(12,43,51,.5)'; g.beginPath(); g.moveTo(0, Y(K.capital)); g.lineTo(W, Y(K.capital)); g.stroke(); g.setLineDash([]); g.fillStyle = '#0c2b33'; g.font = '500 12.5px "DM Mono",monospace'; g.fillText('départ', 12, Y(K.capital) - 7);
  g.lineWidth = 3; g.lineJoin = 'round'; g.strokeStyle = '#fbfdfd'; g.beginPath(); dots.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.stroke(); for (const [r, c] of [[7, '#fbfdfd'], [4.2, v >= K.capital ? '#00a651' : '#d92d20']]) { g.beginPath(); g.arc(dots[n][0], dots[n][1], r, 0, 7); g.fillStyle = c; g.fill(); }
}
function readCurve(e) {
  const r = scene.getBoundingClientRect(), x = e.clientX - r.left, d = dots.reduce((a, b) => Math.abs(b[0] - x) < Math.abs(a[0] - x) ? b : a, dots[0]), tag = $('read'); if (!d) return;
  tag.hidden = false; const t = new Date(d[2][0]), day = t.toDateString() === new Date().toDateString() ? '' : `${t.toLocaleDateString('fr-FR', {day: 'numeric', month: 'short'})} `; put(tag, `${day}${time(d[2][0]).slice(0, 5)}, ${usd(d[2][1])}`); tag.style.left = `${Math.min(W - 86, Math.max(86, d[0]))}px`; tag.style.top = `${d[1]}px`;
}
function paintMoney(now) {
  const A = mine(), v = F.balance(A, K), gain = Math.round(100 * (v - K.capital)) / 100, all = followed().filter((c) => c.live), best = all.filter((c) => c.score !== null && c.score !== undefined && !c.failed && !heldBy(c.mint)).sort((a, b) => b.score - a.score)[0], stop = F.blocked(A, K);
  put($('balance'), usd(v)); $('balance').style.setProperty('--len', $('balance').textContent.length); put($('gain'), gain ? `${signed(gain)} (${signed(gain / K.capital, (x) => `${N2.format(100 * x)} %`)}) depuis le départ` : 'Aucun gain ni perte pour l\'instant'); $('gain').className = `m ${tone(gain)}`; put($('luck'), `Témoin au hasard : ${usd(F.balance(S.state.accounts.luck, K))}`);
  put($('won'), `${A.wins} sur ${A.n}`); put($('rate'), A.n ? `${N0.format(100 * A.wins / A.n)} %` : '—'); put($('slots'), `${A.open.length} sur ${K.positions}`); paintCurve(A, v, now);
  put($('doing'), !all.length ? 'Elle cherche des memecoins qui bougent.' : `Elle observe ${all.length} memecoin${all.length > 1 ? 's' : ''}.${best ? ` Le plus proche d'un achat : ${best.sym}, score ${best.score}.` : ''}`);
  const text = saveFailed ? 'Le navigateur refuse d\'enregistrer : cette session sera perdue en fermant la page.' : S.leader && stop && !/positions/.test(stop) ? `${capital(stop)}.` : ''; $('alarm').hidden = !text; put($('alarm'), text);
}
function paint() {
  const now = Date.now(), all = followed(), up = all.some((c) => c.live), c = picked();
  $('status').className = up ? 'on' : all.length || D.retry ? 'off' : ''; put($('state'), S.busy ? 'Rattrapage des minutes manquées…' : !S.leader ? 'Déjà ouverte dans un autre onglet' : up ? `En direct, ${all.filter((x) => x.live).length} suivis` : all.length || D.retry ? 'Déconnectée, reconnexion…' : 'Connexion…'); put($('clock'), `${new Date(now).toISOString().slice(11, 19)} UTC`);
  paintMoney(now); paintPools(now, c); paintFilters(c); paintScore(c, now); paintHeld(now); paintLog();
}

// --- Départ ------------------------------------------------------------------------------------------------
{ let d = ''; for (let i = 0; i <= 60; i++) { const a = Math.PI / 2 - i / 60 * Math.PI * 3.6, r = 9.6 * (1 - i / 60 * 0.86); d += `${i ? 'L' : ''}${(18 + Math.cos(a) * r).toFixed(2)} ${(11.4 + Math.sin(a) * r).toFixed(2)}`; } $('logo').setAttribute('d', `M12 32.5C16 29.5 18 26 ${d}`); }
for (const [k, label] of Object.entries(KINDS)) { const b = el('button', '', label); b.dataset.kind = k; b.addEventListener('click', () => { S.kind = k; S.lines = 9; paint(); }); $('who').before(b); }
$('who').addEventListener('change', (e) => { S.who = e.target.value; S.lines = 9; paint(); }); $('more').addEventListener('click', () => { S.lines += 25; paint(); });
$('reset').addEventListener('click', (e) => {
  const b = e.currentTarget; if (b.dataset.sure !== '1') { b.dataset.sure = '1'; put(b, 'Tout effacer ? Touche encore'); setTimeout(() => { b.dataset.sure = ''; put(b, 'Recommencer à 1 000 $'); }, 4000); return; }
  b.dataset.sure = ''; put(b, 'Recommencer à 1 000 $'); if (!S.leader) return; S.state = F.fresh(Date.now()); past.wait = []; ask('readwrite', (s) => s.clear()); S.shown = ''; save(true); paint();
});
$('stage').addEventListener('pointermove', readCurve); $('stage').addEventListener('pointerleave', () => { $('read').hidden = true; });
new ResizeObserver(() => { const r = scene.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1); W = r.width; H = r.height; scene.width = W * d; scene.height = H * d; g.setTransform(d, 0, 0, d, 0, 0); scene.key = ''; paintMoney(Date.now()); }).observe(scene);
document.fonts?.ready.then(() => { scene.key = ''; });
D.keep = () => ['rule', 'luck'].flatMap((w) => [...S.state.accounts[w].open.map((p) => p.token.address), ...S.state.accounts[w].orders.map((o) => o.mint)]);
let soon = 0;  // un échange : décider et afficher dans le tiers de seconde
D.onFound = (c) => { c.isNew = true; }; D.onChange = () => { soon ||= setTimeout(async () => { soon = 0; await beat(0); if (!document.hidden) paint(); }, Math.max(0, 330 - (Date.now() - last))); };
const recall = () => { for (const w of ['rule', 'luck']) for (const p of S.state.accounts[w].open) D.meet(p.token.address, p.pool, {sym: p.token.symbol, img: p.token.imageUrl ?? '', born: p.t - HOUR, dec: p.dec ?? 6, isNew: false}); };
addEventListener('pagehide', () => save(true)); document.addEventListener('visibilitychange', () => { if (document.hidden) save(true); else paint(); });
/** Un seul onglet à la fois décide : les autres regardent. */
const lead = async () => { past.db = await openPast(); const lot = await lastLot(); S.state = load(); S.state.id = Math.max(S.state.id, lot?.last ?? 0); S.leader = true; S.shown = ''; recall(); prune(); setInterval(prune, HOUR); return new Promise(() => {}); };
if (navigator.locks) navigator.locks.request(KEY, lead); else lead();
setInterval(() => { if (!S.leader) { S.state = load(); S.shown = ''; } }, 4000);
if (location.hash === '#essai') window.essai = {S, K, F, D, past, paint, beat, load, save, picked, ask, lastLot, flush};
recall(); D.start(); setInterval(beat, 1000); setInterval(() => { if (!document.hidden) paint(); }, 500); paint();
})();
