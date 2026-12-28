/* Les cartes dessinées de Fougue : courbe suivie, cadran, jauge, ticket, mini-graphiques, résultats, trades par heure.
 * Chaque fonction reçoit ses chiffres et dessine : aucune décision ici. Les noms de memecoins sont toujours posés comme simple texte. */
(function (root) {
'use strict';
const F = root.Fougue, K = root.FOUGUE, {N0, N1, N2, usd, signed, pct} = F, MIN = 60e3, HOUR = 60 * MIN, NS = 'http://www.w3.org/2000/svg';
const GAIN = '#00a651', LOSS = '#d92d20', BLUE = '#2e6be6', INK = '#14211b';
const $ = (id) => document.getElementById(id), put = (e, text) => { if (e.textContent !== String(text)) e.textContent = text; };
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const shape = (p, tag, attrs, text) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (text !== undefined) e.textContent = text; p.append(e); return e; };
const CLOCK = new Intl.DateTimeFormat('fr-FR', {hour: '2-digit', minute: '2-digit', second: '2-digit'}), FOUR = new Intl.NumberFormat('fr-FR', {maximumSignificantDigits: 4});
const time = (t) => CLOCK.format(t), tone = (x) => x > 0 ? 'up' : x < 0 ? 'down' : '', capital = (s) => s[0].toUpperCase() + s.slice(1);
const since = (ms) => ms < MIN ? `${Math.max(0, Math.round(ms / 1000))} s` : ms < HOUR ? `${Math.floor(ms / MIN)} min` : ms < 48 * HOUR ? `${Math.floor(ms / HOUR)} h` : `${Math.floor(ms / 24 / HOUR)} j`;
const few = (x) => x >= 1 ? N2.format(x) : x > 0 ? FOUR.format(x) : '0', part = (x) => `${N1.format(100 * x)} %`;
/** « 12 % » ou « 20 $ » ne se coupent pas en fin de ligne. */
const tie = (text) => text.replace(/ (?=[%$:!?»])/g, '\u00a0');
const line = (pts) => 'M' + pts.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L');

/** Lecture sous le doigt ou la souris : `svg.dots` = [[x, y, () => texte]], `svg.floor` = bas du repère. Survit au redessin. */
const tip = el('span', 'tip'); tip.hidden = true;
function readable(svg, W) {
  if (!svg.hooked) {
    svg.hooked = true; svg.style.touchAction = 'pan-y'; const off = () => { svg.at = null; svg.querySelector('.read')?.remove(); tip.hidden = true; };
    for (const n of ['pointerdown', 'pointermove']) svg.addEventListener(n, (e) => { const r = svg.getBoundingClientRect(); svg.at = (e.clientX - r.left) / r.width * W; readable(svg, W); }); svg.addEventListener('pointerleave', off); svg.addEventListener('pointercancel', off);
  }
  svg.querySelector('.read')?.remove(); if (svg.at == null || !svg.dots?.length) return;
  const [x, y, text] = svg.dots.reduce((a, b) => Math.abs(b[0] - svg.at) < Math.abs(a[0] - svg.at) ? b : a), g = shape(svg, 'g', {class: 'read'}), r = svg.getBoundingClientRect(), k = r.width / W, top = svg.viewBox.baseVal.y;
  shape(g, 'line', {x1: x, x2: x, y1: top, y2: svg.floor, stroke: INK, 'stroke-width': 1, opacity: 0.35}); shape(g, 'circle', {cx: x, cy: y, r: 4.5 / Math.min(1.4, k), fill: INK});
  if (!tip.isConnected) document.body.append(tip); tip.hidden = false; put(tip, text()); const w = tip.offsetWidth / 2 + 6; tip.style.left = `${Math.max(w, Math.min(document.documentElement.clientWidth - w, r.left + x * k))}px`; tip.style.top = `${r.top - 30}px`;
}

/** Courbe suivie. `pts` : [[t, prix, stop ou rien]], en $. `entry` : prix d'achat, s'il y en a un. */
function track(svg, pts, entry, gain) {
  svg.replaceChildren(); svg.dots = []; svg.floor = 168; if (pts.length < 2) { shape(svg, 'text', {x: 0, y: 30}, 'Lecture des premiers échanges…'); return; }
  if (pts.length > 170) { const s = Math.ceil(pts.length / 170); pts = pts.filter((_, i) => i % s === 0 || i === pts.length - 1); }
  const all = pts.flatMap((p) => p[2] ? [p[1], p[2]] : [p[1]]).concat(entry ? [entry] : []), lo = Math.min(...all), hi = Math.max(...all), t0 = pts[0][0], span = pts.at(-1)[0] - t0 || 1, X = (t) => (t - t0) / span * 246, Y = (v) => 164 - (hi > lo ? (v - lo) / (hi - lo) : 0.5) * 142, color = gain >= 0 ? GAIN : LOSS, end = pts.at(-1);
  if (entry) { shape(svg, 'path', {d: `${line(pts.map((p) => [X(p[0]), Y(p[1])]))}L246 ${Y(entry)}L0 ${Y(entry)}Z`, fill: color, opacity: 0.1}); shape(svg, 'line', {x1: 0, x2: 246, y1: Y(entry), y2: Y(entry), stroke: '#8fa09a', 'stroke-dasharray': '3 4'}); }
  if (end[2]) { let d = `M0 ${Y(pts[0][2]).toFixed(1)}`; for (const p of pts.slice(1)) d += `H${X(p[0]).toFixed(1)}V${Y(p[2]).toFixed(1)}`; shape(svg, 'path', {d, fill: 'none', stroke: LOSS, 'stroke-width': 2.4, class: 'stopline'}); }
  shape(svg, 'path', {d: line(pts.map((p) => [X(p[0]), Y(p[1])])), fill: 'none', stroke: color, 'stroke-width': 2.8, 'stroke-linejoin': 'round', 'stroke-linecap': 'round'}); shape(svg, 'circle', {cx: 246, cy: Y(end[1]), r: 5, fill: color, stroke: '#fcfbf6', 'stroke-width': 2});
  const tags = [['prix', Y(end[1]), gain >= 0 ? '#00713a' : '#c0261a'], ...(entry ? [['entrée', Y(entry), '#5b6962']] : []), ...(end[2] ? [['stop', Y(end[2]), '#c0261a']] : [])].sort((a, b) => a[1] - b[1]); for (let i = 1; i < tags.length; i++) tags[i][1] = Math.max(tags[i][1], tags[i - 1][1] + 15); for (const [text, y, fill] of tags) shape(svg, 'text', {x: 256, y: y + 4, style: `fill:${fill}`}, text);
  svg.dots = pts.map((p) => [X(p[0]), Y(p[1]), () => `${time(p[0])}  ${few(p[1])} $`]); readable(svg, 304);
}

/** Cadran : part des 10 premiers porteurs, avec la limite du filtre. */
function dial(svg, v) {
  const key = v === null ? '…' : v.toFixed(1); if (svg.key === key) return; svg.key = key; svg.replaceChildren();
  const pt = (k, d) => { const a = Math.PI * (0.80 + k * 1.40); return [64 + Math.cos(a) * d, 64 + Math.sin(a) * d]; }, arc = (a, b, color) => shape(svg, 'path', {d: `M${pt(a, 50)}A50 50 0 ${(b - a) * 1.4 > 1 ? 1 : 0} 1 ${pt(b, 50)}`, fill: 'none', stroke: color, 'stroke-width': 9}), lim = K.safety.top10 / 100;
  arc(0, 0.2, GAIN); arc(0.208, lim, '#bfe3d0'); arc(lim + 0.008, 1, '#eeb4ae'); for (let i = 0; i <= 10; i++) { const a = pt(i / 10, 40), b = pt(i / 10, i % 5 ? 36 : 33); shape(svg, 'line', {x1: a[0], y1: a[1], x2: b[0], y2: b[1], stroke: '#8a9791', 'stroke-width': 1.6}); }
  shape(svg, 'circle', {cx: 64, cy: 66, r: 25, fill: 'rgba(20,33,27,.14)'}); shape(svg, 'circle', {cx: 64, cy: 64, r: 24, fill: '#f3f1e9', stroke: '#cfd5d1'}); if (v !== null) { const a = pt(v / 100, 7), b = pt(v / 100, 21); shape(svg, 'line', {x1: a[0], y1: a[1], x2: b[0], y2: b[1], stroke: INK, 'stroke-width': 5, 'stroke-linecap': 'round', class: 'needle'}); }
  shape(svg, 'text', {x: 64, y: 108, 'text-anchor': 'middle', style: `font-size:15px;fill:${INK}`}, v === null ? '…' : `${N0.format(v)} %`);
}
/** Jauge : part du solde engagée, de 0 à 20 %. */
function gauge(svg, used) {
  const x = Math.min(1, used / 0.2) * 256 + 12, key = x.toFixed(0); if (svg.key === key) return; svg.key = key; svg.replaceChildren();
  shape(svg, 'rect', {x: 0, y: 4, width: 280, height: 14, rx: 7, fill: '#e1e6e3'}); shape(svg, 'rect', {x: 0, y: 4, width: x, height: 14, rx: 7, fill: BLUE}); shape(svg, 'circle', {cx: x, cy: 12, r: 12, fill: 'rgba(20,33,27,.18)'}); shape(svg, 'circle', {cx: x, cy: 11, r: 11, fill: '#fff', stroke: '#c4ccc7'}); shape(svg, 'circle', {cx: x, cy: 11, r: 3.5, fill: BLUE});
  [['0 %', 0, 'start'], ['10 %', 140, 'middle'], ['20 %', 280, 'end']].forEach(([text, at, anchor]) => shape(svg, 'text', {x: at, y: 38, 'text-anchor': anchor}, text));
}
/** Ticket de la dernière vente, tamponné du motif. */
function ticket(box, d) {
  const key = d ? `${d.t1}${d.token.address}` : ''; if (box.key === key) return; const first = box.key === undefined; box.key = key;
  if (!d) return box.replaceChildren(el('p', 'none', 'Aucune vente pour l\'instant.'));
  const t = el('div', 'ticket'), name = el('b', 'what cut', d.token.symbol), g = el('b', `sum ${tone(d.pnl)}`, signed(d.pnl)), why = capital(d.reason.split(/[:,]/)[0].trim()), stamp = el('span', `stamp${d.pnl < 0 ? ' bad' : ''}${first ? '' : ' new'}`, why);
  t.append(name, el('span', 'dim kept', `gardé ${since(d.t1 - d.t0)}`), stamp, el('hr'), g, ' ', el('span', `m ${tone(d.pnl)}`, `(${signed(d.pnl / d.cost, pct)})`)); if (/signal/i.test(d.reason)) t.append(el('p', 'dim', `${capital(d.reason.split(':')[1]?.trim() ?? '')}.`)); box.replaceChildren(t);
}

/** Les trois memecoins les plus échangés depuis 10 minutes : prix, et argent entré ou sorti. */
function minis(box, coins, now, onPick) {
  const from = now - 10 * MIN, list = coins.map((c) => ({c, tape: c.tape.filter((x) => x.t > from)})).filter((x) => x.tape.length > 1).sort((a, b) => b.tape.length - a.tape.length).slice(0, 3);
  if (!list.length) { if (!box.querySelector('.none')) box.replaceChildren(el('p', 'none', 'Lecture des premiers échanges…')); return; }
  if (box.querySelector('.none') || box.children.length !== list.length) box.replaceChildren(...list.map(() => { const b = el('button'), h = el('span', 'n'), svg = document.createElementNS(NS, 'svg'); h.append(el('b', 'cut'), el('span', 'm')); svg.setAttribute('viewBox', '0 -8 200 96'); b.append(h, svg); b.addEventListener('click', () => onPick(b.mint)); return b; }));
  list.forEach(({c, tape}, i) => {
    const b = box.children[i], svg = b.lastChild, [name, change] = b.firstChild.children, g = tape.at(-1).p / tape[0].p - 1, t0 = tape[0].t, span = now - t0 || 1; b.mint = c.mint; put(name, c.sym); put(change, signed(g, part)); change.className = `m ${tone(g)}`; svg.replaceChildren();
    const ps = tape.map((x) => x.p), lo = Math.min(...ps), hi = Math.max(...ps), bins = Array.from({length: 18}, () => [0, 0]), X = (t) => (t - t0) / span * 196 + 2, Y = (p) => 58 - (hi > lo ? (p - lo) / (hi - lo) : 0.5) * 50; for (const x of tape) bins[Math.min(17, Math.floor((x.t - t0) / span * 18))][x.q > 0 ? 0 : 1] += Math.abs(x.q);
    const most = Math.max(1e-9, ...bins.map((x) => x[0] + x[1])); bins.forEach(([a, z], j) => { const h = Math.max(1, (a + z) / most * 20); shape(svg, 'rect', {x: j * 11 + 2, y: 86 - h, width: 6, height: h, rx: 1.5, fill: a >= z ? '#aedcc3' : '#efb9b3'}); });
    const s = Math.ceil(tape.length / 110), pts = tape.filter((_, j) => j % s === 0 || j === tape.length - 1); shape(svg, 'path', {d: line(pts.map((x) => [X(x.t), Y(x.p)])), fill: 'none', stroke: g >= 0 ? GAIN : LOSS, 'stroke-width': 2.4, 'stroke-linejoin': 'round', 'stroke-linecap': 'round'}); svg.floor = 60; svg.dots = pts.map((x) => [X(x.t), Y(x.p), () => `${time(x.t)}  ${signed(x.p / tape[0].p - 1, part)}`]); readable(svg, 200);
  });
}

/** Barres par memecoin, de la meilleure à la pire. Les positions encore ouvertes sont plus claires. */
function bars(ul, done, open) {
  const by = new Map(), add = (token, pnl, cost, live) => { const o = by.get(token.address) ?? {sym: token.symbol, pnl: 0, cost: 0, live: false}; o.pnl += pnl; o.cost += cost; o.live ||= live; by.set(token.address, o); };
  for (const d of done) add(d.token, d.pnl, d.cost, false); for (const p of open) add(p.token, p.now - p.cost, p.cost, true);
  const all = [...by.values()].map((o) => ({...o, r: o.pnl / o.cost})).sort((a, b) => b.r - a.r), show = all.length > 7 ? [...all.slice(0, 4), ...all.slice(-3)] : all, key = JSON.stringify(show.map((o) => [o.sym, o.r.toFixed(3), o.live])); if (ul.key === key) return; ul.key = key;
  if (!show.length) return ul.replaceChildren(el('li', 'none', 'Les premiers résultats viendront avec le premier achat.'));
  const up = Math.max(0.05, ...show.map((o) => o.r)), down = Math.max(0.05, ...show.map((o) => -o.r)), zero = 100 * down / (up + down);
  ul.replaceChildren(...show.map((o) => { const li = el('li'), t = el('span', 't'), i = el('i', o.live ? 'live' : ''), w = `${Math.abs(o.r) / (up + down) * 100}%`; t.style.setProperty('--z', `${zero}%`); i.style.cssText = o.r >= 0 ? `left:${zero}%;width:${w};background:var(--gain)` : `right:${100 - zero}%;width:${w};background:var(--loss)`; t.append(i); li.title = `${o.sym} : ${signed(o.pnl)}${o.live ? ', encore ouverte' : ''}`; li.append(el('span', 'cut', o.sym), t, el('span', `m ${tone(o.r)}`, signed(o.r, pct))); return li; }));
}

/** Trades empilés par heure : gagnants au-dessus de la ligne, perdants dessous. Renvoie les deux totaux des 9 heures montrées. */
function hours(svg, done, now) {
  const h0 = Math.floor(now / HOUR) - 8, cells = Array.from({length: 9}, (_, i) => done.filter((d) => Math.floor(d.t1 / HOUR) === h0 + i).reverse()), sum = (list, f) => list.reduce((s, d) => s + Math.max(0, f * d.pnl), 0), flat = cells.flat(), totals = [sum(flat, 1), sum(flat, -1)], W = Math.round(svg.clientWidth) || 560, key = `${W}|${h0}|${flat.length}|${totals}`;
  if (svg.key === key) return totals; svg.key = key; svg.replaceChildren(); svg.setAttribute('viewBox', `0 0 ${W} 262`); const gap = W < 420 ? 3 : 6, most = [Math.max(10, ...cells.map((c) => sum(c, 1))), Math.max(10, ...cells.map((c) => sum(c, -1)))], unit = Math.min(138 / most[0], 82 / most[1]), w = W / 9; shape(svg, 'line', {x1: 0, x2: W, y1: 148, y2: 148, stroke: INK, 'stroke-width': 1.5});
  cells.forEach((list, i) => {
    let a = 145, b = 151; for (const d of list) { const h = Math.max(5, Math.abs(d.pnl) * unit), win = d.pnl > 0, r = shape(svg, 'rect', {x: i * w + gap, y: win ? a -= h : b, width: w - 2 * gap, height: Math.max(3, h - 2), rx: Math.min(5, h / 3), fill: win ? GAIN : LOSS, opacity: 0.8, class: win ? 'win' : 'lose'}); if (!win) b += h; shape(r, 'title', {}, `${d.token.symbol} ${signed(d.pnl)}, ${time(d.t1).slice(0, 5)}`); }
    shape(svg, 'text', {x: i * w + w / 2, y: 256, 'text-anchor': 'middle'}, `${new Date((h0 + i) * HOUR).getHours()} h`);
  });
  if (!flat.length) shape(svg, 'text', {x: W / 2, y: 90, 'text-anchor': 'middle'}, 'Aucune vente depuis 9 heures'); return totals;
}

root.Cartes = {$, put, el, shape, tie, time, tone, capital, since, few, part, track, dial, gauge, ticket, minis, bars, hours};
})(window);
