/* L'écran de tous les robots : la mer, la liste et les derniers trades. Ne décide de rien : les comptes viennent de robots-comptes.js. */
(function () {
  'use strict';
  const A = window.Arene, X = window.ArenePrix, P = window.Panique, Q = window.Prix, C = window.Comptes, { svg, COLORS } = window.Robots, { LIST, GROUPS } = C, IDS = LIST.map((r) => r.id), BY = Object.fromEntries(LIST.map((r) => [r.id, r]));
  const $ = (id) => document.getElementById(id), nb = (text) => String(text).replace(/ ([%$:!?;])/g, '\u00a0$1');
  const put = (e, text) => { e = typeof e === 'string' ? $(e) : e; text = nb(text); if (e.textContent !== text) e.textContent = text; };
  const make = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = nb(text); return e; };
  const N = (d) => new Intl.NumberFormat('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d }), N0 = N(0), N2 = N(2), clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const sign = (x) => (x > 0 ? '+' : x < 0 ? '−' : ''), usd = (x) => `${N2.format(x)} $`, gain = (x) => sign(+x.toFixed(2)) + usd(Math.abs(x)), pct = (x, d = 1) => `${sign(+(100 * x).toFixed(d))}${N(d).format(Math.abs(100 * x))} %`;
  const tone = (x) => (x >= 0.00005 ? 'up' : x <= -0.00005 ? 'down' : ''), plural = (n, w) => `${N0.format(n)} ${w}${n > 1 ? 's' : ''}`;
  const when = (o) => { const f = new Intl.DateTimeFormat('fr-FR', o); return (t) => f.format(t); }, hour = when({ hour: '2-digit', minute: '2-digit' }), dayLong = when({ day: 'numeric', month: 'long' }), dayShort = when({ day: 'numeric', month: 'short' });
  const ago = (ms) => { const m = Math.max(1, Math.round(ms / 60000)); return m < 60 ? `il y a ${m} min` : m < 2880 ? `il y a ${Math.round(m / 60)} h` : `il y a ${Math.round(m / 1440)} jours`; };
  const face = (id, dark) => { const e = make('span', 'face'), [c, l, d] = COLORS[id]; e.style.cssText = `--c:${dark ? c : l};--d:${d};--p:${id === 'de' && dark ? '#14211b' : '#fff'}`; e.innerHTML = svg(id); return e; };
  const still = matchMedia('(prefers-reduced-motion: reduce)');

  // --- Les comptes ----------------------------------------------------------------------------------

  let dirty = true, order = [], logged = '', known = null, asleep = null, spot = {};
  const links = { arene: 'Connexion…', panique: 'Connexion…' }, note = (k) => (text) => { if (links[k] !== text) { links[k] = text; dirty = true; } }, move = () => { dirty = true; };
  const arena = X.live({ change: move, link: note('arene'), stale: () => location.reload() }), panic = Q.live(P.RULE.opened, { change: move, link: note('panique') });
  const read = (k) => { try { return localStorage.getItem(C.KEYS[k]); } catch { return null; } };

  function accounts() {
    const all = Object.fromEntries(IDS.map((id) => [id, undefined]));                        // undefined : pas encore lu ; null : jamais lancé sur cet appareil
    if (arena.s) {
      const t = arena.s.t + A.TURN, bars = {}; for (const c in arena.now) if (arena.now[c].t === t || !arena.ready) bars[c] = arena.now[c].b;
      Object.assign(all, C.arena(arena.ready ? A.during(arena.s, t, bars) : arena.s, (c) => bars[c]?.[3] ?? A.lastOf(arena.s, c), arena.time()));
    }
    if (panic.s) {
      const t = panic.s.t + P.MIN, bars = {}; for (const [c, x] of Object.entries(panic.now)) if (x.t === t) bars[c] = x.bar;
      all.panique = C.panic(P.during(panic.s, t, bars), (c) => bars[c]?.[3] ?? panic.s.past[c]?.at(-1));
    }
    all.fougue = C.fougue(read('fougue')); all.trading = C.trading(read('trading'), (c) => spot[c] ?? null);
    return all;
  }
  /** Trading peut tenir du BTC, de l'ETH, du SOL, du DOGE ou du SHIB : leur prix n'est lu que dans ce cas. */
  async function prices() {
    const coins = [...new Set(C.held(read('trading')))].filter((c) => /^(BTC|ETH|SOL|DOGE|SHIB)$/.test(c));
    if (!coins.length || document.hidden) return;
    try { const l = await X.ask(`ticker/price?symbols=${encodeURIComponent(JSON.stringify(coins.map((c) => c + 'USDT')))}`); for (const x of l ?? []) spot[x.symbol.slice(0, -4)] = +x.price; dirty = true; } catch { /* le prix d'achat sert en attendant */ }
  }

  function stateOf(id, a) {
    if (a === undefined) return 'Je lis son compte…';
    if (a === null) return `Jamais ${id === 'fougue' ? 'lancée' : 'lancé'} sur cet appareil. Ouvre sa page pour commencer.`;
    if (a.soon) return `Entre en jeu le ${dayLong(a.since)} à ${hour(a.since)}.`;
    const seen = a.seen && Date.now() - a.seen > 120000 ? ` Vu ${ago(Date.now() - a.seen)}.` : '';
    if (a.out) return `${id === 'fougue' ? 'Poche gelée : trop de pertes.' : 'Éliminé : sa poche est trop basse.'}${seen}`;
    if (a.open.length) { const l = [...a.open].sort((x, y) => y.r - x.r), some = l.slice(0, 2).map((p) => `${p.c} (${pct(p.r)})`), more = l.length - some.length; return `Tient ${some.join(more ? ', ' : ' et ')}${more ? ` et ${plural(more, 'autre')}` : ''}.${seen}`; }
    return ({ eleve: 'Attend une chute du marché.', panique: a.braked ? 'En pause : trop de pertes en 24 heures.' : 'Attend une panique.', fougue: `Ne tient rien.${seen}`, trading: `${a.rules ? `${plural(a.rules, 'règle')} ${a.rules > 1 ? 'allumées' : 'allumée'}, rien en cours.` : 'Aucune règle allumée.'}${seen}` })[id] ?? 'Cherche sa prochaine crypto.';
  }

  // --- La mer --------------------------------------------------------------------------------------

  { let d = 'M0 14V7'; for (let x = 0; x < 1600; x += 50) d += `q12.5 -7 25 0t25 0`; for (const p of document.querySelectorAll('.swell path')) p.setAttribute('d', `${d}V14z`); }
  const divers = {}, tags = {}, rows = {}, groups = {};
  for (const g of GROUPS) {
    const zone = make('li'), box = make('section'), list = make('ol'); zone.append(make('b', '', g.name)); $('zones').append(zone); box.append(make('h3', '', g.name), make('p', 'dim', g.say)); if (g.link) { const a = make('a', 'again', g.link[1]); a.href = g.link[0]; box.append(a); } box.append(list); $('list').append(box); groups[g.id] = { zone, list };
  }
  IDS.forEach((id, i) => {
    const li = make('li', id), a = make('a'), bob = make('span', 'bob'), c = COLORS[id][0]; a.href = BY[id].href; li.style.setProperty('--wait', `${(-0.7 * i).toFixed(1)}s`);
    const extra = make('span'); extra.innerHTML = `<svg class="extra balloon" viewBox="0 0 40 62" aria-hidden="true"><path d="M20 44v18" stroke="#6b7a75" stroke-width="1.6"/><ellipse cx="20" cy="22" rx="18" ry="21" fill="${id === 'de' || id === 'panique' ? '#d9431f' : COLORS[id][1]}"/><path d="M20 43l-4 5h8z" fill="${id === 'de' || id === 'panique' ? '#d9431f' : COLORS[id][1]}"/><ellipse cx="13" cy="14" rx="4" ry="6" fill="#fff" opacity=".4"/></svg><svg class="extra buoy" viewBox="0 0 60 24" aria-hidden="true"><ellipse cx="30" cy="12" rx="25" ry="7.500" fill="none" stroke="#fff" stroke-width="8"/><ellipse cx="30" cy="12" rx="25" ry="7.500" fill="none" stroke="#d9431f" stroke-width="8" stroke-dasharray="17 17"/></svg>`;
    bob.append(face(id, true), ...extra.children); a.append(make('i', 'air'), make('i', 'air'), make('i', 'air'), bob); li.append(a); $('divers').append(li); divers[id] = { li, a, c };
    const t = { li: make('li'), b: make('b', '', BY[id].tag ?? BY[id].name), g: make('span', '', '…') }; t.li.append(t.b, t.g); $('tags').append(t.li); tags[id] = t;
    const row = make('li'), l = make('a'), r = { li: row, a: l, n: make('span', 'n'), now: make('p', 'now'), spark: document.createElementNS('http://www.w3.org/2000/svg', 'svg'), v: make('span', 'm v', '…'), g: make('span', 'm g', '') }, text = make('span', 'text');
    l.href = BY[id].href; r.spark.setAttribute('class', 'spark'); r.spark.setAttribute('aria-hidden', 'true'); r.count = make('p'); text.append(r.name = make('b', '', BY[id].name), r.now, r.count); l.append(r.n, face(id), text, r.spark, r.v, r.g, make('i', 'go')); l.title = BY[id].what; row.append(l); groups[GROUPS.find((g) => g.ids.includes(id)).id].list.append(row); rows[id] = r;
  });

  const MARKS = [50, 20, 10, 5, 2, 1, -1, -2, -5, -10, -20, -50, -80], marks = Object.fromEntries([0, ...MARKS].map((m) => { const s = make('span', m ? '' : 'zero'); s.append(make('b', '', m ? pct(m / 100, 0) : 'départ')); $('marks').append(s); return [m, s]; }));
  /** Place chaque robot dans la zone de son groupe, du meilleur au pire. La même échelle au-dessus et au-dessous de l'eau, resserrée loin du départ. */
  function sea(all) {
    const box = $('sea'), W = box.clientWidth, H = box.clientHeight, small = W < 700, left = small ? 48 : 90, gap = small ? 0.35 : 0.6, step = (W - left - (small ? 6 : 40)) / (IDS.length + gap * (GROUPS.length - 1)), size = small ? clamp(step, 26, 44) : 66, air = small ? 0.68 : 0.9, sorted = GROUPS.map((x) => C.rank(all, x.ids)), ids = sorted.flat(), g = Object.fromEntries(ids.map((id) => [id, C.played(all[id]) ? 100 * C.gain(all[id]) : 0])), list = Object.values(g);
    const top = $('top').offsetTop + $('top').offsetHeight + size * (list.some((x) => x >= 0.05) ? 0.6 + air : 1), foot = $('zones').offsetHeight, bottom = H - foot - size / 2 - (small ? 34 : 50), up = Math.asinh(Math.max(3, ...list) * 1.05), down = Math.asinh(Math.max(3, ...list.map((x) => -x)) * 1.05), unit = (bottom - top) / (up + down), level = top + up * unit, y = (x) => level - Math.asinh(x) * unit;
    box.style.setProperty('--level', `${level.toFixed(1)}px`); $('divers').style.setProperty('--size', `${size}px`);
    const taken = []; put(marks[0].firstChild, small ? '0 %' : 'départ'); let last = [level]; for (const m of MARKS) { const at = y(m), ok = at > top - size * 0.6 && at < H - foot - 10 && last.every((q) => Math.abs(q - at) > (small ? 21 : 25)); marks[m].hidden = !ok; if (ok) { last.push(at); marks[m].style.top = `${at.toFixed(1)}px`; marks[m].className = m < 0 ? 'wet' : ''; const b = marks[m].firstChild; taken.push([0, at - 9, b.offsetLeft + b.offsetWidth + 2, at + 9]); } } marks[0].style.top = `${level.toFixed(1)}px`;
    const start = marks[0].firstChild, firsts = sorted.map((l, z) => left + step * (sorted.slice(0, z).flat().length + gap * z)), edges = firsts.map((x, z) => (z ? x - step * gap / 2 : 0));
    sorted.forEach((l, z) => Object.assign(groups[GROUPS[z].id].zone.style, { left: `${edges[z].toFixed(1)}px`, width: `${((edges[z + 1] ?? W) - edges[z]).toFixed(1)}px`, paddingLeft: z ? '' : `${small ? 14 : left}px` }));
    const spots = sorted.flatMap((l, z) => l.map((id, i) => ({ id, x: firsts[z] + step * (i + 0.5), y: y(g[id]) })));
    taken.push([0, level, start.offsetLeft + start.offsetWidth + 3, level + 24]);
    const shared = (a, b) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1])), bodies = spots.flatMap((s) => [[s.id, [s.x - size * 0.38, s.y - size * 0.42, s.x + size * 0.38, s.y + size * 0.42]], ...(g[s.id] >= 0.05 ? [['', [s.x - size * 0.27, s.y - size * (0.5 + air), s.x + size * 0.27, s.y - size * 0.42]]] : [])]);       // le corps, et le ballon des gagnants
    for (const s of spots) {
      const a = all[s.id], on = C.played(a), kind = !on ? 'calm' : g[s.id] >= 0.05 ? 'up' : g[s.id] <= -0.05 ? 'under' : 'calm', d = divers[s.id], t = tags[s.id];
      d.li.className = `${s.id} ${kind}${a === null || a?.soon ? ' asleep' : ''}`; d.li.style.transform = `translate(${s.x.toFixed(1)}px,${s.y.toFixed(1)}px)`;
      put(t.g, a === undefined ? '…' : a === null ? 'à lancer' : a.soon ? 'bientôt' : on ? pct(C.gain(a), small ? 1 : 2) : '0 %'); d.a.setAttribute('aria-label', `${BY[s.id].name}, ${t.g.textContent}`);
      const w = Math.max(t.b.offsetWidth, t.g.offsetWidth) + 2, h = t.li.offsetHeight, half = size / 2, below = s.y + half * (kind === 'calm' ? 1.2 : 1.05) + 2, above = s.y - half - h - (kind === 'up' ? size * air : small ? 1 : 6), roof = $('top').offsetTop + $('top').offsetHeight - 4;
      const tries = [below, above, ...(below < level && below + h * 2 > level ? [level + 13] : []), below + h * 0.6, above - h * 0.6, below + h, above - h].flatMap((q, k) => [0, -7, 7, -13, 13, -20, 20].map((dx, n) => { const x = clamp(s.x + dx, w / 2 + 3, W - w / 2 - 3); return [x - w / 2, q, x + w / 2, q + h, k * 9 + n * 2]; }));
      const cost = (r) => r[4] + 3 * taken.reduce((z, q) => z + shared(r, q), 0) + bodies.reduce((z, [id, q]) => z + (id === s.id ? 0 : shared(r, q)), 0) + (r[1] < roof || r[3] > H - foot - 2 ? 4000 : 0) + (r[1] < level + 5 && r[3] > level - 9 ? 700 : 0), good = tries.reduce((a, r) => { const c = cost(r); return c < a[0] ? [c, r] : a; }, [Infinity, null])[1];      // la place qui gêne le moins
      taken.push(good); t.li.className = `${good[1] + h / 2 > level ? 'wet' : ''}${a === null || a?.soon ? ' asleep' : ''}`; t.li.style.transform = `translate(${((good[0] + good[2]) / 2 - t.li.offsetWidth / 2).toFixed(1)}px,${good[1].toFixed(1)}px)`;
    }
    return sorted;
  }

  // --- La liste et les trades -----------------------------------------------------------------------

  /** La courbe de la poche, avec la ligne du départ. */
  function spark(e, a) {
    const pts = C.played(a) ? [...a.curve.filter((p) => Number.isFinite(p[1])), [Infinity, a.value]] : [], key = pts.length ? `${pts.length} ${pts.at(-1)[1].toFixed(1)}` : '';
    if (e.dataset.key === key) return;
    e.dataset.key = key; e.replaceChildren();
    if (pts.length < 2) return;
    const every = Math.ceil(pts.length / 90), l = pts.filter((_, i) => i % every === 0 || i === pts.length - 1).map((p) => p[1]), lo = Math.min(...l, a.start), hi = Math.max(...l, a.start), span = Math.max(hi - lo, a.start * 0.004), y = (v) => 34 - (v - lo) / span * 30, x = (i) => 2 + i / (l.length - 1) * 122;
    const S = (tag, o) => { const q = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const k in o) q.setAttribute(k, o[k]); return q; };
    e.setAttribute('viewBox', '0 0 130 38'); e.append(S('line', { class: 'base', x1: 2, x2: 124, y1: y(a.start), y2: y(a.start) }), S('path', { d: l.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join('') }), S('circle', { cx: 124, cy: y(l.at(-1)), r: 3, fill: C.gain(a) >= 0 ? 'var(--gain)' : 'var(--loss)' }));
  }
  function list(all, sorted) {
    const ids = sorted.flat();
    if (ids.join() !== order.join()) {
      const from = Object.fromEntries(IDS.map((id) => [id, rows[id].li.offsetTop])); sorted.forEach((l, z) => groups[GROUPS[z].id].list.append(...l.map((id) => rows[id].li)));
      if (order.length && !still.matches) for (const id of IDS) { const d = from[id] - rows[id].li.offsetTop; if (d) rows[id].li.animate([{ transform: `translateY(${d}px)` }, { transform: 'none' }], { duration: 520, easing: 'cubic-bezier(.3,1.2,.4,1)' }); }
      order = ids;
    }
    for (const l of sorted) l.forEach((id, i) => {
      const a = all[id], r = rows[id], on = C.played(a);
      put(r.n, on ? i + 1 : ''); r.li.className = a && !a.soon ? '' : 'quiet'; put(r.now, stateOf(id, a)); put(r.v, a ? usd(a.value) : '–'); put(r.g, on ? pct(C.gain(a), 2) : ''); r.g.className = `m g ${on ? tone(C.gain(a)) : ''}`;
      put(r.count, !a || a.soon ? BY[id].what : a.n ? `${plural(a.n, 'trade')}${a.wins === null ? '' : `, ${Math.round(100 * a.wins / a.n)} % gagnants`}${a.since ? `, depuis le ${dayShort(a.since)}` : ''}` : 'Aucun trade terminé.'); spark(r.spark, a);
    });
  }
  function trades(all) {
    const l = IDS.flatMap((id) => (all[id]?.trades ?? []).map((x) => ({ id, ...x }))).sort((a, b) => b.t - a.t || IDS.indexOf(a.id) - IDS.indexOf(b.id)).slice(0, innerWidth > 1180 ? 24 : 10), name = (x) => `${x.id} ${x.c} ${x.t}`, key = l.map(name).join();
    if (key === logged) return;
    logged = key; const seen = known; known = new Set(l.map(name)); const today = new Date().toDateString();
    $('trades').replaceChildren(...(l.length ? l.map((x) => { const li = make('li', seen?.size && !seen.has(name(x)) && arena.ready ? 'new' : ''); li.title = BY[x.id].name; li.append(make('span', 'm dim', new Date(x.t).toDateString() === today ? hour(x.t) : dayShort(x.t).replace('.', '')), face(x.id), make('b', '', x.c), make('span', `m g ${tone(x.g)}`, x.r === null ? '' : pct(x.r)), make('span', `m g ${tone(x.g)}`, gain(x.g))); return li; }) : [make('li', 'none', 'Aucun trade terminé.')]));
  }
  function sayOf(all) {
    const down = Object.values(links).find((x) => x && x !== 'Connexion…'), on = IDS.filter((id) => C.played(all[id])), win = on.filter((id) => C.gain(all[id]) >= 0.00005).sort((a, b) => C.gain(all[b]) - C.gain(all[a]));
    if (!arena.s && !panic.s) return down ? `${down}. Je réessaie.` : 'J\'appelle les robots…';
    if (!on.length) return 'Aucun robot n\'a encore joué.';
    const good = GROUPS[0].ids, sure = good.filter((id) => on.includes(id)), up = sure.filter((id) => win.includes(id));
    if (up.length) return up.length === 1 ? `${BY[up[0]].name} gagne de l'argent.` : `${up.length} robots reçus à l'examen gagnent de l'argent.`;
    if (sure.length) return sure.length === 1 ? `${BY[sure[0]].name} perd de l'argent pour l'instant.` : 'Les robots reçus à l\'examen perdent de l\'argent pour l\'instant.';
    if (good.some((id) => all[id] === undefined)) return 'J\'appelle les robots…';
    return win.length ? `${win.length === 1 ? `${BY[win[0]].name} gagne` : `${win.length} robots gagnent`} de l'argent. Les trois reçus à l'examen attendent.` : 'Les trois robots reçus à l\'examen attendent leur moment.';
  }

  function draw() {
    const all = accounts(), ready = arena.ready && !!panic.s, down = Object.values(links).find((x) => x && x !== 'Connexion…'), some = IDS.map((id) => all[id]).filter(Boolean);
    $('status').className = down ? 'off' : ready ? 'on' : ''; put('state', down || (ready ? 'En direct' : arena.s ? 'Je rattrape…' : 'Connexion…')); document.body.classList.toggle('catching', !!arena.s && !arena.ready);
    put('say', sayOf(all)); if (some.length > 2) { put('open', N0.format(some.reduce((z, a) => z + a.open.length, 0))); put('done', N0.format(some.reduce((z, a) => z + a.n, 0))); }
    list(all, sea(all)); trades(all);
    return all;
  }
  let drawn = 0;
  setInterval(() => { const now = Date.now(); if (document.hidden || !(dirty && now - drawn > 400) && now - drawn < 3000) return; dirty = false; drawn = now; draw(); }, 150);
  setInterval(prices, 10000); prices();
  new ResizeObserver(draw).observe($('sea')); document.fonts?.ready.then(draw); addEventListener('storage', () => { prices(); dirty = true; });
  document.addEventListener('visibilitychange', () => { clearTimeout(asleep); if (document.hidden) asleep = setTimeout(() => arena.sleep(), 20000); else { arena.wake(); prices(); dirty = true; } }); addEventListener('pageshow', () => arena.wake());
  window.Tous = { arena, panic, accounts, draw };                                                       // pour les essais
})();
