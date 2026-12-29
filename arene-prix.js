/* Les prix de l'arène, lus chez Binance sans clé ni compte : bougies de 5 minutes de toutes les cryptos, passées et en direct.
   Marche dans une page et avec Node. Aucun ordre n'est envoyé nulle part. */
(function (root) {
  'use strict';
  const node = typeof module === 'object' && module.exports, A = node ? require('./arene.js') : root.Arene, { TURN, MIN, HOUR } = A;
  const API = 'https://data-api.binance.vision/api/v3/', FLOW = 'wss://data-stream.binance.vision/stream';
  const [owner] = (root.location?.hostname ?? '').split('.'), repo = root.location?.pathname.split('/')[1], STATE = `https://raw.githubusercontent.com/${owner}/${repo}/arene/etat.json`;   // la branche « arene » du dépôt qui publie la page
  const OUT = new Set('BTC ETH SOL DOGE SHIB WBTC WBETH BNSOL'.split(' '));   // cinq servent à un autre test, trois sont des copies
  const wait = (ms) => new Promise((ok) => setTimeout(ok, ms)), SETTLE = 2500, COPY = 'arene-compte';   // une bougie finie depuis moins de 2,5 secondes peut encore changer : on ne la relit pas avant

  /** Une question à Binance, 4 essais. `null` : cette crypto n'existe plus là-bas. */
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
  const clock = async () => (await ask('time')).serverTime;

  /** Les cryptos ouvertes face à l'USDT, et leur cran de prix. Binance laisse leur prix varier librement ; il serre celui des actions, des monnaies et de l'or. */
  async function market() {
    const all = (await ask('exchangeInfo?permissions=SPOT&symbolStatus=TRADING&showPermissionSets=false')).symbols, ticks = {}, rule = (s, name) => s.filters.find((f) => f.filterType === name);
    for (const s of all) if (s.quoteAsset === 'USDT' && !OUT.has(s.baseAsset) && +rule(s, 'PERCENT_PRICE_BY_SIDE')?.bidMultiplierDown <= 0.5) ticks[s.baseAsset] = +rule(s, 'PRICE_FILTER').tickSize;
    return ticks;
  }
  const bar = (o, h, l, c, q) => [+o, +h, +l, +c, Math.round(+q)];
  /** Bougies de 5 minutes de `coins`, de `from` à `to` (exclu), la bougie en cours comprise : Map(tour -> {PEPE: [ouverture, haut, bas, clôture, volume en $]}). */
  async function bars(coins, from, to, progress = () => {}) {
    const at = new Map(), queue = [...coins];
    let done = 0;
    await Promise.all(Array.from({ length: 40 }, async () => {
      for (let c; (c = queue.shift());) {
        for (let a = from; a < to;) {
          const page = await ask(`klines?symbol=${encodeURIComponent(c)}USDT&interval=5m&startTime=${a}&endTime=${to - 1}&limit=1000`);
          for (const k of page ?? []) { if (!at.has(k[0])) at.set(k[0], {}); at.get(k[0])[c] = bar(k[1], k[2], k[3], k[4], k[7]); }
          if (!page || page.length < 1000) break;
          a = page.at(-1)[0] + TURN;
        }
        progress(++done / coins.length);
      }
    }));
    return at;
  }
  const turnOf = (ms) => Math.floor(ms / TURN) * TURN;

  /** Fait avancer `s` jusqu'au dernier tour fini depuis au moins `settle`. Renvoie les bougies lues. */
  async function catchUp(s, now, progress, settle = SETTLE) {
    const from = s.t === null ? s.from - 25 * HOUR : s.t + TURN, end = turnOf(now - settle), at = await bars(Object.keys(s.ticks), from, now, progress);   // 24 heures pleines d'observation avant le départ
    for (let t = from; t < end; t += TURN) A.step(s, t, at.get(t) || {});
    return at;
  }

  /** L'arène en direct. `on.change()` : quelque chose a bougé ; `on.link(texte)` : la liaison change ('' quand tout va bien) ; `on.turn(avant)` : un tour vient de finir ; `on.stale()` : une leçon est sortie depuis l'ouverture de la page. */
  function live(on) {
    const me = { s: null, base: null, now: {}, shift: 0, time: () => Date.now() + me.shift, progress: 0, seen: 0 };
    let socket = null, closed = new Map(), expected = [], heard = 0, opened = 0, tries = 0, busy = false, booting = false, asleep = false, fine = true, again = 0, checked = 0;

    function listen() {
      if (asleep || !me.s) return;
      const w = socket = new WebSocket(FLOW), names = Object.keys(me.s.ticks).map((c) => `${c.toLowerCase()}usdt@kline_5m`);
      opened = Date.now();
      w.onopen = () => { for (let i = 0; i < names.length; i += 200) w.send(JSON.stringify({ method: 'SUBSCRIBE', params: names.slice(i, i + 200), id: i + 1 })); };
      w.onmessage = (m) => {
        if (w !== socket) return;
        const d = JSON.parse(m.data).data;
        if (!d) return;
        const k = d.k, c = d.s.slice(0, -4), b = bar(k.o, k.h, k.l, k.c, k.q);
        heard = Date.now(); tries = 0; me.shift = d.E - heard; me.seen++;
        if (k.x) { put(k.t, c, b); advance(); } else me.now[c] = { t: k.t, b };
        on.change(c, b[3]);
      };
      w.onclose = () => { if (w === socket && !asleep) { tries++; setTimeout(() => w === socket && listen(), Math.min(15000, 500 * 2 ** tries)); } };
    }
    const put = (t, c, b) => { if (!closed.has(t)) closed.set(t, {}); closed.get(t)[c] = b; };
    function keep(at) {
      const sure = turnOf(me.time() - SETTLE), now = turnOf(me.time());
      for (const [t, x] of at) for (const c in x) if (t < sure) put(t, c, x[c]); else if (t < now) continue; else if (!(me.now[c]?.t >= t && me.now[c].b[4] >= x[c][4])) me.now[c] = { t, b: x[c] };
    }

    /** Joue tous les tours finis. S'il manque un prix, il est relu avant de décider : jamais de décision sur des prix incomplets. */
    async function advance() {
      if (busy || !me.s) return;
      for (let t = me.s.t + TURN; t + TURN <= me.time(); t += TURN) {
        const got = closed.get(t) || {}, missing = Object.keys(me.s.ticks).filter((c) => !got[c]);
        if (expected.every((c) => got[c]) && expected.length) { forward(t, got); continue; }
        if (me.time() < Math.max(t + TURN + SETTLE, again)) return;
        busy = true;
        try {
          const at = await bars(missing, t, me.time(), (p) => { if (me.time() - t > 3 * TURN) { me.progress = p; on.change(); } });
          keep(at);
          const x = closed.get(t) || {}, late = me.time() < t + TURN + 15000;
          if (!(late && expected.some((c) => !x[c])) && (Object.keys(x).length || me.time() > t + 2 * TURN)) forward(t, x);
          fine = true;
        } catch { fine = false; on.link('Binance ne répond plus'); }
        again = me.time() + 3000; busy = false;
        return;
      }
    }
    function forward(t, x) {
      const before = me.s;
      A.step(me.s = structuredClone(before), t, x);
      expected = Object.keys(x);
      if (me.time() - t < 2 * TURN) keepCopy();
      on.turn?.(before, me.s); on.change();
    }

    /** Le compte officiel, calculé régulièrement par GitHub. La page le reprend, puis rejoue ce qui s'est passé depuis. */
    async function official() {
      const r = await fetch(`${STATE}?t=${Math.floor(Date.now() / (5 * MIN))}`, { signal: AbortSignal.timeout(12000), cache: 'no-store' });
      if (!r.ok) throw new Error(`compte : ${r.status}`);
      const s = await r.json();
      if (s.v !== 1) throw new Error('compte : version inconnue');
      if (!A.fits(s)) throw new Error('compte : il manque un robot');
      return A.join(s);
    }
    /** La copie de la dernière visite. Elle sert si GitHub est en retard sur elle, ou injoignable. */
    const mine = () => { try { const s = JSON.parse(root.localStorage.getItem(COPY)); return s.v === 1 && s.from === A.RULE.opened && s.t > 0 && A.fits(s) ? A.join(s) : null; } catch { return null; } };
    const keepCopy = () => { try { root.localStorage.setItem(COPY, JSON.stringify(me.s)); } catch { /* navigation privée ou mémoire pleine : on s'en passe */ } };
    async function start() {
      me.shift = await clock() - Date.now();
      const old = mine(), s = await official().then((x) => (old && old.t > x.t && old.t < me.time() ? old : x), (e) => { if (old) return old; throw e; });
      me.base = s.t; me.s = structuredClone(s); closed = new Map(); on.link('');
      if (!socket) listen();                                 // les prix bougent déjà à l'écran pendant le rattrapage
      on.change();
      const work = structuredClone(s), at = await catchUp(work, me.time(), (p) => { me.progress = p; on.change(); });
      keep(at); expected = Object.keys(at.get(work.t) || {}); me.s = work; me.ready = true; checked = heard = Date.now(); keepCopy();
      on.change();
    }
    /** Toutes les 10 minutes : si GitHub a recalculé le compte, la page repart de lui avec les mêmes bougies. Un écart se corrige donc tout seul. */
    async function check() {
      checked = Date.now();
      try {
        const s = await official(), base = s.t, last = me.s.t;
        if (s.lesson > A.LESSON) return on.stale?.();
        if (base <= me.base || busy) return;
        for (let t = base + TURN; t <= last; t += TURN) { if (!closed.has(t)) return; A.step(s, t, closed.get(t)); }
        const list = Object.keys(s.ticks).join() !== Object.keys(me.s.ticks).join();
        me.base = base; me.s = s;
        for (const t of closed.keys()) if (t <= base) closed.delete(t);
        if (list) { const old = socket; listen(); old?.close(); }
        on.change();
      } catch { /* le compte de GitHub manque : la page garde le sien */ }
    }

    async function boot() {
      if (booting) return;
      booting = true;
      while (!me.ready && !asleep) {
        busy = true;
        try { await start(); on.link(''); } catch { on.link('Les prix ne répondent pas'); await wait(5000); }
        busy = false;
      }
      booting = false;
      if (me.ready && !asleep && !socket) listen();
    }
    boot();
    const timer = setInterval(() => {
      if (asleep || !me.ready) return;
      const silent = Date.now() - heard > 15000;             // en temps normal, plusieurs prix arrivent chaque seconde
      if (silent) { on.link('Liaison perdue, je me reconnecte'); if (Date.now() - opened > 15000) { const old = socket; listen(); old?.close(); } } else if (fine) on.link('');
      if (Date.now() - checked > 10 * MIN) check();
      advance();
    }, 1000);
    /** Page cachée : on coupe tout, pour ne pas vider le forfait du téléphone. Au retour, on rattrape. */
    me.sleep = () => { asleep = true; const old = socket; socket = null; old?.close(); };
    me.wake = () => { if (!asleep) return; asleep = false; heard = Date.now(); if (me.ready) { listen(); advance(); check(); } else boot(); };
    me.stop = () => { me.sleep(); clearInterval(timer); };
    return me;
  }

  const api = { SETTLE, ask, clock, market, bars, catchUp, live, turnOf, STATE, OUT };
  if (node) module.exports = api; else root.ArenePrix = api;
})(typeof window === 'undefined' ? globalThis : window);
