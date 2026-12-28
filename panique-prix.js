/* Les prix du robot de panique, lus chez Binance sans clé ni compte : le passé en bougies d'une heure puis d'une minute, le présent en direct.
   Marche dans une page et avec Node. Aucun ordre n'est envoyé nulle part. */
(function (root) {
  'use strict';
  const node = typeof module === 'object' && module.exports, P = node ? require('./panique.js') : root.Panique;
  const { MIN, HOUR, RULE, COINS } = P, SHOW = 3 * HOUR;   // SHOW : durée gardée pour le dessin
  const API = 'https://data-api.binance.vision/api/v3/', FLOW = 'wss://data-stream.binance.vision/stream?streams=';
  const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));

  /** Une question à Binance, 4 essais. `null` : ce memecoin n'existe plus là-bas. */
  async function ask(path) {
    for (let i = 0; ; i++) {
      let pause = [500, 2000, 6000][i];
      try {
        const r = await fetch(API + path, { signal: AbortSignal.timeout(12000), cache: 'no-store' });
        if (r.ok) return await r.json();
        if (r.status === 400) return null;
        if (r.status === 429 || r.status === 418) pause = pause && Math.min(60, +r.headers.get('retry-after') || 10) * 1000;
        if (!pause) throw new Error(`Binance répond ${r.status}`);
      } catch (e) { if (!pause) throw e; }
      await wait(pause);
    }
  }
  /** Lance `jobs` sans jamais dépasser 8 questions à la fois. */
  async function all(jobs) {
    const out = [], next = jobs.map((job, i) => [job, i]);
    await Promise.all(Array.from({ length: 8 }, async () => { for (let x; (x = next.shift());) out[x[1]] = await x[0](); }));
    return out;
  }
  /** Bougies de `from` à `to` (exclu) : [heure, ouverture, haut, bas, clôture]. */
  async function candles(coin, span, from, to) {
    const out = [], size = span === '1h' ? HOUR : MIN;
    while (from < to) {
      const page = await ask(`klines?symbol=${coin}USDT&interval=${span}&startTime=${from}&endTime=${to - 1}&limit=1000`);
      if (!page?.length) break;
      for (const k of page) out.push([k[0], +k[1], +k[2], +k[3], +k[4]]);
      if (page.length < 1000) break;
      from = page.at(-1)[0] + size;
    }
    return out;
  }
  const clock = async () => (await ask('time')).serverTime;   // l'heure de Binance : celle d'un téléphone peut être fausse

  /** Les minutes de tous les memecoins sur chaque moment : Map(minute -> {PEPE: [o, h, l, c]}). */
  async function minutes(spans) {
    const at = new Map();
    await all(spans.flatMap(([a, b]) => COINS.map((coin) => async () => {
      for (const [t, ...bar] of await candles(coin, '1m', a, b)) { if (!at.has(t)) at.set(t, {}); at.get(t)[coin] = bar; }
    })));
    return at;
  }

  /** Refait tout le parcours du robot depuis `from`, jusqu'à la dernière minute terminée avant `now`. Renvoie son état et la trace des 3 dernières heures. */
  async function rebuild(from, now) {
    const end = Math.floor(now / MIN) * MIN, hours = {};
    await all(COINS.map((coin) => async () => {
      hours[coin] = new Map((await candles(coin, '1h', Math.floor(from / HOUR) * HOUR - HOUR, end)).map(([t, , high, low]) => [t, [high, low]]));
    }));
    const spans = [];
    for (const [a, b] of [...P.windows(hours, from, end), [end - SHOW - HOUR, end]].map(([a, b]) => [a, Math.min(b, end)]).sort((x, y) => x[0] - y[0])) {
      if (spans.length && a <= spans.at(-1)[1]) spans.at(-1)[1] = Math.max(b, spans.at(-1)[1]); else spans.push([a, b]);
    }
    const at = await minutes(spans), s = P.fresh(from), trace = [];
    const run = (a, b, bars) => {
      for (let t = a; t < b; t += MIN) {
        P.step(s, t, bars.get(t) || {});
        if (t >= end - SHOW) trace.push({ t, crowd: s.crowd, falls: s.falls });
      }
    };
    for (const [i, [a, b]] of spans.entries()) {
      run(a, b, at);
      // Un achat que Binance n'a pas laissé revendre, faute de prix : on suit jusqu'à la vente, un jour au plus
      const next = spans[i + 1]?.[0] ?? end;
      for (let t = b; s.open.length && t < Math.min(next, b + 24 * HOUR); t += 3 * HOUR) { const to = Math.min(next, t + 3 * HOUR); run(t, to, await minutes([[t, to]])); }
    }
    return { s, trace, coins: Object.keys(at.get(end - MIN) || {}) };
  }

  /** Le robot en direct. `on.change()` : quelque chose a bougé ; `on.link(texte)` : la liaison change ('' quand tout va bien). */
  function live(from, on) {
    const me = { s: null, trace: [], now: {}, expected: [], shift: 0, time: () => Date.now() + me.shift };
    let socket, closed = {}, heard = Date.now(), opened = 0, tries = 0, busy = false, stopped = false, fine = true, again = 0;

    function listen() {
      if (stopped) return;
      const w = socket = new WebSocket(FLOW + COINS.map((c) => c.toLowerCase() + 'usdt@kline_1m').join('/'));
      opened = Date.now();
      w.onmessage = (m) => {
        if (w !== socket) return;
        const d = JSON.parse(m.data).data, k = d.k, coin = d.s.slice(0, -4), bar = [+k.o, +k.h, +k.l, +k.c];
        heard = Date.now(); tries = 0;
        me.shift = d.E - heard;
        me.now[coin] = { t: k.t, bar };
        if (k.x) (closed[k.t] ??= {})[coin] = bar;
        advance();
        on.change();
      };
      w.onclose = () => { if (w === socket && !stopped) { tries++; setTimeout(listen, Math.min(15000, 500 * 2 ** tries)); } };
    }

    /** Fait avancer le robot de toutes les minutes terminées. S'il manque un prix, il le relit avant de décider : jamais de décision sur des prix incomplets. */
    async function advance() {
      if (busy || !me.s) return;
      for (let t = me.s.t + MIN; t + MIN <= me.time(); t += MIN) {
        const bars = closed[t] || {};
        if (me.expected.length && me.expected.every((c) => bars[c])) { forward(t, bars); continue; }
        if (me.time() < Math.max(t + MIN + 3000, again)) return;
        busy = true;
        try {
          if (me.time() - t > HOUR / 2) await start();
          else await reread(t);
          fine = true;
        } catch { fine = false; on.link('Binance ne répond plus'); }
        again = me.time() + 3000;
        busy = false;
        return;
      }
    }
    async function reread(t) {
      const at = await minutes([[t, Math.floor(me.time() / MIN) * MIN]]), late = me.time() < t + MIN + 15000;
      for (const [q, bars] of at) closed[q] = { ...closed[q], ...bars };
      const got = closed[t] || {}, none = !Object.keys(got).length;
      if (late && me.expected.some((c) => !got[c])) return;                      // un prix en retard : on redemande
      if (none && ![...at.keys()].some((q) => q > t) && me.time() < t + 10 * MIN) return;   // plus aucun prix nulle part : Binance est peut-être à l'arrêt
      forward(t, got);
    }
    function forward(t, bars) {
      P.step(me.s, t, bars);
      me.trace.push({ t, crowd: me.s.crowd, falls: me.s.falls });
      me.trace = me.trace.filter((x) => x.t > t - SHOW);
      me.expected = Object.keys(bars);
      for (const old of Object.keys(closed)) if (+old <= t) delete closed[old];
      on.change();
    }
    async function start() {
      me.shift = await clock() - Date.now();
      const r = await rebuild(from, me.time());
      Object.assign(me, { s: r.s, trace: r.trace, expected: r.coins });
      on.change();
    }

    listen();
    (async () => {
      while (!me.s && !stopped) {
        busy = true;
        try { await start(); on.link(''); } catch { on.link('Binance ne répond pas'); await wait(5000); }
        busy = false;
      }
    })();
    const timer = setInterval(() => {
      const silent = Date.now() - heard > 15000;          // en temps normal, un prix arrive au moins toutes les 2 secondes
      if (silent && me.s) on.link('Liaison perdue, je me reconnecte');
      else if (me.s && fine) on.link('');
      if (silent && Date.now() - opened > 15000) { const old = socket; listen(); old.close(); }
      advance();
    }, 1000);
    me.stop = () => { stopped = true; clearInterval(timer); socket.close(); };
    return me;
  }

  const api = { SHOW, ask, candles, clock, minutes, rebuild, live };
  if (node) module.exports = api; else root.Prix = api;
})(typeof window === 'undefined' ? globalThis : window);
