/* Tous les robots sous une seule forme : poche, départ, achats en cours, trades, courbe. Ne décide de rien et n'écrit rien :
   l'arène et le robot de panique se recalculent avec les prix publics ; Trading et Fougue sont lus dans la mémoire de cet appareil. */
(function (root) {
  'use strict';
  const node = typeof module === 'object' && module.exports, A = node ? require('./arene.js') : root.Arene, P = node ? require('./panique.js') : root.Panique;
  const FOUGUE_START = 1000, TRADING_START = 10000;
  /** Ceux de l'arène ont le même départ ; les autres ont leur propre page. `what` : ce que fait le robot, en une phrase. */
  const LIST = [
    ...A.ROBOTS.map((r) => ({ id: r.id, name: r.name, tag: { double: 'Double' }[r.id] ?? r.name, what: r.how, href: `arene.html#${r.id}`, place: 'Arène' })),
    { id: 'panique', name: 'Panique', what: 'Achète les memecoins connus pendant une panique, et revend une heure après.', href: 'panique.html', place: 'Panique' },
    { id: 'fougue', name: 'Fougue', what: 'Achète des memecoins tout neufs, si leur score est bon.', href: 'memecoins.html', place: 'Memecoins neufs' },
    { id: 'trading', name: 'Trading', what: 'Applique tes règles sur BTC, ETH, SOL, DOGE et SHIB.', href: 'trading.html', place: 'Trading' },
  ];

  /** Trois groupes. Reçus : ils ont gagné à un examen dont les conditions étaient écrites avant (reports/memecoins/). */
  const GROUPS = [
    { id: 'recus', name: 'Reçus à l\'examen', say: 'Ils ont gagné sur 13 mois de prix gardés à part. Ils attendent une chute du marché pour acheter.', ids: ['eleve', 'double', 'panique'], link: ['arene.html#chutes', 'Les revoir pendant une vraie chute'] },
    { id: 'temoins', name: 'Pour comparer', say: 'Ils tradent sans arrêt, sans avantage. Ils montrent ce que coûtent les frais.', ids: ['radar', 'fusee', 'plongeur', 'surfeur', 'de'] },
    { id: 'appareil', name: 'Sur cet appareil', say: 'Ils ne jouent que quand leur page est ouverte.', ids: ['fougue', 'trading'] },
  ];

  /** Ceux de l'arène. `s` : le compte, déjà avancé à maintenant ; `price` : le prix du moment ; `now` : l'heure de Binance. */
  function arena(s, price, now) {
    return Object.fromEntries(A.ROBOTS.map((robot, k) => {
      const r = s.robots[robot.id], rule = A.own(robot), since = robot.since ?? s.from;
      return [robot.id, {
        start: A.RULE.start, since, value: A.valueOf(s, r, price), n: r.n, wins: r.wins, out: r.ko !== null, soon: now < since,
        open: r.open.map((p) => ({ c: p.c, r: A.worth(s, p, price(p.c) ?? p.p) / p.k - 1, due: p.t + rule.hold * A.MIN })),
        trades: r.last.map((x) => ({ t: x.e, c: x.c, r: x.r, g: x.g })), curve: s.curve.filter((row) => typeof row[k + 1] === 'number').map((row) => [row[0], row[k + 1]]),
      }];
    }));
  }
  /** Le robot de panique. Sa courbe se déduit de ses ventes. */
  function panic(s, price) {
    let cash = P.RULE.start; const done = [...s.trades].sort((a, b) => a.at - b.at);
    return {
      start: P.RULE.start, since: P.RULE.opened, value: s.cash + s.open.reduce((z, p) => z + P.worth(p, price(p.coin) ?? p.price) - p.stake, 0), n: done.length, wins: done.filter((x) => x.gain > 0).length, out: false, soon: false, braked: !!s.braked,
      open: s.open.map((p) => ({ c: p.coin, r: P.worth(p, price(p.coin) ?? p.price) / p.stake - 1, due: P.dueOf(p) })),
      trades: done.map((x) => ({ t: x.at, c: x.coin, r: x.r, g: x.gain })), curve: [[P.RULE.opened, cash], ...done.map((x) => [x.at, (cash += x.gain)])],
    };
  }
  /** Fougue, telle que sa page l'a laissée. null : jamais lancée sur cet appareil. */
  function fougue(text) {
    let s; try { s = JSON.parse(text); } catch { return null; }
    const a = s?.accounts?.rule;
    if (s?.v !== 3 || !Array.isArray(a?.open) || !Number.isFinite(a.realized)) return null;
    return {
      start: FOUGUE_START, since: s.since, seen: s.seen, value: FOUGUE_START + a.realized + a.open.reduce((z, p) => z + p.now - p.cost, 0), n: a.n, wins: a.wins, out: !!a.frozen, soon: false,
      open: a.open.map((p) => ({ c: p.token.symbol, r: p.now / p.cost - 1, due: null })), trades: (a.done ?? []).map((x) => ({ t: x.t1, c: x.token.symbol, r: x.pnl / x.cost, g: x.pnl })), curve: a.curve ?? [],
    };
  }

  const FEE = 0.001, SLIP = 0.001, SHIB = 1e-8;                       // les coûts de la page Trading
  const gotAt = (coin, price) => { const s = coin === 'SHIB' ? Math.max(SLIP, SHIB / price / 2 + 0.0002) : SLIP; return s === SLIP ? price : price * (1 - s) / (1 - SLIP); };
  /** Le compte de la page Trading. `price` : le prix du moment, s'il est connu. null : jamais lancée sur cet appareil. */
  function trading(text, price = () => null) {
    let s; try { s = JSON.parse(text); } catch { return null; }
    if (!s || !Number.isFinite(s.cash) || !Array.isArray(s.open)) return null;
    const worth = (t) => t.qty * gotAt(t.coin, price(t.coin) ?? t.buy) * (1 - SLIP) * (1 - FEE), sales = (s.log ?? []).filter((x) => typeof x.result === 'number'), n = (s.id ?? 1) - 1 - s.open.length;
    return {
      start: TRADING_START, since: s.curve?.[0]?.[0] ?? null, seen: s.seen || null, value: s.cash + s.open.reduce((z, t) => z + worth(t), 0), n, wins: n <= sales.length ? sales.filter((x) => x.result > 0).length : null, out: false, soon: false, rules: Object.values(s.on ?? {}).filter(Boolean).length,
      open: s.open.map((t) => ({ c: t.coin, r: worth(t) / t.paid - 1, due: t.until })), trades: sales.map((x) => ({ t: x.t, c: /^Vente (\S+)/.exec(x.text)?.[1] ?? '', r: null, g: x.result })), curve: s.curve ?? [],
    };
  }
  const held = (text) => { try { return JSON.parse(text)?.open?.map((t) => t.coin) ?? []; } catch { return []; } };    // les cryptos dont la page Trading a besoin du prix

  const gain = (a) => a.value / a.start - 1;
  /** Du meilleur au pire. Ceux qui n'ont pas encore joué viennent après. */
  const played = (a) => !!a && !a.soon && (a.n > 0 || a.open.length > 0);
  const rank = (all, ids = LIST.map((r) => r.id)) => [...ids].sort((a, b) => played(all[b]) - played(all[a]) || (played(all[a]) ? gain(all[b]) - gain(all[a]) : !!all[b] - !!all[a]) || 0);

  const api = { LIST, GROUPS, arena, panic, fougue, trading, held, gain, played, rank, KEYS: { fougue: 'fougue-v1', trading: 'panneau-bot-v1' } };
  if (node) module.exports = api; else root.Comptes = api;
})(typeof window === 'undefined' ? globalThis : window);
