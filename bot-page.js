/* La page unique : Fougue, l'alien, et rien d'autre. Son compte est l'un de ceux de l'arène (arene.js) : mêmes prix publics, même calcul sur tous
   les appareils et chez GitHub, même quand la page est fermée. Argent fictif : rien n'est acheté nulle part. La page ne décide de rien. */
(function () {
  'use strict';
  const A = window.Arene, X = window.ArenePrix, E = window.Eleve, { TURN, MIN, HOUR, RULE, ROBOTS } = A;
  const ID = 'fougue', BOT = ROBOTS.find((r) => r.id === ID), NEXT = BOT.then.at(-1);              // sa dernière règle, et l'heure où elle commence
  const $ = (id) => document.getElementById(id), nb = (text) => String(text).replace(/ ([%$:!?;])/g, '\u00a0$1'), put = (e, text) => { e = typeof e === 'string' ? $(e) : e; text = nb(text); if (e.textContent !== text) e.textContent = text; };
  const make = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = nb(text); return e; };
  const N = (d) => new Intl.NumberFormat('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d }), N1 = N(1), N2 = N(2), sign = (x) => (x > 0 ? '+' : x < 0 ? '−' : ''), usd = (x) => `${N2.format(x)} $`, gain = (x) => `${sign(+x.toFixed(2)) || '+'}${usd(Math.abs(x))}`;
  const pct = (x) => `${sign(+x.toFixed(1)) || '+'}${N1.format(Math.abs(x))} %`, tone = (x) => (x >= 0.005 ? 'up' : x <= -0.005 ? 'down' : ''), clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), form = (o) => { const f = new Intl.DateTimeFormat('fr-FR', o); return (t) => f.format(t); };
  const hour = form({ hour: '2-digit', minute: '2-digit' }), short = form({ day: 'numeric', month: 'short' }), long = form({ day: 'numeric', month: 'long' }), full = form({ day: 'numeric', month: 'long', year: 'numeric' }), date = form({ dateStyle: 'short' });
  const soon = (v) => v.time < BOT.since, goalOf = (v) => pct(v.goal).replace(',0', '');              // s'il n'est pas encore entré en jeu ; la chute qu'il attend
  const list = (names) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} et ${names.at(-1)}` : names[0]), minutes = (ms) => { const n = Math.max(1, Math.ceil(ms / MIN)); return `${n} minute${n > 1 ? 's' : ''}`; };

  let link = 'Connexion…', dirty = true, known = null, news = { t: 0, text: '' }, drawn = 0, marks = null;
  const live = X.live({
    change() { dirty = true; },
    link(text) { if (text !== link) { link = text; dirty = true; } },
    stale() { location.reload(); },
  });

  // --- Ce qu'il y a à montrer --------------------------------------------------------------------------

  /** Le compte à cet instant : `live.s` s'arrête au dernier tour de 5 minutes fini, les prix du moment font le reste. */
  function look() {
    const s0 = live.s;
    if (!s0) return null;
    const time = live.time(), t = s0.t + TURN, bars = {};
    for (const c in live.now) if (live.now[c].t === t || !live.ready) bars[c] = live.now[c].b;
    const s = live.ready ? A.during(s0, t, bars) : s0, r = s.robots[ID], price = (c) => bars[c]?.[3] ?? A.lastOf(s0, c), F = A.glance(s0, bars, clamp((time - t) / TURN)), names = Object.keys(F).filter((c) => !F[c].quiet);
    const open = r.open.map((p) => { const now = A.worth(s, p, price(p.c) ?? p.p), rule = A.own(BOT, p.t); return { c: p.c, t: p.t, s: !!p.s, old: past(p), r: now / p.k - 1, g: now - p.k, due: p.t + (p.s ? rule.small : rule).hold * MIN }; });
    if (live.ready && (time - scouted.t >= 2000 || scouted.turn !== t)) scouted = { t: time, turn: t, list: A.leads(s0, ID, bars, clamp((time - t) / TURN)) };
    return { time, s, r, F, names, goal: 100 * A.own(BOT, time).hour, market: names.length ? E.market(F, names) : null, open, leads: live.ready ? scouted.list.filter((x) => !open.some((p) => p.c === x.c)) : [], value: A.valueOf(s, r, price) };
  }
  let scouted = { t: 0, turn: 0, list: [] };                                   // ses meilleures pistes, revues toutes les deux secondes
  /** À quel point son cercle est rempli. Plein : il achète. Vide : une piste parmi les plus mauvaises qu'il voit (une fois sur vingt, sa meilleure ne vaut pas mieux : reports/memecoins/arene/eleve/plus-fort.md). */
  const ring = (x) => clamp((x.sure + 0.3) / 1.3);
  /** Un petit achat de 10 $, de sa règle du premier soir. */
  const past = (x) => !!x.s && x.t < NEXT.at;
  /** Le marché, heure par heure depuis 24 heures, puis maintenant : ce que la moitié des cryptos ont au moins perdu, ou gagné, en une heure. */
  function sea(v) {
    const full_ = Math.floor((live.s.t + TURN) / HOUR) * HOUR, kept = v.names.map((c) => live.s.m[c].hc).filter((h) => h.length === 24), out = [];
    if (kept.length) for (let i = 1; i < 24; i++) out.push([full_ - (23 - i) * HOUR, clamp(100 * A.median(kept.map((h) => h[i] / h[i - 1] - 1)), -6, 6)]);
    out.push([Math.max(v.time, full_ + 1), v.market ? clamp(100 * v.market.hour, -6, 6) : 0]);
    return out;
  }
  /** Ce que dit Fougue, à la première personne et en mots simples. */
  function words(v) {
    if (!v) return link === 'Connexion…' ? 'Je me réveille…' : 'Je ne reçois plus les prix. Je réessaie…';
    if (!live.ready) return 'Je me réveille : je relis les derniers prix…';
    if (link) return 'Je ne reçois plus les prix. Je réessaie…';
    if (v.r.ko !== null) return 'J\'ai trop perdu : il me reste moins de 100 $. J\'arrête d\'acheter.';
    if (soon(v)) return `Je commence à ${hour(BOT.since)}. En attendant, je regarde le marché.`;
    if (Date.now() - news.t < 15000) return news.text;                         // ce qu'il vient de faire passe avant le reste
    const big = v.open.filter((p) => !p.s), sure = v.open.filter((p) => p.s && !p.old), h = v.market ? 100 * v.market.hour : 0, next = (l) => minutes(Math.min(...l.map((p) => p.due)) - v.time), [lead] = v.leads;
    if (big.length) return `Le marché a chuté : je tiens ${big.length} gros achat${big.length > 1 ? 's' : ''}. ${big.length > 1 ? 'Première revente' : 'Revente'} dans ${next(big)}.`;
    if (h <= v.goal / 2) return `Ça baisse : ${pct(h)} en une heure. À ${goalOf(v)}, je mise le double de mon argent !`;
    if (sure.length) return sure.length > 1 ? `Je tiens ${sure.length} cryptos. Première revente dans ${next(sure)}.` : `Je tiens ${sure[0].c} : ${pct(100 * sure[0].r)}. Je la revends dans ${next(sure)}.`;
    if (v.time < NEXT.at) return `À ${hour(NEXT.at)}, je joue plus gros. En attendant, je continue mes petits achats.`;
    if (!lead || ring(lead) < 0.1) return 'Rien ne me plaît pour l\'instant. J\'attends le bon moment.';
    return ring(lead) >= 0.75 ? `${lead.c} me plaît beaucoup ! Si son cercle se remplit, j'achète.` : `Ma meilleure piste : ${lead.c}. J'achète quand son cercle bleu est plein.`;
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
    const h = v?.market ? 100 * v.market.hour : null; put('here', h === null ? '' : `${wide.matches ? 'Le marché' : 'Marché'} : ${pct(h)}`); put('buy', wide.matches && v ? `Gros achats ici : ${goalOf(v)}` : 'Gros achats'); $('here').hidden = h === null || v.open.length > 8; $('buy').hidden = v.open.length > 8;       // les bras prennent alors toute la place
    $('here').style.transform = `translateY(${(marks.now + 15).toFixed(1)}px)`; $('buy').style.transform = `translateY(${(marks.goal - 15).toFixed(1)}px)`;
  }
  const wide = matchMedia('(min-width:900px)'), model = { mood: 'calme', curve: [[Date.now(), 0]], capital: 100 * NEXT.hour, holds: [], scans: [] };
  const scene = window.Scene.mount($('scene'), model, { land, right: () => (wide.matches ? 396 : 0), scale: (w) => clamp(w / 430, 0.6, wide.matches ? 1.35 : 1.1), clear: () => $('money').getBoundingClientRect().bottom - $('stage').getBoundingClientRect().top, floor: () => $('words').getBoundingClientRect().top - $('stage').getBoundingClientRect().top - 6, scouts: 9,
    spots: [[0.7, 0, 0], [0.3, 0, 1], [0.9, 0, 2], [0.1, 0, 3], [0.5, 0, 4], [0.8, 1, 5], [0.2, 1, 6], [0.9, 2, 9], [0.1, 2, 10], [0.6, 1, 7], [0.4, 1, 8], [0.73, 2, 11]] });         // deux rangées dans le ciel, puis les côtés
  for (const x of ['money', 'words']) new ResizeObserver(() => scene.fit()).observe($(x)); wide.addEventListener('change', () => scene.fit());

  // --- L'affichage ------------------------------------------------------------------------------------

  /** Ses derniers coups finis : ce qu'il tient est déjà dans ses bras. */
  function trades(v) {
    const rows = v.r.last.filter((x) => !past(x)).reverse().slice(0, 7), before = v.r.last.length === v.r.n ? v.r.last.filter(past) : [], ago = (t) => { const m = Math.floor((v.time - t) / MIN); return m < 1 ? 'à l\'instant' : m < 60 ? `il y a ${m} min` : date(t) === date(v.time) ? `à ${hour(t)}` : date(t) === date(v.time - 24 * HOUR) ? `hier à ${hour(t)}` : `le ${short(t)} à ${hour(t)}`; };
    while ($('trades').children.length > rows.length) $('trades').lastChild.remove();
    rows.forEach((x, i) => { let li = $('trades').children[i]; if (!li) { li = make('li'); li.append(make('b'), make('span'), make('strong')); $('trades').append(li); } put(li.children[0], x.c); put(li.children[1], `Vendu ${ago(x.e)}, ${pct(100 * x.r)}`); put(li.children[2], gain(x.g)); li.children[2].className = tone(x.g); });
    $('none').hidden = rows.length > 0; put('none', soon(v) ? `Rien pour l'instant. Il commence à ${hour(BOT.since)}, avec 1 000 $ fictifs.` : v.time < NEXT.at ? `Ses gros achats commencent à ${hour(NEXT.at)}.` : v.open.some((p) => !p.old) ? 'Pas encore de vente. Regarde ses bras : il tient ses premiers gros achats.' : 'Pas encore de gros achat vendu. Il attend le bon moment.');
    const lost = before.reduce((z, x) => z + x.g, 0); $('before').hidden = !before.length || rows.length > 6; if (before.length) put('before', `Avant, à 10 $ l'achat : ${before.length} petite${before.length > 1 ? 's' : ''} vente${before.length > 1 ? 's' : ''}, ${gain(lost)}`);
    const day = v.r.last.filter((x) => date(x.e) === date(v.time)), g = day.reduce((z, x) => z + x.g, 0); $('today').hidden = !day.length; if (day.length) put('today', `Aujourd'hui : ${day.length} vente${day.length > 1 ? 's' : ''}, ${gain(g)}`);
  }
  /** Les achats et les ventes depuis la dernière image : un mot s'envole du jeton, et il le dit. */
  function changes(v) {
    const now = new Map(v.open.map((p) => [`${p.c} ${p.t} ${p.s}`, p]));
    if (known && live.ready) {
      const bought = [], out = []; for (const [k, p] of known) if (!now.has(k)) { const x = v.r.last.findLast((z) => z.c === p.c && z.t === p.t && !!z.s === p.s); if (x) { scene.pop(keyOf(p), nb(gain(x.g)), tone(x.g)); out.push(x); } }
      for (const [k, p] of now) if (!known.has(k)) { bought.push(p); setTimeout(() => scene.pop(keyOf(p), 'Acheté', ''), 700); }
      const big = bought.filter((p) => !p.s), sold = out.map((x) => `${x.c} ${pct(100 * x.r)} (${gain(x.g)})`);
      if (big.length) news = { t: Date.now(), text: `Le marché chute ! J'achète en grand : ${list(big.map((p) => p.c))}.` }; else if (out.length || bought.length) news = { t: Date.now(), text: [sold.length > 2 ? `Je vends ${sold.length} cryptos : ${gain(out.reduce((z, x) => z + x.g, 0))} en tout.` : sold.length ? `Je vends ${list(sold)}.` : '', bought.length ? `${bought.every((p) => p.old) ? 'J\'achète' : 'Je suis sûr de moi : j\'achète'} ${list(bought.map((p) => p.c))}.` : ''].filter(Boolean).join(' ') };
    }
    known = live.ready ? now : null;
  }
  const keyOf = (p) => (p.s ? p.c : `${p.c}+`);                               // la même crypto peut être tenue en petit et en grand
  function draw() {
    const v = look(), ok = v && live.ready && !link; if (v) changes(v);
    $('status').className = ok ? 'on' : link && link !== 'Connexion…' ? 'off' : ''; put('state', ok ? 'En direct' : link && link !== 'Connexion…' ? 'Hors ligne' : 'Connexion…'); put('words', words(v));
    if (!v) return;
    trades(v); signs(v);
    const g = v.value - RULE.start; put('value', usd(v.value)); put('gain', `${gain(g)} depuis le ${long(BOT.since)}`); $('gain').className = tone(g);
    const run = v.open.reduce((z, p) => z + p.g, 0); model.mood = v.r.ko !== null || link || run < -0.01 * RULE.start ? 'alerte' : v.open.length ? 'active' : 'calme';
    model.holds = [...v.open].sort((a, b) => a.s - b.s || a.old - b.old).slice(0, 12).map((p) => ({ key: keyOf(p), sym: p.c, whole: true, gain: p.r }));
    model.scans = v.time < NEXT.at || link || v.r.ko !== null || model.holds.length > 6 ? [] : v.leads.map((x) => ({ key: `${x.c}?`, sym: x.c, whole: true, score: Math.round(100 * ring(x)), text: '' })); model.capital = v.goal;
    if (v.names.length) model.curve = sea(v);
    put('coins', String(Object.keys(v.s.ticks).length));
  }
  setInterval(() => {
    if (document.hidden) return;
    const now = Date.now(); if (dirty || now - drawn > 1000) { dirty = false; drawn = now; draw(); }
  }, 200);
  let away = 0; document.addEventListener('visibilitychange', () => { clearTimeout(away); if (document.hidden) away = setTimeout(() => { live.sleep(); known = null; }, 60000); else { live.wake(); dirty = true; } });
  window.Bot = { live, look, model, scene, get news() { return news; } };                  // pour les essais
})();
