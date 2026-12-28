/* L'écran du robot de panique : le direct, ou une panique passée. Ne décide de rien : toutes les décisions viennent de panique.js. */
(function () {
  'use strict';
  const P = window.Panique, X = window.Prix, PASSE = window.PASSE, { MIN, HOUR, RULE } = P, DAY = 24 * HOUR;
  const $ = (id) => document.getElementById(id), nb = (text) => String(text).replace(/ ([%$:!?;])/g, '\u00a0$1');   // jamais un « % » ou un « : » seul en début de ligne
  const put = (id, text) => { const e = $(id); text = nb(text); if (e.textContent !== text) e.textContent = text; };
  const make = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = nb(text); return e; };
  const N = (d) => new Intl.NumberFormat('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d }), N2 = N(2), N1 = N(1);
  const usd = (x) => `${N2.format(x)} $`, sign = (x) => (x > 0 ? '+' : x < 0 ? '−' : ''), gain = (x) => sign(+x.toFixed(2)) + usd(Math.abs(x));
  const pct = (x, f = N2) => `${sign(+(100 * x).toFixed(f === N1 ? 1 : 2))}${f.format(Math.abs(100 * x))} %`, tone = (x) => (x >= 0.005 ? 'up' : x <= -0.005 ? 'down' : '');
  const rate = (x) => `${sign(x)}${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 }).format(Math.abs(100 * x))} %`;                     // un seuil : −3,5 %
  const date = (o) => { const f = new Intl.DateTimeFormat('fr-FR', o); return (t) => f.format(t); };
  const hour = date({ hour: '2-digit', minute: '2-digit' }), short = date({ day: 'numeric', month: 'short' }), long = date({ day: 'numeric', month: 'long', year: 'numeric' }), dayOnly = date({ day: 'numeric', month: 'long' }), full = date({ hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const plural = (n, word) => `${n} ${word}${n > 1 ? 's' : ''}`, left = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
  const digits = (coin) => Math.round(-Math.log10(RULE.ticks[coin]));

  const judged = PASSE.filter((x) => x.when !== 'avant'), wins = (l) => l.filter((x) => x.gain > 0).length;   // les paniques qui jugent la règle
  let link = 'Connexion…', dirty = true, play = null, picked = PASSE.length - 1, shown = 8;
  const live = X.live(RULE.opened, { change: () => { dirty = true; }, link: (text) => { if (text !== link) { link = text; dirty = true; } } });

  // --- Ce que montre l'écran : { t, s, falls, crowd, price, trace } --------------------------------

  function present() {
    if (!live.s) return null;
    const t = live.s.t + MIN, bars = {}, price = {}, falls = {};
    for (const [coin, x] of Object.entries(live.now)) if (x.t === t) bars[coin] = x.bar;
    const s = P.during(live.s, t, bars), lately = [];
    for (const coin of live.expected) {
      const past = s.past[coin];
      price[coin] = bars[coin]?.[3] ?? past?.at(-1);
      if (past?.length > RULE.look && past[1]) falls[coin] = price[coin] / past[1] - 1;   // le prix d'il y a 60 minutes
      if (past?.at(-RULE.five)) lately.push(price[coin] / past.at(-RULE.five) - 1);            // celui d'il y a 5 minutes
    }
    const known = Object.values(falls);
    return { t: live.time(), s, falls, crowd: known.length ? P.mean(known) : null, fast: lately.length ? P.mean(lately) : null, price, trace: live.trace };
  }

  const BEFORE = 60 * MIN, LEAD = X.SHOW + HOUR;                         // le replay commence une heure avant le premier achat, avec trois heures déjà tracées
  /** Une panique passée, avec 1 000 $ au départ : les mêmes minutes, le même moteur, et le même résultat que sa barre. */
  function rerun(x, at) {
    const day = Date.parse(x.d), first = x.a - BEFORE, last = x.b + 15 * MIN, r = { x, first, last, t: first, on: true, speed: 4, carry: 0, marks: [] };
    const next = () => {
      const t = r.s.t === null ? first - LEAD : r.s.t + MIN, bars = at.get(t) || {};
      P.step(r.s, t, bars);
      if (t + MIN >= day + DAY) r.s.wanted = [];                       // la barre ne compte que les achats de ce jour-là
      for (const c in bars) r.price[c] = bars[c][3];
      if (r.s.crowd !== null) r.trace.push({ t, crowd: r.s.crowd, falls: r.s.falls });
    };
    r.go = (t) => {
      t = Math.min(last, Math.max(first, Math.round(t / MIN) * MIN));
      if (!r.s || t < r.s.t + MIN) { r.s = P.fresh(day); r.price = {}; r.trace = []; r.jump = true; }
      while (r.s.t === null || r.s.t + MIN < t) next();
      r.t = t;
      if (t >= last) r.on = false;
      dirty = true;
    };
    r.view = () => ({ t: r.t, s: r.s, falls: r.s.falls, crowd: r.s.crowd, fast: r.s.fast, price: r.price, trace: r.trace.filter((q) => q.t >= r.t - X.SHOW), jump: r.jump });
    r.go(last);
    r.marks = P.story(r.s);
    r.end = r.s.cash - RULE.start;
    r.go(first);
    r.on = true;
    return r;
  }

  // --- Le sismographe --------------------------------------------------------------------------------

  const robot = window.Robot.mount($('strip'), {
    hour, rate, title: (width) => (width < 350 ? 'Variation en 1 h, moyenne en gras' : 'Variation en une heure, la moyenne en gras'),
    room() { const s = $('stage').getBoundingClientRect(), low = (id) => $(id).getBoundingClientRect().bottom - s.top; return [innerWidth > 900 ? low('money') : low('stats'), s.bottom - $('say').getBoundingClientRect().top]; },
    now: (v) => (v.replay ? hour(v.t) : 'direct'),
    read(q) {
      const e = $('read');
      e.hidden = !q;
      if (!q) return;
      e.textContent = `${hour(q.t)} · moyenne ${pct(q.crowd, N1)} · ${q.name} ${pct(q.worst, N1)}`;
      const half = e.offsetWidth / 2 + 6;
      e.style.left = `${Math.max(half, Math.min(q.width - half, q.x))}px`; e.style.top = `${q.y - 10}px`;
    },
  });

  for (const id of ['money', 'stats', 'say']) new ResizeObserver(() => robot.measure()).observe($(id));   // un texte qui passe sur deux lignes repousse le tracé

  /** Les achats et les ventes d'un même mouvement, à 15 minutes près, sous un seul repère. */
  function flags(s) {
    const out = [];
    for (const { t, kind, items } of P.story(s)) {
      const sum = items.reduce((z, x) => z + (x.gain ?? 0), 0), k = kind === 'achat' ? 'achat' : 'vente', last = out.findLast((f) => f.group === k);
      if (last && t - last.till <= 15 * MIN) { last.n += items.length; last.sum += sum; last.till = t; last.stop &&= kind === 'stop'; } else out.push({ t, till: t, group: k, n: items.length, sum, stop: kind === 'stop' });
    }
    return out.map((f) => ({ t: f.t, kind: f.group === 'achat' ? 'achat' : f.sum < 0 ? 'perte' : 'vente', text: f.group === 'achat' ? plural(f.n, 'achat') : `${plural(f.n, f.stop ? 'stop' : 'vente')} ${gain(f.sum)}` }));
  }

  const worthOf = (v) => v.s.cash + v.s.open.reduce((z, p) => z + P.worth(p, v.price[p.coin] ?? p.price) - p.stake, 0);
  function sayOf(v) {
    if (!play && link) return `${link}. ${v ? 'Je rattraperai les minutes manquées.' : 'Je réessaie.'}`;
    const { s, crowd } = v, n = s.open.length;
    if (play && !play.on && play.t >= play.last) return `Fin de cette panique : ${gain(play.end)} pour 1 000 $ au départ.`;
    if (n) return `J'ai acheté ${plural(n, 'memecoin')}. ${n > 1 ? 'Première revente' : 'Je revends'} dans ${left(Math.min(...s.open.map(P.dueOf)) - v.t)}.`;
    if (s.braked) return 'J\'ai trop perdu en 24 heures : je n\'achète plus rien pour l\'instant.';
    if (crowd === null) return 'J\'observe une heure de prix avant de décider.';
    if (crowd <= RULE.crowd) return `Panique ! J'achète si l'un d'eux a perdu ${rate(-RULE.drop).slice(1)} et que ça tombe encore.`;
    if (crowd <= RULE.crowd / 2) return `Ça baisse : ${pct(crowd, N1)} en moyenne en une heure. Je me tiens prêt.`;
    return s.trades.length && v.t - s.trades.at(-1).at < 2 * HOUR ? 'Tout est revendu. Je surveille la suite.' : 'Tout est calme. J\'attends une panique.';
  }
  function moodOf(v) {
    if (!play && link) return 'coupe';
    if (v.crowd !== null && v.crowd <= RULE.crowd) return 'panique';
    if (v.s.open.length) return 'tient';
    return v.crowd !== null && v.crowd <= RULE.crowd / 2 ? 'attention' : 'calme';
  }

  // --- Les cartes --------------------------------------------------------------------------------------

  const meter = (e, part) => { e.style.width = `${(100 * Math.max(0, Math.min(1, part))).toFixed(1)}%`; e.className = part >= 1 ? 'hot' : part >= 0.5 ? 'mid' : ''; };
  const rows = {};
  let order = '';
  function coins(v) {
    const list = Object.entries(v.falls).sort((a, b) => a[1] - b[1]), held = new Set(v.s.open.map((p) => p.coin)), minute = `${play ? play.x.d : ''}${v.s.t}${list.length}`;
    for (const [coin] of list) rows[coin] ??= (() => { const li = make('li'), b = make('b', '', coin), bar = make('span', 'meter'), i = bar.appendChild(make('i')), price = make('span', 'm price'), fall = make('span', 'm'); li.append(b, bar, price, fall); return { li, i, price, fall }; })();
    if (order !== minute) { $('coins').replaceChildren(...list.map(([c]) => rows[c].li)); order = minute; }   // l'ordre ne change qu'à chaque minute : la liste ne saute pas sous le doigt
    for (const [coin, fall] of list) {
      const r = rows[coin], text = `${N(digits(coin)).format(v.price[coin])} $`, move = pct(fall);
      meter(r.i, fall / RULE.drop);
      if (r.price.textContent !== text) r.price.textContent = text;
      if (r.fall.textContent !== move) r.fall.textContent = move;
      r.li.className = held.has(coin) ? 'held' : '';
    }
    put('count', plural(list.length, 'memecoin'));
    const [name, worst] = list[0] || [];
    put('crowd', v.crowd === null ? '…' : pct(v.crowd)); meter($('crowdbar'), (v.crowd ?? 0) / RULE.crowd);
    put('crowdtext', `Leur moyenne en une heure. Il faut ${rate(RULE.crowd)}.`);
    put('worst', name ? pct(worst) : '…'); meter($('worstbar'), (worst ?? 0) / RULE.drop);
    put('worsttext', name ? `Le plus touché en une heure : ${name}. Il faut ${rate(RULE.drop)}.` : '');
    put('fast', v.fast === null ? '…' : pct(v.fast)); meter($('fastbar'), (v.fast ?? 0) / RULE.fast);
    put('fasttext', `Leur moyenne en 5 minutes. Il faut ${rate(RULE.fast)}.`);
  }

  function held(v) {
    const list = $('held'), open = v.s.open;
    put('engaged', open.length ? `${usd(P.engaged(v.s))} misés` : '');
    if (!open.length) {
      const text = play ? 'Aucun achat à ce moment-là.' : `Aucun. Il n'achète que pendant une panique : c'est arrivé ${judged.length} jours depuis novembre 2025.`;
      if (list.dataset.key !== text) { list.dataset.key = text; list.replaceChildren(make('li', 'none', text)); }
      return;
    }
    const key = open.map((p) => p.coin + p.t).join();
    if (list.dataset.key !== key) {
      list.dataset.key = key;
      const row = (cls, name) => { const li = make('li', cls), bar = make('span', 'meter'); bar.append(make('i')); li.append(make('b', '', name), cls ? make('span') : bar, make('span', 'm'), make('span', 'm'), make('span', 'm')); return li; };
      const head = row('head', 'Memecoin');
      head.children[2].textContent = 'revente'; head.children[4].textContent = 'gain';
      list.replaceChildren(head, ...open.map((p) => row('', p.coin)));
    }
    open.forEach((p, i) => {
      const [, bar, when, rate, sum] = list.children[i + 1].children, r = P.worth(p, v.price[p.coin] ?? p.price) / p.stake - 1;
      bar.firstChild.style.width = `${Math.min(100, 100 * (v.t - p.t) / (RULE.hold * MIN)).toFixed(1)}%`;
      when.textContent = left(P.dueOf(p) - v.t); rate.textContent = pct(r, N1); sum.textContent = gain(p.stake * r);
      rate.className = sum.className = `m ${tone(p.stake * r)}`;
    });
  }

  let told = '';
  function journal(v) {
    const story = P.story(v.s), key = `${play ? play.x.d : 'direct'}|${story.length}|${v.s.braked}|${shown}`;
    if (key === told) return;
    told = key;
    const items = story.map(({ t, kind, items }) => {
      const sum = items.reduce((z, x) => z + (x.gain ?? 0), 0), names = items.map((x) => (kind === 'achat' ? x.coin : `${x.coin} ${pct(x.r, N1)}`)).join(', ');
      if (kind === 'achat') return [t, 'achat', `Achète ${plural(items.length, 'memecoin')}, ${usd(items[0].stake)}${items.length > 1 ? ' chacun' : ''}`, `${names}. Moyenne des memecoins : ${pct(items[0].crowd, N1)}.`, 'Achat'];
      return kind === 'stop' ? [t, 'stop', `${plural(items.length, 'stop')} : ${gain(sum)}`, names, 'Stop'] : [t, sum < 0 ? 'perte' : 'vente', `Revend ${plural(items.length, 'memecoin')} : ${gain(sum)}`, names, 'Vente'];
    });
    if (!play) items.unshift([RULE.opened, 'info', 'Démarre avec 1 000 $ fictifs', 'Il surveille Binance, minute par minute.', 'Départ']);
    if (v.s.braked) items.push([v.t, 'info', 'Coupe-circuit', '10 % de pertes en 24 heures : plus aucun achat pour l\'instant.', 'Arrêt']);
    items.reverse();
    $('log').replaceChildren(...items.slice(0, shown).map(([t, cls, title, text, tag]) => { const li = make('li'); li.append(make('span', 'm', `${short(t)} ${hour(t)}`), make('span', `tag ${cls}`, tag), make('b', '', title), make('p', '', text)); return li; }));
    if (!items.length) $('log').replaceChildren(make('li', 'none', 'Rien encore.'));
    $('more').hidden = items.length <= shown;
  }

  // --- Les paniques passées ------------------------------------------------------------------------------

  function years() {
    const svg = $('years'), n = PASSE.length, frame = $('scroll'), W = Math.max(frame.clientWidth - 36, n * 4.8), H = Math.max(200, frame.clientHeight - 14);   // 4,8 px par barre au moins : au-delà, on fait défiler
    if (frame.clientWidth < 50) return;
    svg.style.width = `${W}px`; svg.style.height = `${H}px`;
    const top = 26, bottom = H - 26, hi = Math.max(...PASSE.map((x) => x.gain)), lo = Math.min(...PASSE.map((x) => x.gain)), y = (v) => top + (hi - v) / (hi - lo) * (bottom - top), w = W / n, thick = Math.max(2, w - 2), out = [];
    const judged = PASSE.findIndex((x) => x.when !== 'avant'), esc = (s) => String(s).replace(/[&<>"]/g, '');
    out.push(`<rect class="zone" x="${(judged * w - 1).toFixed(1)}" y="0" width="${(W - judged * w + 1).toFixed(1)}" height="${H - 22}" rx="6"/><text x="${W - 5}" y="${H - 30}" text-anchor="end">examen</text>`);
    PASSE.forEach((x, i) => {
      const a = y(Math.max(0, x.gain)), h = Math.max(1.5, Math.abs(y(x.gain) - y(0)));
      out.push(`<rect class="${x.gain >= 0 ? 'up' : 'down'}${i === picked ? ' on' : ''}" x="${(i * w + (w - thick) / 2).toFixed(2)}" y="${a.toFixed(1)}" width="${thick.toFixed(2)}" height="${h.toFixed(1)}" rx="${Math.min(2, thick / 2)}"/>`);
      if (i === picked) out.push(`<path class="pick" d="M${(i * w + w / 2).toFixed(1)} ${(x.gain >= 0 ? a - 4 : a + h + 4).toFixed(1)}l-5 ${x.gain >= 0 ? -7 : 7}h10z"/>`);
      if (!i || x.d.slice(0, 4) !== PASSE[i - 1].d.slice(0, 4)) out.push(`<text x="${(i * w).toFixed(1)}" y="${H - 6}">${esc(x.d.slice(0, 4))}</text>`);
    });
    out.push(`<line class="axis" x1="0" x2="${W}" y1="${y(0)}" y2="${y(0)}"/>`);
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.innerHTML = out.join('');
    // Deux années trop proches : la première cède sa place
    const labels = [...svg.querySelectorAll('text')].slice(1);
    labels.forEach((e, i) => { const next = labels[i + 1]; if (next && +next.getAttribute('x') - +e.getAttribute('x') < 38) e.remove(); });
  }
  function pick(i) {
    picked = Math.max(0, Math.min(PASSE.length - 1, i));
    const x = PASSE[picked], box = $('picked'), line = make('p');
    const head = make('strong', tone(x.gain), gain(x.gain));
    line.append(`${long(x.a)} à ${hour(x.a)}. ${plural(x.n, 'achat')}${x.stops ? `, ${plural(x.stops, 'stop')}` : ''}${x.low !== null && x.low < -0.005 && x.low < x.gain ? `, au plus bas ${gain(x.low)}` : ''}.`);
    box.replaceChildren(head, line);
    $('prev').disabled = picked === 0; $('after').disabled = picked === PASSE.length - 1;
    years();
    const w = $('years').getBoundingClientRect().width / PASSE.length, at = (picked + 0.5) * w, frame = $('scroll'), seen = frame.clientWidth;
    if (at < frame.scrollLeft + 30 || at > frame.scrollLeft + seen - 40) frame.scrollLeft = at - seen / 2;   // la barre choisie reste visible
  }
  const near = (e) => { const r = $('years').getBoundingClientRect(); return Math.floor((e.clientX - r.left) / r.width * PASSE.length); };
  $('years').addEventListener('click', (e) => pick(near(e)));
  $('prev').onclick = () => pick(picked - 1); $('after').onclick = () => pick(picked + 1);
  $('best').onclick = () => pick(PASSE.reduce((b, x, i) => (x.gain > PASSE[b].gain ? i : b), 0)); $('bad').onclick = () => pick(PASSE.reduce((b, x, i) => (x.gain < PASSE[b].gain ? i : b), 0));
  put('score', `${wins(PASSE)} gagnantes sur ${PASSE.length}`);
  put('pastkey', `Gain ou perte de chaque jour de panique, pour 1 000 $ fictifs au départ. Celles sur fond bleu n'avaient pas été regardées avant de fixer la règle : ce sont elles qui comptent. ${wins(judged)} gagnantes sur ${judged.length}.`);
  const worst = PASSE.reduce((a, b) => (b.gain < a.gain ? b : a));
  put('crash', `Le ${long(worst.a)}, il aurait quand même perdu ${Math.round(-worst.gain / RULE.start * 100)} % dans la journée.`);
  put('honest', `Sur les ${judged.length} jours de panique qui comptent pour le juger, ${wins(judged)} sont gagnants. ${(() => { const bad = judged.reduce((a, b) => (b.gain < a.gain ? b : a)); return `Le pire a coûté ${usd(-bad.gain)} sur 1 000 $, le ${long(bad.a)}.`; })()}`);

  // --- Le replay --------------------------------------------------------------------------------------------

  const SPEEDS = [['Lent', 1], ['Normal', 4], ['Rapide', 12]];         // minutes de marché par seconde
  $('speeds').replaceChildren(...SPEEDS.map(([name, v]) => { const b = make('button', '', name); b.onclick = () => { play.speed = v; dirty = true; }; b.dataset.v = v; return b; }));
  let opening = 0;
  async function replay(i) {
    const x = PASSE[i], mine = ++opening, button = $('watch');
    button.disabled = true; button.textContent = 'Je relis les prix…';
    try {
      const at = await X.minutes([[x.a - BEFORE - LEAD, x.b + 16 * MIN]]);
      if (mine !== opening) return;
      if (!at.size) throw new Error('vide');
      play = rerun(x, at);
      document.body.classList.add('replaying');
      $('bar').hidden = false;
      $('marks').replaceChildren(...play.marks.map(({ t, kind, items }) => { const e = make('i', kind === 'achat' ? '' : items.reduce((z, q) => z + q.gain, 0) < 0 ? 'perte' : 'vente'); e.style.left = `${100 * (t - play.first) / (play.last - play.first)}%`; return e; }));
      told = ''; dirty = true;
      scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    } catch { put('pastkey', 'Binance ne répond pas : réessaie dans un instant.'); }
    button.disabled = false; button.textContent = 'Revoir cette panique';
  }
  function backToLive() { opening++; play = null; told = ''; order = ''; document.body.classList.remove('replaying'); $('bar').hidden = true; dirty = true; }
  $('watch').onclick = () => replay(picked);
  $('rewind').onclick = () => { $('past').scrollIntoView({ behavior: 'smooth', block: 'center' }); $('watch').focus({ preventScroll: true }); };
  $('back').onclick = backToLive;
  $('play').onclick = () => { if (!play.on && play.t >= play.last) play.go(play.first); play.on = !play.on; dirty = true; };
  $('next').onclick = () => { const m = play.marks.find((q) => q.t >= play.t); if (m) play.go(m.t + MIN); dirty = true; };
  $('seek').oninput = (e) => { play.go(play.first + e.target.value / 1000 * (play.last - play.first)); };
  $('more').onclick = () => { shown += 20; dirty = true; };
  document.addEventListener('keydown', (e) => { if (play && e.key === 'Escape') backToLive(); });

  function controls() {
    if (!play) return;
    const part = (play.t - play.first) / (play.last - play.first);
    $('seek').value = 1000 * part; $('seek').style.setProperty('--at', `${100 * part}%`);
    $('seek').setAttribute('aria-valuetext', `${dayOnly(play.t)} à ${hour(play.t)}`);
    put('at', `${short(play.t)} ${hour(play.t)}`);
    $('play').setAttribute('aria-label', play.on ? 'Pause' : 'Lecture'); $('playicon').setAttribute('d', play.on ? 'M8 5V19M16 5V19' : 'M8 5L19 12L8 19Z');
    for (const b of $('speeds').children) b.setAttribute('aria-pressed', +b.dataset.v === play.speed);
    $('next').disabled = !play.marks.some((q) => q.t >= play.t);
  }

  // --- Dessiner, 2 ou 3 fois par seconde en direct -----------------------------------------------------------------

  function paint() {
    const v = play ? play.view() : present(), off = !!link;
    $('status').className = play ? 'again' : off ? 'off' : 'on';
    put('state', play ? `Replay du ${long(play.x.a)}` : link || 'En direct');
    put('clock', full(live.time()));
    if (!v) { put('say', link && link !== 'Connexion…' ? `${link}. Je réessaie.` : 'Je relis les prix depuis mon départ…'); return; }
    const total = worthOf(v), made = total - RULE.start, money = usd(total);
    put('balance', money); $('balance').style.setProperty('--len', money.length);
    put('when', play ? 'Solde du replay' : 'Solde fictif');
    $('gain').replaceChildren(make('span', tone(made), gain(made)), play ? ' pour 1 000 $ au départ' : ` depuis le ${dayOnly(RULE.opened)}`);
    put('slots', `${v.s.open.length} sur ${RULE.slots}`);
    put('won', `${v.s.trades.filter((x) => x.gain > 0).length} sur ${v.s.trades.length}`);
    const last = play ? play.x.a : live.s.trades.at(-1)?.t ?? live.s.open.at(-1)?.t ?? PASSE.at(-1).a, days = Math.floor((live.time() - last) / DAY);
    put('since', play ? short(last) : live.s.open.length ? 'en cours' : days < 1 ? 'aujourd\'hui' : `il y a ${days} j`);
    put('say', sayOf(v));
    const mark = flags(v.s), open = v.s.open.reduce((z, p) => z + P.worth(p, v.price[p.coin] ?? p.price) - p.stake, 0);
    robot.show({ ...v, replay: !!play, flags: mark, held: new Set(v.s.open.map((p) => p.coin)), mood: moodOf(v), smile: v.s.open.length ? Math.sign(open) : 0 });
    if (play) play.jump = false;
    coins(v); held(v); journal(v); controls();
    $('strip').setAttribute('aria-label', `Variation sur une heure, sur trois heures. Moyenne maintenant : ${v.crowd === null ? 'inconnue' : pct(v.crowd, N1)}.`);
    const now = play && live.s?.open.length;
    $('alarm').hidden = !now;
    if (now) put('alarm', `En direct, une panique est en cours : ${plural(live.s.open.length, 'achat')}. Touche « Retour au direct » pour la suivre.`);
    document.body.classList.toggle('holding', v.s.open.length > 0);
    document.title = live.s?.open.length ? `(${live.s.open.length}) Panique en cours` : 'Robot de panique';
  }
  let before = performance.now(), painted = 0;
  function beat(now) {
    const gap = Math.min(1000, now - before);
    before = now;
    if (play?.on) { play.carry += gap / 1000 * play.speed; if (play.carry >= 1) { const n = Math.floor(play.carry); play.carry -= n; play.go(play.t + n * MIN); } }
    if (now - painted >= 1000 || (dirty && now - painted >= (play ? 60 : 400))) { painted = now; dirty = false; paint(); }
    requestAnimationFrame(beat);
  }
  (function grain() {                                                   // le grain du papier enfumé, une seule fois
    const c = $('grain'), g = c.getContext('2d'), n = 160;
    c.width = c.height = n;
    const d = g.createImageData(n, n);
    for (let i = 0; i < d.data.length; i += 4) { const v = (Math.sin(i * 12.9898) * 43758.5453) % 1; d.data[i] = 255; d.data[i + 1] = 236; d.data[i + 2] = 204; d.data[i + 3] = 26 * Math.abs(v) ** 3; }
    g.putImageData(d, 0, 0);
    $('stage').style.backgroundImage = `radial-gradient(120% 90% at 78% 40%, rgba(255,214,150,.10), transparent 60%), url(${c.toDataURL()})`;
    c.remove();
  })();
  new ResizeObserver(years).observe($('scroll'));
  pick(picked);
  document.addEventListener('visibilitychange', () => { dirty = true; });
  requestAnimationFrame(beat);
  if (location.hash === '#essai') window.essai = { live, replay, get play() { return play; }, pick };
})();
