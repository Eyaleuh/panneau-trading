/* L'écran de l'arène. Ne décide de rien : tous les achats et toutes les ventes viennent de arene.js. */
(function () {
  'use strict';
  const A = window.Arene, X = window.ArenePrix, E = window.Eleve, R = window.Revoir, PAST = window.Chutes, { svg, COLORS } = window.Robots, { TURN, MIN, HOUR, RULE, ROBOTS } = A, IDS = ROBOTS.map((r) => r.id);
  const $ = (id) => document.getElementById(id), nb = (text) => String(text).replace(/ ([%$:!?;])/g, '\u00a0$1');
  const put = (e, text) => { e = typeof e === 'string' ? $(e) : e; text = nb(text); if (e.textContent !== text) e.textContent = text; };
  const make = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = nb(text); return e; };
  const N = (d) => new Intl.NumberFormat('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d }), N0 = N(0), N1 = N(1), N2 = N(2), sig = new Intl.NumberFormat('fr-FR', { maximumSignificantDigits: 5 });
  const sign = (x) => (x > 0 ? '+' : x < 0 ? '−' : ''), usd = (x) => `${N2.format(x)} $`, gain = (x) => sign(+x.toFixed(2)) + usd(Math.abs(x)), pct = (x, d = 1) => `${sign(+(100 * x).toFixed(d))}${N(d).format(Math.abs(100 * x))} %`;
  const tone = (x) => (x >= 0.0005 ? 'up' : x <= -0.0005 ? 'down' : ''), plural = (n, w) => `${N0.format(n)} ${w}${n > 1 ? 's' : ''}`, clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const when = (o) => { const f = new Intl.DateTimeFormat('fr-FR', o); return (t) => f.format(t); }, hour = when({ hour: '2-digit', minute: '2-digit' }), day = when({ day: 'numeric', month: 'short' }), full = when({ hour: '2-digit', minute: '2-digit', second: '2-digit' }), long = when({ day: 'numeric', month: 'long', year: 'numeric' });
  const left = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
  const PUPILS = ['eleve', 'double'], SHORT = { double: 'Double' };                       // ceux qui ont appris et attendent une chute ; et les noms trop longs pour un téléphone
  const NAME = Object.fromEntries(ROBOTS.map((r) => [r.id, r.name])), SAY = { ...NAME, de: 'Le Dé' }, HOW = Object.fromEntries(ROBOTS.map((r) => [r.id, r.how]));
  const EXACT = { radar: 'Volume × 10 en 15 minutes, et un prix à ± 1,5 % depuis une heure.', fusee: 'Volume × 5 et prix entre +3 et +15 % en une heure, s\'il monte encore.', plongeur: 'Prix à −5 % en une heure, si les autres n\'ont pas perdu 1,5 %.', surfeur: '+15 % en un jour (triangle ▲) et +2 % en une heure, s\'il monte encore.', de: 'Le hasard, chaque fois que Fusée achète.', eleve: 'La moitié des cryptos à −2,5 % en une heure et −1 % en 5 minutes. Il prend alors la mieux notée.', double: 'Comme Élève, au même moment : les deux mieux notées au lieu d\'une, et dix achats à la fois au lieu de cinq.' };
  const SINCE = Object.fromEntries(ROBOTS.map((r) => [r.id, r.since])), OWN = Object.fromEntries(ROBOTS.map((r) => [r.id, A.own(r)]));
  const BEFORE = { radar: 354, fusee: 540, plongeur: 647, surfeur: 556, de: 623 };       // moyenne des six mois rejoués : reports/memecoins/arene/README.md
  const ENDS = { objectif: 'objectif atteint', stop: 'stop touché', heure: 'une heure passée', retrait: 'retirée de Binance' };
  const why = (id, f) => ({ radar: `volume × ${N0.format(f.x)}, prix encore calme`, fusee: `volume × ${N0.format(f.x)}, ${pct(f.r60)} en une heure`, plongeur: `${pct(f.r60)} en une heure`, eleve: `${pct(f.r60)} en une heure dans une chute du marché`, double: `${pct(f.r60)} en une heure dans une chute du marché`, surfeur: `${pct(f.r24, 0)} en un jour`, de: 'au hasard' })[id];
  const face = (id, dark) => { const e = make('span', 'face'), [c, l, d] = COLORS[id]; e.style.cssText = `--c:${dark ? c : l};--d:${d};--p:${id === 'de' && dark ? '#14211b' : '#fff'}`; e.innerHTML = svg(id); return e; };

  let link = 'Connexion…', dirty = true, view = null, known = null, pick = null, span = 12, shown = innerWidth > 760 ? 16 : 10, talk = null, idle = 0, prices = {}, focusOut = null, play = null;            // `play` : une chute passée en cours de replay ; sinon, le direct
  const real = X.live({
    change(c, p) { if (play) return; dirty = true; if (c) { const old = prices[c]; if (old !== p) { if (old) floor.tick(c, p - old); prices[c] = p; } } },
    link(text) { if (text !== link) { link = text; dirty = true; } },
    stale() { if (!play) location.reload(); },               // page ouverte avant la dernière leçon : elle se recharge, sauf pendant un replay
  });
  let live = real;

  // --- Les robots au bord du terrain ------------------------------------------------------------------

  const team = {}, ranks = {};
  for (const id of IDS) {
    const li = make('li'), b = make('button'), t = { li, b, face: face(id, true), name: make('b', '', NAME[id]), value: make('span', '', '…'), state: make('small', '', ' ') }, money = make('span', 'm');
    money.append(t.value, make('i', '', '\u00a0$')); b.append(t.face, t.name, money, t.state); b.setAttribute('aria-pressed', 'false'); b.title = HOW[id]; b.onclick = () => choose(id); li.append(b); $('team').append(li); team[id] = t;
    const row = make('li'), rb = make('button'), r = { li: row, n: make('span', 'n'), value: make('span', 'm'), gain: make('small'), stats: make('p') }, how = make('span', 'how'), end = make('span', 'r');
    how.append(make('p', '', HOW[id]), r.stats); end.append(r.value, r.gain); rb.append(r.n, face(id), make('b', '', NAME[id]), end, how); rb.onclick = () => choose(id); row.append(rb); $('ranks').append(row); ranks[id] = r;
    $('rules').append(make('dt', '', NAME[id]), make('dd', '', EXACT[id]));
    if (BEFORE[id]) { const tr = make('tr'); tr.append(make('td', '', NAME[id]), make('td', 'm', `${N0.format(BEFORE[id])} $`)); $('before').append(tr); }
  }
  /** Un robot choisi : le terrain, le graphique et les listes ne montrent plus que lui. */
  function choose(id) {
    pick = pick === id ? null : id; shown = innerWidth > 760 ? 16 : 10; dirty = true;
    document.body.classList.toggle('focus', !!pick);
    for (const k of IDS) { team[k].li.classList.toggle('on', k === pick); team[k].b.setAttribute('aria-pressed', String(k === pick)); ranks[k].li.classList.toggle('on', k === pick); }
    talk = pick ? { text: `${SAY[pick]}. ${EXACT[pick]}`, till: Infinity, id: pick } : null;
    draw();
  }

  // --- Le terrain -------------------------------------------------------------------------------------

  const floor = window.Terrain.mount($('floor'), {
    names: NAME, wait: E.RULE.hour,
    box(r) { const f = $('field').getBoundingClientRect(); return [f.left - r.left, f.top - r.top, f.right - r.left, f.bottom - r.top]; },
    feet(r) { return Object.fromEntries(IDS.map((id) => { const f = team[id].face.getBoundingClientRect(); return [id, [f.left + f.width / 2 - r.left, f.top - r.top + 4]]; })); },
    read(q) {
      const e = $('read');
      e.hidden = !q;
      if (!q) return;
      const f = q.f, who = view ? IDS.flatMap((id) => view.s.robots[id].open.filter((p) => p.c === q.c).map(() => NAME[id])) : [];
      e.replaceChildren(make('b', '', q.c), make('span', 'm', `  ${sig.format(f.p)} $`), make('br'), make('span', '', `${pct(f.r60)} en une heure, ${pct(f.r24)} en un jour`), make('br'), make('span', '', f.quiet ? 'Trop peu échangée pour être achetée' : `Volume × ${N1.format(Math.max(f.x15, f.x60))}`));
      if (who.length) e.append(make('br'), make('b', '', `Achetée par ${who.join(', ')}`));
      const w = e.offsetWidth, h = e.offsetHeight;
      e.style.left = `${clamp(q.x - w / 2, 6, q.width - w - 6)}px`; e.style.top = `${q.y - h - 14 < 4 ? q.y + 16 : q.y - h - 14}px`;
    },
  });
  new ResizeObserver(() => floor.measure()).observe($('board')); new ResizeObserver(() => floor.measure()).observe($('team'));

  // --- Ce que montre l'écran -------------------------------------------------------------------------

  function present() {
    if (!live.s) return null;
    const time = live.time(), t = live.s.t + TURN, bars = {};
    for (const c in live.now) if (live.now[c].t === t || !live.ready) bars[c] = live.now[c].b;
    const s = live.ready ? A.during(live.s, t, bars) : live.s, price = (c) => bars[c]?.[3] ?? A.lastOf(live.s, c), F = A.glance(live.s, bars, clamp((time - t) / TURN, 0, 1)), can = Object.fromEntries(Object.entries(F).filter(([, f]) => !f.quiet));
    const names = Object.keys(can), market = names.length ? E.market(can, names) : null, aims = live.ready && time < t + TURN ? A.aim(s, t + TURN, can, undefined, ROBOTS.filter((r) => r.choose).map((r) => r.id)) : {}, value = Object.fromEntries(IDS.map((id) => [id, A.valueOf(s, s.robots[id], price)]));
    if (market) market.now = E.moment(market);                               // le Dé, Élève et Élève double ne choisissent qu'à la fin du tour
    const open = IDS.flatMap((id) => s.robots[id].open.map((p) => { const q = price(p.c) ?? p.p; return { id, p, q, move: q / p.p - 1, r: A.worth(s, p, q) / p.k - 1, due: p.t + OWN[id].hold * MIN }; }));
    const late = (id) => (!s.all && time < (SINCE[id] ?? 0) ? 1 : 0);                      // pas encore entré : en bas du classement
    return { time, end: t + TURN, s, F, aims, market, value, open, late, order: [...IDS].sort((a, b) => late(a) - late(b) || value[b] - value[a] || IDS.indexOf(a) - IDS.indexOf(b)) };
  }

  /** Les achats et les ventes depuis la dernière image, pour les annoncer. */
  function news(v) {
    const now = new Map(v.open.map((o) => [`${o.id} ${o.p.c} ${o.p.t}`, o]));
    if (known && live.ready) {
      for (const [k, o] of now) if (!known.has(k)) { announce(o.id, `${SAY[o.id]} achète ${o.p.c} : ${why(o.id, o.p.f)}.`); floor.tell({ kind: 'achat', id: o.id, c: o.p.c }); }
      for (const [k, o] of known) if (!now.has(k)) {
        const x = v.s.robots[o.id].last.findLast((z) => z.c === o.p.c && z.t === o.p.t);
        if (x) { announce(o.id, `${SAY[o.id]} revend ${x.c} : ${ENDS[x.w]}, ${pct(x.r)}.`); floor.tell({ kind: 'vente', id: o.id, c: x.c, gain: x.g, text: nb(pct(x.r)) }); }
      }
    }
    if (live.ready) known = now;
  }
  const line = [];
  function announce(id, text) { line.push({ id, text }); if (line.length > 6) line.shift(); const li = team[id].li; li.classList.remove('bump'); void li.offsetWidth; li.classList.add('bump'); }

  function sayOf(v) {
    const now = Date.now();
    if (!v) return link ? `${link}${/[.…]$/.test(link) ? '' : '. Je réessaie.'}` : 'J\'ouvre l\'arène…';
    if (!live.ready) return `Je rattrape les derniers tours : ${Math.round(100 * live.progress)} %`;
    if (play && !play.on && play.t >= play.last) return `Fin de la chute. Élève double : ${gain(v.value.double - RULE.start)}. Élève : ${gain(v.value.eleve - RULE.start)}.`;
    if (link && !play) return `${link}. Les robots rattraperont les tours manqués.`;
    if (talk && now < talk.till && !(talk.id === undefined && line.length && now > talk.from + 2500)) return talk.text;
    if (line.length) { const x = line.shift(); talk = { text: x.text, from: now, till: now + (line.length ? 3500 : 8000) }; return talk.text; }
    const names = Object.entries(v.aims), first = v.order[0], best = v.value[first], held = [...v.open].sort((a, b) => b.r - a.r)[0], moving = Object.values(v.F).filter((f) => Math.abs(f.r60) >= 0.02).length;
    const lines = [
      !v.s.robots[first].n && !v.s.robots[first].open.length ? `${SAY[first]} mène sans avoir encore joué : tous les autres perdent.` : `${SAY[first]} mène avec ${usd(best)}.${best < RULE.start ? ' Personne ne gagne d\'argent pour l\'instant.' : ''}`,
      ...(v.market && !v.late('eleve') ? [v.market.now ? `Chute du marché ! ${v.late('double') ? 'Élève choisit sa crypto' : 'Élève et Élève double choisissent leurs cryptos'}.` : `Le marché est à ${pct(v.market.hour)} en une heure. ${v.late('double') ? 'Élève attend' : 'Élève et Élève double attendent'} ${pct(E.RULE.hour)}.`] : []),
      names.length ? `En ce moment, ${names.map(([id, c]) => `${SAY[id]} vise ${c}`).join(', ')}.` : `${N0.format(moving)} cryptos sur ${Object.keys(v.F).length} bougent de plus de 2 %. Aucune ne plaît aux robots.`,
      ...(held ? [`Meilleur achat en cours : ${held.p.c}, ${pct(held.r)} pour ${SAY[held.id].replace('Le ', 'le ')}.`] : []),
    ];
    talk = { text: lines[idle++ % lines.length], from: now, till: now + 7000 };
    return talk.text;
  }

  // --- Les cartes ------------------------------------------------------------------------------------

  let order = '';
  function ranking(v) {
    const key = v.order.join();
    if (key !== order) {
      const list = $('ranks'), from = Object.fromEntries(IDS.map((id) => [id, ranks[id].li.offsetTop]));
      list.append(...v.order.map((id) => ranks[id].li));
      if (order && !matchMedia('(prefers-reduced-motion: reduce)').matches) for (const id of IDS) { const d = from[id] - ranks[id].li.offsetTop; if (d) ranks[id].li.animate([{ transform: `translateY(${d}px)` }, { transform: 'none' }], { duration: 520, easing: 'cubic-bezier(.3,1.2,.4,1)' }); }
      order = key;
    }
    v.order.forEach((id, i) => {
      const r = v.s.robots[id], g = v.value[id] / RULE.start - 1, e = ranks[id], t = team[id], n = r.open.length, aims = v.aims[id];
      put(e.n, i + 1); put(e.value, usd(v.value[id])); put(e.gain, pct(g, 2)); e.gain.className = tone(g);
      put(e.stats, v.late(id) ? `Entre en jeu le ${when({ day: 'numeric', month: 'long' })(SINCE[id])} à ${hour(SINCE[id])}.` : `${r.n ? `${plural(r.n, 'trade')}, ${Math.round(100 * r.wins / r.n)} % gagnants` : 'Aucun trade fini'}${PUPILS.includes(id) && v.market && !n ? `. Marché à ${pct(v.market.hour)}, il attend ${pct(E.RULE.hour)}.` : ''}`);
      put(t.name, innerWidth < 760 && SHORT[id] || NAME[id]); put(t.value, (innerWidth < 400 ? N0 : N2).format(v.value[id])); t.li.classList.toggle('first', i === 0);
      put(t.state, r.ko ? 'éliminé' : v.late(id) ? 'bientôt' : aims ? `vise ${aims}` : n ? `tient ${n}` : !PUPILS.includes(id) ? 'cherche' : v.market?.now ? 'choisit' : 'attend');
      const cls = `bot ${id} ${r.ko || v.late(id) ? 'dort' : n ? 'tient' : 'cherche'}`, bot = t.face.firstChild;
      if (bot.getAttribute('class') !== cls) bot.setAttribute('class', cls);
    });
    put('since', play ? 'poches neuves' : `départ le ${when({ day: 'numeric', month: 'long' })(v.s.from)}`);
  }

  function positions(v) {
    const list = $('held'), open = v.open.filter((o) => !pick || o.id === pick).sort((a, b) => a.due - b.due || IDS.indexOf(a.id) - IDS.indexOf(b.id)), key = open.map((o) => o.id + o.p.c + o.p.t).join();
    put('count', open.length ? plural(open.length, 'achat') : ''); $('heldkey').hidden = !open.length;
    if (list.dataset.key !== `${pick}${key}`) {
      list.dataset.key = `${pick}${key}`;
      list.replaceChildren(...(open.length ? open.map((o) => { const li = make('li'), path = make('span', 'path'); path.append(make('i'), make('u')); li.append(face(o.id), make('b', '', o.p.c), path, make('span', 'm'), make('span', 'm dim')); li.title = `${SAY[o.id]} : ${nb(why(o.id, o.p.f))}`; return li; }) : [make('li', 'none', pick ? `${SAY[pick]} ne tient rien.` : 'Aucun robot ne tient de crypto.')]));
    }
    open.forEach((o, i) => {
      const [, , path, g, t] = list.children[i].children, { stop, goal } = OWN[o.id], far = Number.isFinite(goal) ? goal : stop, x = clamp((o.move + stop) / (stop + far), 0, 1) * 100, zero = 100 * stop / (stop + far), bar = path.firstChild;
      path.lastChild.style.left = `${zero}%`;
      bar.style.cssText = `left:${Math.min(x, zero)}%;width:${Math.max(1.5, Math.abs(x - zero))}%;background:var(--${o.r >= 0 ? 'gain' : 'loss'})`;                       // la couleur suit le gain net, frais compris
      put(g, pct(o.r)); g.className = `m ${tone(o.r)}`; put(t, o.p.hit ? 'vend' : left(o.due - v.time));
    });
  }

  let logged = '', fresh = null;
  function trades(v) {
    const list = IDS.filter((id) => !pick || id === pick).flatMap((id) => v.s.robots[id].last.map((x) => ({ id, x }))).sort((a, b) => b.x.e - a.x.e || IDS.indexOf(a.id) - IDS.indexOf(b.id)), key = `${pick}${shown}${list.length}${list[0]?.x.e}${list[0]?.id}${list[0]?.x.c}`;
    put('logtitle', pick ? `Derniers trades de ${SAY[pick].replace('Le ', '')}` : 'Derniers trades'); $('all').hidden = !pick;
    if (key === logged) return;
    logged = key;
    const seen = fresh; fresh = new Set(list.map(({ id, x }) => id + x.c + x.t));
    $('trades').replaceChildren(...(list.length ? list.slice(0, shown).map(({ id, x }) => {
      const li = make('li', seen && !seen.has(id + x.c + x.t) && !pick ? 'new' : '');
      li.append(make('span', 'm dim hour', hour(x.e)), face(id), make('b', '', x.c), make('span', `m r ${tone(x.r)}`, pct(x.r)), make('span', `m r money ${tone(x.r)}`, gain(x.g)), make('p', '', `${NAME[id]}, ${why(id, x.f)}. ${ENDS[x.w][0].toUpperCase()}${ENDS[x.w].slice(1)}.`));
      return li;
    }) : [make('li', 'none', 'Aucun trade fini.')]));
    $('more').hidden = list.length <= shown;
  }
  $('more').onclick = () => { shown += 20; dirty = true; }; $('all').onclick = () => choose(pick);

  // --- La course -------------------------------------------------------------------------------------

  const S = (tag, a = {}, text) => { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const k in a) e.setAttribute(k, a[k]); if (text !== undefined) e.textContent = nb(text); return e; };
  let plot = null, crossAt = null;
  function race(v) {
    const svgEl = $('lines'), W = svgEl.clientWidth, H = svgEl.clientHeight;
    if (!W) return;
    const from = Math.max(v.s.from, span ? v.time - span * HOUR : 0), rows = [...v.s.curve.filter(([t]) => t >= from - TURN && t < v.time), [v.time, ...IDS.map((id) => (v.late(id) ? null : v.value[id]))]], on = IDS.filter((id) => !v.late(id)), known_ = (z) => z !== null && z !== undefined, all = rows.flatMap((r) => r.slice(1)).filter(known_);
    const small = W < 520, L = 46, R = small ? 34 : 122, T = 10, B = 24, lo0 = Math.min(...all, RULE.start), hi0 = Math.max(...all, RULE.start), pad = Math.max(4, (hi0 - lo0) * 0.08), step = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250].find((s) => (hi0 - lo0 + 2 * pad) / s <= (small ? 5 : 6)) ?? 500;
    const lo = Math.floor((lo0 - pad) / step) * step, hi = Math.ceil((hi0 + pad) / step) * step, t0 = rows[0][0], x = (t) => L + (t - t0) / Math.max(1, v.time - t0) * (W - L - R), y = (z) => T + (hi - z) / (hi - lo) * (H - T - B);
    const grid = S('g', { class: 'grid' }), out = [grid];
    for (let z = lo; z <= hi + 1e-6; z += step) { const start = Math.abs(z - RULE.start) < 1e-6; grid.append(S('line', { x1: L, x2: W - R, y1: y(z), y2: y(z), class: start ? 'start' : '' }), S('text', { x: L - 8, y: y(z) + 4, 'text-anchor': 'end' }, N0.format(z))); }
    const hours = (v.time - t0) / HOUR, every = [1, 2, 3, 6, 12, 24, 48, 96, 168, 336].find((h) => hours / h <= (small ? 4 : 7)) ?? 720, day0 = new Date(t0); day0.setHours(0, 0, 0, 0);
    for (let t = day0.getTime(); t < v.time; t += every * HOUR) if (x(t) >= L && t >= t0 && x(t) < W - R - 8) grid.append(S('text', { x: x(t), y: H - 6, 'text-anchor': x(t) < L + 16 ? 'start' : 'middle' }, every >= 24 ? day(t) : hour(t)));
    const ends = on.map((id) => ({ id, y: y(v.value[id]) })).sort((a, b) => a.y - b.y), room = small ? 21 : 24;
    for (let n = 0; n < 12; n++) for (let i = 1; i < ends.length; i++) { const d = room - (ends[i].y - ends[i - 1].y); if (d > 0) { ends[i].y += d / 2; ends[i - 1].y -= d / 2; } }
    const push = Math.max(0, 11 - ends[0].y) - Math.max(0, ends.at(-1).y - (H - B)); for (const e of ends) e.y += push;
    for (const id of v.order.filter((q) => on.includes(q)).reverse()) {
      const i = IDS.indexOf(id) + 1, d = rows.filter((r) => known_(r[i])).map((r, k) => `${k ? 'L' : 'M'}${x(r[0]).toFixed(1)} ${y(r[i]).toFixed(1)}`).join(''), off = pick && pick !== id ? ' off' : '', e = ends.find((q) => q.id === id), c = COLORS[id][1];
      out.push(S('path', { d, class: `w${id === 'double' ? ' twin' : ''}${off}`, stroke: c }), ...(id === 'double' ? [S('path', { d, class: `core${off}` })] : []), S('circle', { cx: x(v.time), cy: y(v.value[id]), r: 3.6, fill: c, class: off }));
      const mark = S('g', { class: off, transform: `translate(${W - R + 9} ${e.y - 10}) scale(${20 / 48})`, style: `--c:${c};--d:${COLORS[id][2]};--p:#fff` }); mark.innerHTML = svg(id).replace('<svg viewBox="0 0 48 48"', '<svg width="48" height="48" viewBox="0 0 48 48"'); out.push(mark);
      if (!small) out.push(S('text', { x: W - R + 35, y: e.y + 4.5, class: off }, usd(v.value[id])));
    }
    svgEl.setAttribute('viewBox', `0 0 ${W} ${H}`); svgEl.replaceChildren(...out);
    plot = { rows, x, y, W, H, L, R, T, B };
    cross();
  }
  function cross() {
    const tip = $('cross'); $('lines').querySelector('.cross')?.remove();
    tip.hidden = crossAt === null || !plot;
    if (tip.hidden) return;
    const { rows, x, y, W, H, L, R, T, B } = plot, r = rows.reduce((a, b) => (Math.abs(x(b[0]) - crossAt) < Math.abs(x(a[0]) - crossAt) ? b : a)), g = S('g', { class: 'cross' });
    g.append(S('line', { x1: x(r[0]), x2: x(r[0]), y1: T, y2: H - B })); const there = IDS.filter((id) => typeof r[IDS.indexOf(id) + 1] === 'number'); for (const id of there) g.append(S('circle', { cx: x(r[0]), cy: y(r[IDS.indexOf(id) + 1]), r: 4, fill: COLORS[id][1] })); $('lines').append(g);
    const table = make('table'), head = make('b', '', `${day(r[0])}, ${hour(r[0])}`);
    for (const id of there.sort((a, b) => r[IDS.indexOf(b) + 1] - r[IDS.indexOf(a) + 1])) { const tr = make('tr'), dot = make('i'); dot.style.cssText = `display:inline-block;width:9px;height:9px;border-radius:50%;margin-right:7px;background:${COLORS[id][1]}`; const td = make('td'); td.append(dot, NAME[id]); tr.append(td, make('td', 'm', usd(r[IDS.indexOf(id) + 1]))); table.append(tr); }
    tip.replaceChildren(head, table); const w = tip.offsetWidth; tip.style.left = `${x(r[0]) + w + 22 > W ? x(r[0]) - w - 14 : x(r[0]) + 14}px`; tip.style.top = `${T}px`;
  }
  $('lines').addEventListener('pointermove', (e) => { crossAt = e.clientX - $('lines').getBoundingClientRect().left; cross(); }); $('lines').addEventListener('pointerdown', (e) => { crossAt = e.clientX - $('lines').getBoundingClientRect().left; cross(); });
  $('lines').addEventListener('pointerleave', () => { crossAt = null; cross(); }); document.addEventListener('pointerdown', (e) => { if (!$('plot').contains(e.target)) { crossAt = null; cross(); } });
  for (const b of $('spans').children) b.onclick = () => { span = +b.dataset.span; for (const o of $('spans').children) o.setAttribute('aria-pressed', String(o === b)); draw(); };
  new ResizeObserver(() => draw()).observe($('plot'));

  // --- Revoir une chute passée ------------------------------------------------------------------------

  const DAYS = PAST.days, won = (l) => l.filter((x) => x.double.gain > 0).length;
  let picked = DAYS.length - 1, opening = 0, cache = null;
  /** Une barre par chute : ce qu'Élève double en a fait, avec une poche neuve. */
  function falls() {
    const svgEl = $('falls'), n = DAYS.length, frame = $('scroll'), W = Math.max(frame.clientWidth - 36, n * 13), H = 230;
    if (frame.clientWidth < 50) return;
    svgEl.style.width = `${W}px`; svgEl.setAttribute('viewBox', `0 0 ${W} ${H}`);
    const top = 16, bottom = H - 30, all = DAYS.map((x) => x.double.gain), hi = Math.max(0, ...all), lo = Math.min(0, ...all), y = (v) => top + (hi - v) / (hi - lo) * (bottom - top), w = W / n, thick = Math.min(26, Math.max(6, w - 4)), out = [];
    let last = -99;
    DAYS.forEach((x, i) => {
      const g = x.double.gain, a = y(Math.max(0, g)), h = Math.max(1.5, Math.abs(y(g) - y(0))), mid = i * w + w / 2, month = x.d.slice(0, 7);
      out.push(S('rect', { class: `${g >= 0 ? 'up' : 'down'}${i === picked ? ' on' : ''}`, x: (mid - thick / 2).toFixed(1), y: a.toFixed(1), width: thick.toFixed(1), height: h.toFixed(1), rx: 3 }));
      if (i === picked) out.push(S('path', { class: 'pick', d: `M${mid.toFixed(1)} ${(g >= 0 ? a - 4 : a + h + 4).toFixed(1)}l-5 ${g >= 0 ? -7 : 7}h10z` }));
      if ((!i || month !== DAYS[i - 1].d.slice(0, 7)) && i * w - last > 62) { last = i * w; out.push(S('text', { x: (i * w + 2).toFixed(1), y: H - 8 }, monthOf(x.a))); }
    });
    out.push(S('line', { class: 'axis', x1: 0, x2: W, y1: y(0), y2: y(0) })); svgEl.replaceChildren(...out);
  }
  const monthOf = (t) => when({ month: 'short', year: '2-digit' })(t).replace('.', '');
  function select(i) {
    picked = clamp(i, 0, DAYS.length - 1);
    const x = DAYS[picked], p = make('p');
    p.textContent = nb(`Élève double, le ${long(x.a)} à ${hour(x.a)} : ${plural(x.double.n, 'achat')}${x.double.stops ? `, ${plural(x.double.stops, 'stop')}` : ''}. Élève : ${gain(x.eleve.gain)} en ${plural(x.eleve.n, 'achat')}.`);
    $('picked').replaceChildren(make('strong', tone(x.double.gain / RULE.start), gain(x.double.gain)), p); $('prev').disabled = picked === 0; $('after').disabled = picked === DAYS.length - 1; falls();
    const w = $('falls').getBoundingClientRect().width / DAYS.length, at = (picked + 0.5) * w, frame = $('scroll'), seen = frame.clientWidth; if (at < frame.scrollLeft + 30 || at > frame.scrollLeft + seen - 40) frame.scrollLeft = at - seen / 2;      // la barre choisie reste visible
  }
  const extreme = (better) => DAYS.reduce((b, x, i) => (better(x.double.gain, DAYS[b].double.gain) ? i : b), 0);
  $('falls').addEventListener('click', (e) => { const r = $('falls').getBoundingClientRect(); select(Math.floor((e.clientX - r.left) / r.width * DAYS.length)); });
  $('prev').onclick = () => select(picked - 1); $('after').onclick = () => select(picked + 1); $('best').onclick = () => select(extreme((a, b) => a > b)); $('bad').onclick = () => select(extreme((a, b) => a < b));
  put('score', `${won(DAYS)} gagnantes sur ${DAYS.length}`);
  put('pastkey', `Ce qu'Élève double a gagné ou perdu à chaque chute du marché, avec 1 000 $ fictifs au départ de chacune. Il joue avec ses leçons d'octobre 2025 : il n'avait jamais vu ces prix. Dans le replay, les prix sont les vrais toutes les 5 minutes ; entre deux, le mouvement est dessiné.`);

  const SPEEDS = [['Lent', 1], ['Normal', 4], ['Rapide', 12]];         // minutes de marché par seconde
  $('speeds').replaceChildren(...SPEEDS.map(([name, v]) => { const b = make('button', '', name); b.onclick = () => { play.speed = v; dirty = true; }; b.dataset.v = v; return b; }));
  /** Change de source : le direct, ou une chute. Rien de l'ancienne ne doit rester à l'écran. */
  function source(x) { play = x; live = x ?? real; known = fresh = null; logged = order = ''; line.length = 0; talk = pick ? talk : null; prices = {}; document.body.classList.toggle('replaying', !!x); $('bar').hidden = !x; ticked = Date.now(); dirty = true; }
  const jump = (t) => { play.go(t); known = null; line.length = 0; if (!pick) talk = null; ticked = Date.now(); dirty = true; };
  async function replay(i) {
    const x = DAYS[i], mine = ++opening, b = $('watch'), { first, last } = R.span(x);
    b.disabled = true; put(b, 'Je relis les prix…');
    try {
      if (cache?.x !== x) { const r = await fetch(R.nameOf(x), { signal: AbortSignal.timeout(30000) }); if (!r.ok) throw new Error(`fichier : ${r.status}`); cache = { x, data: await r.json() }; }
      if (mine === opening) {
        source(R.open(x, R.unpack(cache.data, R.ticksOf(x, PAST), first, last)));
        $('marks').replaceChildren(...play.marks.map(({ t, kind, gain: g }) => { const e = make('i', kind === 'achat' ? '' : g < 0 ? 'perte' : 'vente'); e.style.left = `${100 * (t - play.first) / (play.last - play.first)}%`; return e; }));
        scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      }
    } catch { cache = null; put('pastkey', 'Les prix de ce jour-là ne se chargent pas : réessaie dans un instant.'); }
    if (mine === opening) { b.disabled = false; put(b, 'Revoir cette chute'); }
  }
  const backToLive = () => { opening++; source(null); };
  $('watch').onclick = () => replay(picked); $('back').onclick = backToLive;
  const toPast = () => { $('past').scrollIntoView({ behavior: 'smooth', block: 'center' }); $('watch').focus({ preventScroll: true }); };
  $('rewind').onclick = toPast; if (location.hash === '#chutes') requestAnimationFrame(toPast);
  $('play').onclick = () => { if (!play.on && play.t >= play.last) jump(play.first); play.on = !play.on; ticked = Date.now(); dirty = true; };
  $('next').onclick = () => { const m = play.marks.find((q) => q.t > play.t + 1000); if (m) jump(m.t + 20000); };
  $('seek').oninput = (e) => jump(play.first + e.target.value / 1000 * (play.last - play.first));
  document.addEventListener('keydown', (e) => { if (play && e.key === 'Escape') backToLive(); });
  function controls() {
    if (!play) return;
    const part = (play.t - play.first) / (play.last - play.first); $('seek').value = 1000 * part; $('seek').style.setProperty('--at', `${100 * part}%`); $('seek').setAttribute('aria-valuetext', `${day(play.t)} à ${hour(play.t)}`); put('at', `${day(play.t)} ${hour(play.t)}`);
    $('play').setAttribute('aria-label', play.on ? 'Pause' : 'Lecture'); $('playicon').setAttribute('d', play.on ? 'M8 5V19M16 5V19' : 'M8 5L19 12L8 19Z'); $('next').disabled = !play.marks.some((q) => q.t > play.t + 1000);
    for (const b of $('speeds').children) b.setAttribute('aria-pressed', String(+b.dataset.v === play.speed));
  }
  new ResizeObserver(() => select(picked)).observe($('scroll'));

  // --- L'affichage -----------------------------------------------------------------------------------

  function draw() {
    const v = view = present(), ok = v && live.ready && !link && !play;
    document.body.classList.toggle('catching', !!v && !live.ready);             // pendant le rattrapage, les montants sont encore provisoires : ils sont pâles
    $('status').className = play ? 'again' : ok ? 'on' : link && link !== 'Connexion…' ? 'off' : ''; put('state', play ? `Replay du ${long(play.first)}` : ok ? 'En direct' : link || 'Je rattrape…');
    const text = sayOf(v); put('say', text); $('say').className = ok || link || play ? '' : 'dimmed'; controls();
    if (!v) return;
    news(v); ranking(v); positions(v); trades(v); race(v);
    floor.show({ F: v.F, aims: v.aims, market: v.market, pick, held: v.open.map((o) => ({ id: o.id, c: o.p.c, r: o.r, text: nb(pct(o.r)) })) });
    put('coins', N0.format(Object.keys(v.s.ticks).length));
  }
  if (IDS.includes(location.hash.slice(1))) choose(location.hash.slice(1));                 // ouverte depuis la page de tous les robots
  addEventListener('hashchange', () => { const id = location.hash.slice(1); if (IDS.includes(id) && id !== pick) choose(id); });
  let drawn = 0, ticked = 0;
  setInterval(() => {
    const now = Date.now(), time = live.time();
    put('clock', play ? hour(time) : live.ready ? full(time) : '');
    if (play) { if (play.on) { play.tick(Math.min(1000, now - ticked)); dirty = true; } ticked = now; }
    if (view && live.ready) { const rest = view.end - time; put('left', rest > 0 ? left(rest) : '…'); $('turn').className = rest < 30000 ? 'soon' : ''; $('pace').style.width = `${clamp(100 - 100 * rest / TURN, 0, 100).toFixed(2)}%`; }
    if (document.hidden) return;
    if (dirty && now - drawn > (play ? 110 : 240) || now - drawn > 1000) { dirty = false; drawn = now; draw(); }
  }, 120);

  document.addEventListener('visibilitychange', () => {
    clearTimeout(focusOut);
    if (document.hidden) focusOut = setTimeout(() => { real.sleep(); known = null; line.length = 0; if (play) play.on = false; }, 20000); else { real.wake(); ticked = Date.now(); dirty = true; }
  });
  window.addEventListener('pageshow', () => real.wake());
  window.Page = { live: real, get play() { return play; }, get view() { return view; }, dots: () => [...floor.dots].map(([c, d]) => [c, d.x, d.y]) };                       // pour les essais
})();
