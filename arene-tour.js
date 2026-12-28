/* Le compte officiel de l'arène, calculé par GitHub : reprend le dernier compte, joue tous les tours finis depuis, et l'enregistre.
     node arene-tour.js etat.json        (sans fichier : tout est recalculé depuis le départ) */
const fs = require('fs'), A = require('./arene.js'), X = require('./arene-prix.js'), file = process.argv[2];
(async () => {
  const t0 = Date.now(), ticks = await X.market(), s = fs.existsSync(file) ? A.join(JSON.parse(fs.readFileSync(file, 'utf8'))) : A.fresh(ticks), n = Object.keys(ticks).length;
  if (s.v !== 1 || s.from !== A.RULE.opened) throw new Error('ce compte ne vient pas de cette arène');
  if (n < 200) throw new Error(`seulement ${n} cryptos ouvertes : liste douteuse`);
  const held = new Set(A.ROBOTS.flatMap(({ id }) => [...s.robots[id].open.map((p) => p.c), s.robots[id].wanted?.c]));
  for (const c in s.ticks) if (!ticks[c] && !held.has(c)) { delete s.ticks[c]; delete s.m[c]; }   // retirée de Binance
  Object.assign(s.ticks, ticks);
  const from = s.t, now = await X.clock();
  await X.catchUp(s, now, () => {}, 20000);                                 // jamais un tour fini depuis moins de 20 secondes
  fs.writeFileSync(file, JSON.stringify(s));
  const turns = from === null ? 'tout' : `${(s.t - from) / A.TURN} tour(s)`;
  console.log(`${turns} en ${((Date.now() - t0) / 1000).toFixed(1)} s, ${n} cryptos, ${s.count} assez échangées, compte arrêté à ${new Date(s.t + A.TURN).toISOString().slice(0, 16)}`);
  for (const r of A.ROBOTS) { const x = s.robots[r.id]; console.log(`${r.name.padEnd(9)} ${A.valueOf(s, x).toFixed(2)} $ | ${x.n} trades, ${x.wins} gagnants, ${x.open.length} en cours`); }
})().catch((e) => { console.error('ARRÊT :', e.message); process.exit(1); });
