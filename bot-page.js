/* La page unique : Fougue, l'alien, et rien d'autre. Son compte est l'un de ceux de l'arène (arene.js) : mêmes prix publics, même calcul sur tous
   les appareils et chez GitHub, même quand la page est fermée. Argent fictif : rien n'est acheté nulle part. La page ne décide de rien. */
(function () {
  'use strict';
  const A = window.Arene, X = window.ArenePrix, E = window.Eleve, R = window.Revoir, PAST = window.Chutes, { TURN, MIN, HOUR, RULE, ROBOTS } = A;
  const ID = 'fougue', BOT = ROBOTS.find((r) => r.id === ID), HOLD = A.own(BOT).hold * MIN, GOAL = 100 * BOT.hour, DAYS = PAST.days;
  const $ = (id) => document.getElementById(id), nb = (text) => String(text).replace(/ ([%$:!?;])/g, '\u00a0$1'), put = (e, text) => { e = typeof e === 'string' ? $(e) : e; text = nb(text); if (e.textContent !== text) e.textContent = text; };
  const make = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = nb(text); return e; };
  const N = (d) => new Intl.NumberFormat('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d }), N1 = N(1), N2 = N(2), sign = (x) => (x > 0 ? '+' : x < 0 ? '−' : ''), usd = (x) => `${N2.format(x)} $`, gain = (x) => `${sign(+x.toFixed(2)) || '+'}${usd(Math.abs(x))}`;
  const pct = (x) => `${sign(+x.toFixed(1)) || '+'}${N1.format(Math.abs(x))} %`, tone = (x) => (x >= 0.005 ? 'up' : x <= -0.005 ? 'down' : ''), clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), form = (o) => { const f = new Intl.DateTimeFormat('fr-FR', o); return (t) => f.format(t); };
  const hour = form({ hour: '2-digit', minute: '2-digit' }), short = form({ day: 'numeric', month: 'short' }), long = form({ day: 'numeric', month: 'long' }), full = form({ day: 'numeric', month: 'long', year: 'numeric' }), date = form({ dateStyle: 'short' });
  const goal = pct(GOAL).replace(',0', ''), soon = (v) => !play && v.time < BOT.since;                                      // la chute qu'il attend ; et s'il n'est pas encore entré en jeu
  const list = (names) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} et ${names.at(-1)}` : names[0]), minutes = (ms) => { const n = Math.max(1, Math.ceil(ms / MIN)); return `${n} minute${n > 1 ? 's' : ''}`; };

  let link = 'Connexion…', dirty = true, known = null, play = null, over = 0, next = DAYS.length - 1, busy = 0, liked = { s: null, list: [] }, sold = null;     // `play` : une chute passée en cours de replay ; sinon, le direct
  const real = X.live({
    change() { if (!play) dirty = true; },
    link(text) { if (text !== link) { link = text; dirty = true; } },
    stale() { if (!play) location.reload(); },
  });
  let live = real;

  // --- Ce qu'il y a à montrer --------------------------------------------------------------------------

  /** Le compte à cet instant : `live.s` s'arrête au dernier tour de 5 minutes fini, les prix du moment font le reste. */
  function look() {
    const s0 = live.s;
    if (!s0) return null;
    const time = live.time(), t = s0.t + TURN, bars = {};
    for (const c in live.now) if (live.now[c].t === t || !live.ready) bars[c] = live.now[c].b;
    const s = live.ready ? A.during(s0, t, bars) : s0, r = s.robots[ID], price = (c) => bars[c]?.[3] ?? A.lastOf(s0, c), F = A.glance(s0, bars, clamp((time - t) / TURN)), names = Object.keys(F).filter((c) => !F[c].quiet);
    const open = r.open.map((p) => { const now = A.worth(s, p, price(p.c) ?? p.p); return { c: p.c, t: p.t, r: now / p.k - 1, g: now - p.k, due: p.t + HOLD }; });
    return { time, s, r, F, names, market: names.length ? E.market(F, names) : null, open, value: A.valueOf(s, r, price), start: play ? play.first : BOT.since };
  }
  /** Le marché, heure par heure depuis 24 heures, puis maintenant : ce que la moitié des cryptos ont au moins perdu, ou gagné, en une heure. */
  function sea(v) {
    const full_ = Math.floor((live.s.t + TURN) / HOUR) * HOUR, kept = v.names.map((c) => live.s.m[c].hc).filter((h) => h.length === 24), out = [];
    if (kept.length) for (let i = 1; i < 24; i++) out.push([full_ - (23 - i) * HOUR, clamp(100 * A.median(kept.map((h) => h[i] / h[i - 1] - 1)), -6, 6)]);
    out.push([Math.max(v.time, full_ + 1), v.market ? clamp(100 * v.market.hour, -6, 6) : 0]);
    return out;
  }
  /** Celles qu'il achèterait si le marché chutait maintenant. Refait à chaque tour fini. */
  function favourites(v) {
    if (liked.s !== live.s) {
      const now = live.s.t + TURN, own = E.clues(live.s.m, live.s.ticks, now, RULE.traded), lesson = E.lessonAt(now);
      liked = { s: live.s, list: Object.keys(own).map((c) => [c, E.note(own[c], lesson)]).sort((a, b) => b[1] - a[1]).slice(0, 14).map((x) => x[0]) };
    }
    return liked.list.filter((c) => v.F[c] && !v.open.some((p) => p.c === c)).slice(0, v.open.length ? 0 : 2);
  }
  /** Ce que dit Fougue, à la première personne et en mots simples. */
  function words(v) {
    if (!v) return link === 'Connexion…' ? 'Je me réveille…' : 'Je ne reçois plus les prix. Je réessaie…';
    if (!play && !live.ready) return 'Je me réveille : je relis les derniers prix…';
    if (!play && link) return 'Je ne reçois plus les prix. Je réessaie…';
    if (v.r.ko !== null) return 'J\'ai trop perdu : il me reste moins de 100 $. J\'arrête d\'acheter.';
    if (play && over) { const g = play.end.robots[ID].last.reduce((z, x) => z + x.g, 0); return g >= 0 ? `Fini. Ce jour-là, j'ai gagné ${usd(g)}.` : `Fini. Ce jour-là, j'ai perdu ${usd(-g)}.`; }
    if (soon(v)) return `Je commence à ${hour(BOT.since)}. En attendant, je regarde le marché.`;
    if (v.open.length) {
      const wait = minutes(Math.min(...v.open.map((p) => p.due)) - v.time), fresh = v.open.filter((p) => v.time - p.t < 3 * MIN).map((p) => p.c);
      if (fresh.length) return `Le marché chute ! J'achète ${list(fresh)}.`;
      return v.open.length > 2 ? `Je tiens ${v.open.length} cryptos. Première revente dans ${wait}.` : `Je tiens ${list(v.open.map((p) => p.c))}. Je revends dans ${wait}.`;
    }
    const last = v.r.last.at(-1);
    if (last && v.time - last.e < 20 * MIN) { const g = v.r.last.filter((x) => last.e - x.e < 90 * MIN).reduce((z, x) => z + x.g, 0); return `J'ai tout revendu : ${gain(g)}. J'attends la prochaine chute.`; }
    if (!v.market) return 'J\'attends. Je regarde les prix.';
    const h = 100 * v.market.hour;
    if (h <= GOAL) return `Le marché a perdu ${N1.format(-h)} % en une heure, mais il ne tombe plus. J'attends encore.`;
    if (h <= GOAL / 2) return `Ça baisse : ${pct(h)} en une heure. À ${goal}, j'achète !`;
    const l = model.scans.slice(0, 2).map((x) => x.sym);
    return `J'attends que le marché chute.${l.length > 1 ? ` Mes préférées en ce moment : ${list(l)}.` : ''}`;
  }

  // --- La scène : la mer est le marché ------------------------------------------------------------------

  /** Ciel, mer, et la ligne où il achète. La mer monte et descend avec le marché. */
  function land(g, W, H, k, pts, goal, right) {
    const Y = (v) => H * clamp(0.525 - v * 0.052, 0.34, 0.79), t0 = pts[0][0], t1 = pts.at(-1)[0], P = pts.map(([t, v]) => [t1 > t0 ? (t - t0) / (t1 - t0) * right : right, Y(v)]);
    const wave = (dx, dy) => { g.moveTo(P[0][0] + dx, P[0][1] + dy); for (let i = 0; i < P.length - 1; i++) { const a = P[Math.max(0, i - 1)], b = P[i], c = P[i + 1], d = P[Math.min(P.length - 1, i + 2)]; g.bezierCurveTo(b[0] + (c[0] - a[0]) / 6 + dx, b[1] + (c[1] - a[1]) / 6 + dy, c[0] - (d[0] - b[0]) / 6 + dx, c[1] - (d[1] - b[1]) / 6 + dy, c[0] + dx, c[1] + dy); } };
    const fill = (dx, dy, color) => { g.beginPath(); wave(dx, dy); g.lineTo(W, P.at(-1)[1] + dy); g.lineTo(W, H); g.lineTo(0, H); g.lineTo(0, P[0][1] + dy); g.closePath(); g.fillStyle = color; g.fill(); };
    const sky = g.createLinearGradient(0, 0, 0, H * 0.7), water = g.createLinearGradient(0, H * 0.4, 0, H);
    sky.addColorStop(0, '#e6f3f7'); sky.addColorStop(1, '#bfdfe9'); water.addColorStop(0, '#8fc3d4'); water.addColorStop(1, '#4d8ba2');
    g.fillStyle = sky; g.fillRect(0, 0, W, H); fill(-26, -H * 0.045, 'rgba(255,255,255,.36)'); fill(0, 0, water);
    const line = Y(goal), end = P.at(-1); marks = { goal: line, now: end[1], right: W - right };
    g.save(); g.setLineDash([7, 7]); g.lineWidth = 2; g.strokeStyle = '#0c2b33'; g.globalAlpha = 0.62; g.beginPath(); g.moveTo(0, line); g.lineTo(right, line); g.stroke(); g.restore();
    g.lineWidth = 3; g.lineJoin = 'round'; g.strokeStyle = '#fbfdfd'; g.beginPath(); wave(0, 0); if (right < W) g.lineTo(W, end[1]); g.stroke();
    for (const [r, c] of [[8, '#fbfdfd'], [5, pts.at(-1)[1] <= goal ? '#d92d20' : '#123527']]) { g.beginPath(); g.arc(right - 16, end[1], r, 0, Math.PI * 2); g.fillStyle = c; g.fill(); }
    return pts.map((p, i) => [P[i][0], P[i][1], p]);
  }
  /** Les deux repères, écrits par-dessus les bras : où en est le marché, et où il achète. */
  function signs(v) {
    if (!marks) return;
    const h = v?.market ? 100 * v.market.hour : null; put('here', h === null ? '' : `${wide.matches ? 'Le marché' : 'Marché'} : ${pct(h)}`); put('buy', wide.matches ? `J'achète ici : ${goal}` : 'J\'achète ici'); $('here').hidden = h === null || v.open.length > 8; $('buy').hidden = !!v && v.open.length > 8;       // les bras prennent alors toute la place
    $('here').style.transform = `translateY(${(marks.now + 15).toFixed(1)}px)`; $('buy').style.transform = `translateY(${(marks.goal - 15).toFixed(1)}px)`;
  }
  let marks = null, drawn = 0, ticked = 0;
  const wide = matchMedia('(min-width:900px)'), model = { mood: 'calme', curve: [[Date.now(), 0]], capital: GOAL, holds: [], scans: [] };
  const scene = window.Scene.mount($('scene'), model, { land, right: () => (wide.matches ? 396 : 0), scale: (w) => clamp(w / 430, 0.6, wide.matches ? 1.35 : 1.1), clear: () => $('money').getBoundingClientRect().bottom - $('stage').getBoundingClientRect().top, floor: () => $('words').getBoundingClientRect().top - $('stage').getBoundingClientRect().top - 6, scouts: 2,
    spots: [[0.7, 0, 0], [0.3, 0, 1], [0.9, 0, 2], [0.1, 0, 3], [0.5, 0, 4], [0.8, 1, 5], [0.2, 1, 6], [0.9, 2, 9], [0.1, 2, 10], [0.6, 1, 7], [0.4, 1, 8], [0.73, 2, 11]] });         // deux rangées dans le ciel, puis les côtés
  for (const x of ['money', 'words']) new ResizeObserver(() => scene.fit()).observe($(x)); wide.addEventListener('change', () => scene.fit());

  // --- L'affichage ------------------------------------------------------------------------------------

  /** Ses coups : ceux en cours, puis les derniers finis. */
  function trades(v) {
    const rows = [...v.open].sort((a, b) => b.t - a.t).map((p) => [p.c, `En cours, revente à ${hour(p.due)}`, p.g]), old = [...v.r.last].reverse().slice(0, Math.max(0, 6 - rows.length));
    const at = (t) => (date(t) === date(v.time) ? `à ${hour(t)}` : date(t) === date(v.time - 24 * HOUR) ? `hier à ${hour(t)}` : `le ${short(t)} à ${hour(t)}`);
    rows.push(...old.map((x) => [x.c, `${x.w === 'stop' ? 'Revendu en urgence' : 'Revendu'} ${at(x.e)}`, x.g]));
    while ($('trades').children.length > rows.length) $('trades').lastChild.remove();
    rows.forEach(([c, text, g], i) => { let li = $('trades').children[i]; if (!li) { li = make('li'); li.append(make('b'), make('span'), make('strong')); $('trades').append(li); } put(li.children[0], c); put(li.children[1], text); put(li.children[2], gain(g)); li.children[2].className = tone(g); });
    put('logname', play ? 'Ses coups ce jour-là' : 'Ses derniers coups'); $('none').hidden = rows.length > 0; put('none', play ? 'Le replay commence une heure avant la chute.' : soon(v) ? `Rien pour l'instant. Il commence le ${long(BOT.since)} à ${hour(BOT.since)}, avec 1 000 $ fictifs.` : `Rien pour l'instant. Il joue depuis le ${long(BOT.since)}, et le marché n'a pas encore chuté.`);
  }
  /** Les achats et les ventes depuis la dernière image : un mot s'envole du jeton. */
  function news(v) {
    const now = new Map(v.open.map((p) => [`${p.c} ${p.t}`, p]));
    if (known && (live.ready || play)) {
      for (const [k, p] of known) if (!now.has(k)) { const x = v.r.last.findLast((z) => z.c === p.c && z.t === p.t); if (x) scene.pop(p.c, nb(gain(x.g)), tone(x.g)); }
      for (const [k, p] of now) if (!known.has(k)) setTimeout(() => scene.pop(p.c, 'Acheté', ''), 700);
    }
    known = live.ready || play ? now : null;
  }
  function draw() {
    const v = look(), ok = v && live.ready && !link && !play;
    if (v) model.scans = favourites(v).map((c) => ({ key: c, sym: c, whole: true, score: 0, text: '' }));
    $('status').className = play ? 'again' : ok ? 'on' : link && link !== 'Connexion…' ? 'off' : ''; put('state', play ? 'Replay ✕' : ok ? 'En direct' : link && link !== 'Connexion…' ? 'Hors ligne' : 'Connexion…'); put('words', words(v));
    if (!v) return;
    news(v); trades(v); signs(v);
    const g = v.value - RULE.start; put('value', usd(v.value)); put('gain', play ? `${gain(g)} le ${full(play.first)}` : `${gain(g)} depuis le ${long(v.start)}`); $('gain').className = tone(g);
    const run = v.open.reduce((z, p) => z + p.g, 0); model.mood = v.r.ko !== null || (!play && link) || run < -0.01 * RULE.start ? 'alerte' : v.open.length ? 'active' : 'calme';
    model.holds = v.open.map((p) => ({ key: p.c, sym: p.c, whole: true, gain: p.r }));
    if (v.names.length) model.curve = sea(v);
    put('coins', String(Object.keys(v.s.ticks).length));
  }

  // --- Revoir une vraie chute : la dernière d'abord, puis la précédente, et ainsi de suite ---------------------------

  /** Change de source. Rien de l'ancienne ne doit rester à l'écran. */
  function source(x) { play = x; over = 0; $('status').disabled = !x; $('status').setAttribute('aria-label', x ? 'Quitter le replay' : ''); live = x ?? real; known = null; liked = { s: null, list: [] }; ticked = Date.now(); dirty = true; button(); }
  function button() { put('againname', play ? 'Revenir au direct' : 'Le voir à l\'œuvre'); put('hint', play ? 'Les prix sont vrais toutes les 5 minutes ; entre deux, le mouvement est dessiné.' : `La chute du ${full(DAYS[next].a)}, en accéléré.`); }
  $('again').onclick = async () => {
    if (play) return source(null);
    const x = DAYS[next], mine = ++busy, { first, last } = R.span(x); $('again').disabled = true; put('hint', 'Je relis les prix de ce jour-là…');
    try {
      const r = await fetch(R.nameOf(x, 'revoir'), { signal: AbortSignal.timeout(30000) }); if (!r.ok) throw new Error(`fichier : ${r.status}`);
      const data = await r.json(); if (mine !== busy) return;
      next = next ? next - 1 : DAYS.length - 1; const film = R.open(x, R.unpack(data, R.ticksOf(x, PAST), first, last), [ID]); film.go(Math.max(first, x.a - 12 * MIN)); film.stop = x.b + 10 * MIN; source(film);
      if (!wide.matches) $('stage').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    } catch { put('hint', 'Ces prix ne se chargent pas. Réessaie dans un instant.'); }
    $('again').disabled = false;
  };
  $('status').onclick = () => { if (play) source(null); };
  source(null);

  setInterval(() => {
    const now = Date.now();
    if (play) {
      const buy = play.marks.find((m) => m.kind === 'achat' && m.t > play.t); play.speed = model.holds.length || !buy || buy.t - play.t < 12 * MIN ? 2.5 : 40;     // une longue attente entre deux chutes passe vite
      if (!over) { play.tick(Math.min(1000, now - ticked)); dirty = true; if (play.t >= play.stop || !play.on) over = now; } else if (now - over > 12000) source(null);        // le résultat reste 12 secondes, puis retour au direct
      ticked = now;
    }
    if (document.hidden) return;
    if (dirty || now - drawn > 1000) { dirty = false; drawn = now; draw(); }
  }, 200);
  let away = 0; document.addEventListener('visibilitychange', () => { clearTimeout(away); if (document.hidden) away = setTimeout(() => real.sleep(), 60000); else { real.wake(); dirty = true; } });
  window.Bot = { get live() { return live; }, get play() { return play; }, look, model, scene };
})();
