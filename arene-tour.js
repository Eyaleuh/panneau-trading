/* Le compte officiel de l'arène, calculé par GitHub : reprend le dernier compte, joue tous les tours finis depuis, et l'enregistre.
     node arene-tour.js etat.json        (sans fichier : tout est recalculé depuis le départ) */
const fs = require('fs'), A = require('./arene.js'), E = require('./arene-eleve.js'), X = require('./arene-prix.js'), file = process.argv[2], BOOKS = `${__dirname}/lecons/`;
(async () => {
  const t0 = Date.now(), ticks = await X.market(), old = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null, n = Object.keys(ticks).length;
  if (old && (old.v !== 1 || old.from !== A.RULE.opened)) throw new Error('ce compte ne vient pas de cette arène');
  E.recall(fs.readdirSync(BOOKS).sort().map((f) => JSON.parse(fs.readFileSync(BOOKS + f, 'utf8'))));      // toutes les leçons d'Élève : le compte peut avoir n'importe quel âge
  const s = old && A.fits(old) ? A.join(old) : A.fresh(ticks);               // un compte avancé sans un robot déjà entré : tout est recalculé depuis le départ
  if (n < 200) throw new Error(`seulement ${n} cryptos ouvertes : liste douteuse`);
  const held = new Set(A.ROBOTS.flatMap(({ id }) => [...s.robots[id].open, ...A.wants(s.robots[id])].map((p) => p.c)));
  for (const c in s.ticks) if (!ticks[c] && !held.has(c)) { delete s.ticks[c]; delete s.m[c]; }   // retirée de Binance
  Object.assign(s.ticks, ticks);
  const from = s.t, now = await X.clock();
  await X.catchUp(s, now, () => {}, 20000);                                 // jamais un tour fini depuis moins de 20 secondes
  fs.writeFileSync(file, JSON.stringify(s));
  const turns = from === null ? 'tout' : `${(s.t - from) / A.TURN} tour(s)`;
  console.log(`${turns} en ${((Date.now() - t0) / 1000).toFixed(1)} s, ${n} cryptos, ${s.count} assez échangées, compte arrêté à ${new Date(s.t + A.TURN).toISOString().slice(0, 16)}`);
  for (const r of A.ROBOTS) { const x = s.robots[r.id]; console.log(`${r.name.padEnd(9)} ${A.valueOf(s, x).toFixed(2)} $ | ${x.n} trades, ${x.wins} gagnants, ${x.open.length} en cours`); }
})().catch((e) => { console.error('ARRÊT :', e.message); process.exit(1); });
