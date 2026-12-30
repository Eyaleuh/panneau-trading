/* Élève, le robot qui a appris. Il attend une chute de tout le marché, puis achète la crypto que ses leçons notent le mieux.
   Ses premières leçons (arene-lecon.js) viennent de 30 mois de prix, mai 2023 à octobre 2025 : reports/memecoins/arene/eleve/README.md. Il réapprend ensuite chaque mois
   (arene-lecon-mois.js), avec tout le passé connu : reports/memecoins/arene/eleve/reapprendre.md. Chaque leçon sert à partir d'une date fixe, la même sur tous les appareils. */
(function (root) {
  'use strict';
  const node = typeof module === 'object' && module.exports, LESSONS = [{ ...(node ? require('./arene-lecon.js') : root.Lecon), from: 0 }, ...(node ? require('./arene-lecon-mois.js') : root.LeconsDuMois)];
  const LAST = LESSONS.at(-1).from, lessonAt = (now) => LESSONS.findLast((l) => now >= l.from);        // la leçon en vigueur à cet instant
  /** La page n'a que les deux dernières leçons du mois. Sait-elle avec laquelle il choisissait à cet instant ? */
  const knows = (now) => LESSONS[1].n === 1 || now >= LESSONS[1].from;
  /** GitHub, lui, les relit toutes, dans l'ordre : il peut ainsi refaire un compte depuis le départ. */
  function recall(all) {
    if (!all.length || all.some((l, i) => l.n !== i + 1 || l.from <= (all[i - 1]?.from ?? 0)) || all.at(-1).from !== LAST) throw new Error('il manque une leçon d’Élève');
    LESSONS.splice(1, LESSONS.length, ...all);
  }
  const RULE = Object.freeze({ hour: -0.025, five: -0.01, stop: 0.15, hold: 60 });   // la moitié des cryptos ont perdu 2,5 % en une heure, et 1 % en 5 minutes ; revente une heure après, ou à -15 %
  const median = (a) => { if (!a.length) return 0; const b = Float64Array.from(a).sort(), m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; };

  /** Les 33 indices de chaque crypto, dans l'ordre de l'apprentissage, avec la seule mémoire de l'arène : 13 prix et 12 volumes de 5 minutes, 24 prix et 24 volumes d'une heure. */
  function clues(m, ticks, now, floor) {
    const own = {}, list = [];
    for (const c in m) {
      const { c: p, v, hc, hv, live } = m[c];
      if (!live || p.length < 13 || hv.length < 24) continue;
      let day = 0, hour = 0, four = 0, s5 = 0, sh = 0, top = -Infinity, low = Infinity;
      for (let i = 0; i < 24; i++) { day += hv[i]; if (i >= 20) four += hv[i]; top = Math.max(top, hc[i]); low = Math.min(low, hc[i]); if (i) sh += (hc[i] / hc[i - 1] - 1) ** 2; }
      if (day < floor) continue;
      for (let i = 0; i < 12; i++) { hour += v[i]; s5 += (p[i + 1] / p[i] - 1) ** 2; }
      const x = p[12];
      own[c] = [x / p[11] - 1, x / p[10] - 1, x / p[9] - 1, x / p[6] - 1, x / p[0] - 1, x / hc[20] - 1, x / hc[12] - 1, x / hc[0] - 1,      // variation en 5, 10, 15, 30 et 60 minutes, puis 4, 12 et 24 heures
        v[11] / (day / 288), (v[11] + v[10] + v[9]) / (day / 96), hour / (day / 24), four / (day / 6),                                        // volume de 5, 15, 60 minutes et 4 heures, par rapport au jour
        Math.sqrt(s5 / 12), Math.sqrt(sh / 23), x / top - 1, x / low - 1, day, (ticks[c] ?? 0) / x];                                            // agitation, distance au plus haut et au plus bas du jour, échanges, cran de prix
      list.push(c);
    }
    const n = list.length, col = (q) => list.map((c) => own[c][q]);
    if (!n) return own;
    const r60 = col(4), sorted = Float64Array.from(r60).sort(), below = (x) => { let a = 0, b = n; while (a < b) { const k = (a + b) >> 1; if (sorted[k] < x) a = k + 1; else b = k; } return a; };
    const m5 = median(col(0)), m15 = median(col(2)), m60 = median(r60), m4 = median(col(5)), m24 = median(col(7)), mx = median(col(10)), down = r60.filter((x) => x <= -0.02).length / n, at = Math.floor(now / 3600000) % 24;
    for (const c of list) { const o = own[c]; o.push(m5, m15, m60, m4, m24, mx, down, n, o[2] - m15, o[4] - m60, o[7] - m24, below(o[4]) / n, o[2] / o[13], o[4] / o[13], at); }   // l'état du marché, et la place de la crypto parmi les autres
    return own;
  }

  /** La note d'une crypto : chaque arbre pose quelques questions et donne un avis ; la note est la somme des avis. */
  function note(x, lesson = LESSONS[0]) {
    const f = x.map(Math.fround);
    let s = 0;
    for (const [ask, limit, yes, no, say] of lesson.arbres) { let i = 0; while (i >= 0) i = f[ask[i]] <= limit[i] ? yes[i] : no[i]; s += say[-i - 1]; }
    return s;
  }

  /** L'état du marché que l'élève surveille : la crypto du milieu, en une heure et en 5 minutes. */
  const market = (F, names) => ({ hour: median(names.map((c) => F[c].r60)), five: median(names.map((c) => F[c].r5)) });
  const moment = (m, rule = RULE) => m.hour <= rule.hour && m.five <= rule.five;

  /** Son choix à la fin d'un tour, ou null. `rule` : les seuils du marché, ceux d'Élève par défaut. */
  function choose({ s, now, F, names, free }, floor, rule = RULE) {
    if (!moment(market(F, names), rule)) return null;
    const own = clues(s.m, s.ticks, now, floor), lesson = lessonAt(now);
    let best = null, top = -Infinity;
    for (const c of names) if (own[c] && free(c)) { const x = note(own[c], lesson); if (x > top) { top = x; best = c; } }
    return best;
  }

  /** Hors des chutes : les `n` mieux notées des cryptos qui bougent, parmi celles que tout le monde échange. `few` : au moins `day` dollars par jour, et un demi-cran de prix sous `half`.
      Seule la partie générale de la leçon compte, ses 250 premiers arbres : l'autre a été apprise pendant des baisses. Indices : r15, r60, x15, volume du jour, cran et marché sur une heure.
      `sure` : sa note, comparée à celle à partir de laquelle la leçon est sûre d'elle (`sur`, calculé par reports/memecoins/arene/eleve/seuil.py). */
  function best({ s, now, free }, floor, few, n = 1) {
    const own = clues(s.m, s.ticks, now, floor), all = lessonAt(now), lesson = { arbres: all.arbres.slice(0, 250) }, out = [];
    for (const c of Object.keys(own).sort()) {
      const x = own[c]; if (x[16] < few.day || x[17] / 2 > few.half || !(Math.abs(x[4]) >= 0.02 || Math.abs(x[2]) >= 0.012 || x[9] >= 4 || x[20] <= -0.01) || !free(c)) continue;
      out.push({ c, sure: note(x, lesson) / all.sur });
    }
    return out.sort((a, b) => b.sure - a.sure).slice(0, n);              // à égalité, l'ordre de l'alphabet
  }
  /** À partir de quelle part de son niveau « sûr » il achète : celle de sa règle ou, s'il fait des essais (`less`), celle que sa leçon a calculée pour eux (`essai`, seuil.py). */
  const enough = (few, now) => (few.less ? lessonAt(now).essai : few.from ?? -Infinity);

  const api = { RULE, best, enough, LESSONS, LAST, lessonAt, knows, recall, clues, note, market, moment, choose };
  if (node) module.exports = api; else root.Eleve = api;
})(typeof window === 'undefined' ? globalThis : window);
