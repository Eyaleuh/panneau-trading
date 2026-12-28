/* Les vraies données de Fougue, en direct et sans clé : blockchain Solana (prix, caisse, ventes du créateur), GeckoTerminal
 * (portefeuilles et volumes), DexScreener (noms et logos), RugCheck (porteurs, verrous), PumpPortal (naissances), Binance (prix du SOL).
 * Ce fichier ne décide rien et n'achète rien : il remplit `coins`, que bot/fougue.js examine. */
(function (root) {
'use strict';
const MIN = 60e3, HOUR = 60 * MIN, TRACK = 16;
const GECKO = 'https://api.geckoterminal.com/api/v2/networks/solana/', DEX = 'https://api.dexscreener.com/tokens/v1/solana/', RUG = 'https://api.rugcheck.xyz/v1/tokens/', RPC = 'https://solana-rpc.publicnode.com';
const WSOL = 'So11111111111111111111111111111111111111112', PAMM = 'pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA', KEYLIKE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const D = {coins: new Map(), young: new Map(), sol: 0, solAt: 0, births: 0, swaps: 0, slotAt: 0, ws: null, retry: 0, refused: 0, keep: () => [], onFound: () => {}, onChange: () => {}};

async function get(url, options) {
  try { const r = await fetch(url, {cache: 'no-store', signal: AbortSignal.timeout(12000), ...options}); return r.ok ? await r.json() : null; } catch { return null; }  // refus ou panne : on réessaiera
}
const rpc = (method, params) => get(RPC, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({jsonrpc: '2.0', id: 1, method, params})});
const bytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
const amount = (b64) => { const u = bytes(b64); return u.length >= 72 ? Number(new DataView(u.buffer).getBigUint64(64, true)) : 0; };
const ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
function base58(u) { let n = 0n, s = ''; for (const b of u) n = n * 256n + BigInt(b); while (n > 0n) { s = ALPHABET[Number(n % 58n)] + s; n /= 58n; } for (const b of u) { if (b) break; s = '1' + s; } return s; }

// --- Trouver les memecoins qui bougent -------------------------------------------------------------
/** Ajoute ou complète un memecoin. Seules les paires PumpSwap contre du SOL sont suivies. */
function meet(mint, pool, more) {
  if (!KEYLIKE.test(mint) || !KEYLIKE.test(pool) || mint === WSOL) return null;
  let c = D.coins.get(mint);
  if (!c) { c = {mint, pool, sym: '?', name: '', img: '', born: Date.now(), dec: 6, B: 0, Q: 0, live: false, from: 0, tape: [], gecko: null, rug: null, dev: null, hot: 0, got: {B: 0, Q: 0}, slot: {B: 0, Q: 0}, next: {}, seen: Date.now()}; D.coins.set(mint, c); D.onFound(c, more); }
  if (c.pool !== pool && c.vaults) return null;  // déjà suivi sur une autre caisse
  return Object.assign(c, more, {pool});
}
const sum = (x) => (x?.buys || 0) + (x?.sells || 0);
function readGecko(p) {
  const a = p.attributes, m = a.transactions?.m5 ?? {}, h = a.transactions?.h1 ?? {};
  if (p.relationships?.dex?.data?.id !== 'pumpswap' || !h.unique_traders) return null;
  return {pool: a.address, reserve: +a.reserve_in_usd || 0, hot: +a.volume_usd.m5 || 0, gecko: {t: Date.now(), traders5: m.unique_traders || 0, sellers5: m.sellers || 0, buyers5: m.buyers || 0, traders60: h.unique_traders || 0, sellers60: h.sellers || 0, swaps60: sum(h), volume5: +a.volume_usd.m5 || 0, volume60: +a.volume_usd.h1 || 0}};
}
const LISTS = ['trending_pools?duration=5m&page=1', 'trending_pools?duration=1h&page=1', 'dexes/pumpswap/pools?sort=h24_tx_count_desc&page=1', 'trending_pools?duration=5m&page=2'];
async function discover() {  // une demande toutes les 15 secondes : la liste des plus actifs, puis les chiffres de ceux qu'on suit
  for (let i = 0; ; i++) {
    const tracked = [...D.coins.values()].filter((c) => c.vaults), list = i % 2 && tracked.length;
    const d = await get(list ? `${GECKO}pools/multi/${tracked.slice(0, 30).map((c) => c.pool).join(',')}` : `${GECKO}${LISTS[(i >> 1) % 4]}&include=base_token`);
    for (const p of d?.data ?? []) {
      const x = readGecko(p); if (!x) continue;
      if (list) { const c = tracked.find((c) => c.pool === x.pool); if (c) Object.assign(c, {gecko: x.gecko, hot: x.hot}); continue; }
      meet(String(p.relationships.base_token.data.id).replace(/^solana_/, ''), x.pool, {sym: String(p.attributes.name).split(' / ')[0].slice(0, 20), born: Date.parse(p.attributes.pool_created_at), reserve: x.reserve, hot: x.hot, gecko: x.gecko});
    }
    if (!d) i--;
    await wait(d ? 15000 : 5000);
  }
}
async function names() {  // DexScreener : noms et logos, puis la caisse de ceux arrivés sur le marché ouvert il y a 12 minutes
  for (;;) {
    const list = [...D.coins.values()].filter((c) => !c.asked).sort((a, b) => rank(b) - rank(a)).slice(0, 30);
    if (list.length) {
      const d = await get(DEX + list.map((c) => c.mint).join(','));
      for (const x of Array.isArray(d) ? d : []) { const c = D.coins.get(x.baseToken?.address), img = String(x.info?.imageUrl ?? ''); if (c) Object.assign(c, {name: String(x.baseToken.name).slice(0, 60), sym: String(x.baseToken.symbol).slice(0, 20), img: img.startsWith('https://cdn.dexscreener.com/') ? img : ''}); }
      if (d) for (const c of list) c.asked = true;
    }
    const ripe = [...D.young].filter(([, t]) => Date.now() - t > 12 * MIN).slice(0, 30).map(([m]) => m), found = ripe.length ? await get(DEX + ripe.join(',')) : null;
    for (const x of Array.isArray(found) ? found : []) if (x.dexId === 'pumpswap' && x.quoteToken?.address === WSOL && !D.coins.has(x.baseToken?.address)) meet(x.baseToken.address, x.pairAddress, {sym: String(x.baseToken.symbol).slice(0, 20), born: x.pairCreatedAt, reserve: x.liquidity?.usd || 0, hot: x.volume?.m5 || 0});
    if (found) for (const m of ripe) D.young.delete(m);
    for (const [m, c] of D.coins) if (!c.vaults && Date.now() - c.seen > 30 * MIN) D.coins.delete(m);
    await wait(list.length || ripe.length ? 6000 : 2000);
  }
}
/** Le rapport RugCheck, ramené à ce que Fougue regarde. Les caisses et les coffres ne sont pas des porteurs. */
function readRug(d, c) {
  const supply = +d.token?.supply, known = d.knownAccounts ?? {}, real = (d.topHolders ?? []).filter((h) => h.owner !== c.pool && !['AMM', 'LOCKER'].includes(known[h.owner]?.type)).sort((a, b) => b.pct - a.pct);
  if (!(supply > 0) || !Array.isArray(d.topHolders)) return null;
  const market = (d.markets ?? []).find((m) => m.pubkey === c.pool) ?? (d.markets ?? []).find((m) => m.marketType === 'pump_fun_amm'), top10 = real.slice(0, 10).reduce((s, h) => s + (+h.pct || 0), 0);
  return {t: Date.now(), supply, creator: d.creator ?? '', devShare: 100 * (+d.creatorBalance || 0) / supply, devAccount: (d.topHolders.find((h) => h.owner === d.creator) ?? {}).address ?? '', top10, top10First: c.rug?.top10First ?? top10, holders: d.totalHolders ?? 0,
    locked: +market?.lp?.lpLockedPct || 0, mintable: !!(d.mintAuthority ?? d.token?.mintAuthority), freezable: !!(d.freezeAuthority ?? d.token?.freezeAuthority), tax: +d.transferFee?.pct || 0,
    linked: 100 * (d.insiderNetworks ?? []).reduce((s, n) => s + (+(n.currentHolding ?? n.tokenAmount) || 0), 0) / supply, badDev: (d.risks ?? []).some((r) => /creator history/i.test(r.name)), decimals: d.token?.decimals ?? 6};
}
async function inspect() {  // un memecoin à la fois, relu toutes les 5 minutes
  for (;;) {
    const c = [...D.coins.values()].filter((x) => x.vaults && !(Date.now() - (x.checked ?? 0) < (x.rug ? 5 * MIN : 15000))).sort((a, b) => (a.checked ?? 0) - (b.checked ?? 0))[0];
    if (c) { c.checked = Date.now(); const d = await get(`${RUG}${c.mint}/report`), r = d && readRug(d, c); if (r && c.vaults) { c.rug = r; rescale(c); if (r.devAccount && !c.dev) c.dev = {account: r.devAccount, amount: +d.creatorBalance || 0, sold: 0, supply: +d.token.supply}; } }
    await wait(1100);
  }
}
async function solPrice() { for (;;) { const d = await get('https://data-api.binance.vision/api/v3/ticker/price?symbol=SOLUSDT'); if (d?.price > 0) { D.sol = +d.price; D.solAt = Date.now(); } await wait(5000); } }
function births() {  // compte les créations sur pump.fun, et retient ceux qui arrivent sur le marché ouvert
  let ws; const again = () => setTimeout(births, 5000);
  try { ws = new WebSocket('wss://pumpportal.fun/api/data'); } catch { return again(); }
  ws.onopen = () => { for (const method of ['subscribeNewToken', 'subscribeMigration']) ws.send(JSON.stringify({method})); };
  ws.onclose = again;
  ws.onmessage = (m) => { let d; try { d = JSON.parse(m.data); } catch { return; } if (d.txType === 'create') D.births++; if (d.txType === 'migrate' && KEYLIKE.test(d.mint)) { D.young.set(d.mint, Date.now()); if (D.young.size > 400) D.young.delete(D.young.keys().next().value); } };
}

// --- Suivre les prix sur la blockchain --------------------------------------------------------------
function rank(c) {
  const mine = D.keep().includes(c.mint) ? 1e12 : 0;
  if (!mine && (Date.now() < c.notBefore || Date.now() - c.born > 48 * HOUR || (!c.vaults && (c.reserve ?? 0) < 12000))) return -1;
  // Né sur pump.fun (adresse en « pump ») : caisse verrouillée 11 fois sur 13, contre 0 sur 3 pour les autres (mesuré le 28/12/2026).
  return mine + (c.hot ?? 0) * (c.vaults ? 2 : 1) * (c.mint.endsWith('pump') ? 5 : 1) + (c.vaults && Date.now() - c.chosen < 8 * MIN ? 1e9 : 0);
}
async function choose() {
  for (;;) {
    const best = [...D.coins.values()].filter((c) => rank(c) >= 0).sort((a, b) => rank(b) - rank(a)).slice(0, TRACK);
    for (const c of D.coins.values()) if (c.vaults && !best.includes(c)) drop(c);
    const fresh = best.filter((c) => !c.vaults && !(Date.now() < c.notBefore)).slice(0, 10);
    if (fresh.length) await open(fresh);
    for (const c of D.coins.values()) if (c.vaults && Date.now() - (c.asked2 ?? c.chosen) > 25000) {  // abonnement jamais confirmé : on redemande, puis on laisse la place
      c.asked2 = Date.now(); c.turns = c.live ? 0 : (c.turns ?? 0) + 1;
      if (c.turns > 4 && !D.keep().includes(c.mint)) { D.rest(c, 5 * MIN); c.turns = 0; continue; }
      if (D.ws?.readyState === 1) for (const side of ['B', 'Q']) if (!c.subs[side]) queue.push({c, side, tries: 0});
    }
    await sync([...D.coins.values()].filter((c) => c.vaults));
    await wait(D.live() && [...D.coins.values()].every((c) => !c.vaults || (c.subs.B && c.subs.Q)) ? 8000 : 2500);  // relire plus souvent tant qu'un abonnement manque
  }
}
/** Lit où sont les deux caisses (jetons et SOL) de chaque memecoin, dans son compte PumpSwap. */
async function open(list) {
  const d = await rpc('getMultipleAccounts', [list.map((c) => c.pool), {encoding: 'base64'}]);
  list.forEach((c, i) => {
    const a = d?.result?.value?.[i], u = a && bytes(a.data[0]), at = (n) => base58(u.slice(n, n + 32));
    if (!u || a.owner !== PAMM || ![at(43), at(75)].includes(WSOL) || ![at(43), at(75)].includes(c.mint)) { c.notBefore = Date.now() + (d ? 10 * MIN : 20000); return; }
    const flip = at(43) === WSOL; c.vaults = {B: at(flip ? 171 : 139), Q: at(flip ? 139 : 171)}; c.chosen = Date.now(); c.subs = {}; listen(c);
  });
}
/** Relit toutes les caisses suivies, par simple demande : point de départ, puis secours quand le relais perd un message ou se coupe. */
async function sync(list) {
  const makers = list.filter((c) => c.dev), seen = makers.length ? await rpc('getMultipleAccounts', [makers.slice(0, 10).map((c) => c.dev.account), {encoding: 'base64', commitment: 'processed'}]) : null;
  seen?.result?.value?.forEach((a, i) => { const c = makers[i], d = c.dev; if (!d) return; const raw = a ? amount(a.data[0]) : 0; if (raw < d.amount) { d.sold += d.amount - raw; d.t = Date.now(); } d.amount = raw; if (c.rug) c.rug.devShare = 100 * raw / d.supply; });
  for (let i = 0; i < list.length; i += 5) {
    const part = list.slice(i, i + 5).filter((c) => c.vaults), read = () => rpc('getMultipleAccounts', [part.flatMap((c) => [c.vaults.B, c.vaults.Q]), {encoding: 'base64', commitment: 'processed'}]), d = await read() ?? (await wait(800), part.every((c) => c.vaults) ? await read() : null), slot = d?.result?.context?.slot ?? 0;
    part.forEach((c, k) => { const [b, q] = [d?.result?.value?.[2 * k], d?.result?.value?.[2 * k + 1]]; if (b && q && c.vaults && slot >= Math.max(c.slot.B, c.slot.Q)) settle(c, amount(b.data[0]), amount(q.data[0]), slot); });
    await wait(250);
  }
}
/** Nombre de décimales du jeton : 6 presque toujours, confirmé par RugCheck. */
function rescale(c) { const unit = 10 ** (c.rug?.decimals ?? c.dec); if (c.unit && c.unit !== unit) { c.B *= c.unit / unit; for (const x of c.tape) x.p *= unit / c.unit; } return c.unit = unit; }
function settle(c, B, Q, slot, exact) {
  const unit = rescale(c);
  const b = B / unit, q = Q / 1e9, now = Date.now(), dB = b - c.B, dQ = q - c.Q, first = !(c.B > 0), price = q / b;
  c.slot = {B: slot, Q: slot}; c.got = {B: 0, Q: 0}; c.next = {}; clearTimeout(c.timer); c.synced = now;
  if (!(b > 0) || (!dB && !dQ)) return;
  c.B = b; c.Q = q; if (first) { c.tape = [{t: now, p: price, q: 0}]; return; }
  if (Math.abs(dQ) < 1e-4) return;
  const swap = (dQ > 0) !== (dB > 0);  // achat ou vente ; sinon quelqu'un remplit ou vide la caisse
  c.tape.push({t: now, p: price, q: swap ? dQ : 0, n: swap ? Math.abs(dB) : 0});
  if (swap) { D.swaps++; c.last = {t: now, q: dQ}; const share = c.rug ? 100 * Math.abs(dB) * unit / c.rug.supply : 0; if (exact && share >= 0.5) c.big = {t: now, buy: dQ > 0, share}; D.onChange(c, dQ); }
  if (c.tape.length > 2000 || c.tape[0].t < now - 40 * MIN) c.tape = c.tape.filter((x) => x.t > now - 30 * MIN).slice(-1600);
}
/** Les deux caisses changent ensemble, mais arrivent en deux messages : on attend la paire. */
function change(c, side, raw, slot) {
  if (slot < c.slot[side]) return;
  c.next[side] = raw; c.got[side]++; c.slot[side] = slot; clearTimeout(c.timer);
  const done = () => settle(c, c.next.B ?? Math.round(c.B * c.unit), c.next.Q ?? Math.round(c.Q * 1e9), Math.max(c.slot.B, c.slot.Q), true);
  if (c.got.B === c.got.Q && c.B > 0) done(); else c.timer = setTimeout(done, 400);
}
const asked = new Map(), subs = new Map(), queue = [];
function connect() {
  let ws; asked.clear(); subs.clear(); queue.length = 0; const given = new Map();
  try { ws = D.ws = new WebSocket(RPC.replace('https', 'wss')); } catch { return setTimeout(connect, 5000); }
  D.slotAt = 0; D.since = Date.now();
  const pulse = () => ws.readyState === 1 && ws.send(JSON.stringify({jsonrpc: '2.0', id: 1, method: 'slotSubscribe'}));
  ws.onopen = () => { pulse(); for (const c of D.coins.values()) if (c.vaults) { c.subs = {}; listen(c); } };
  ws.onclose = () => { if (D.ws !== ws) return; for (const c of D.coins.values()) c.subs = {}; D.retry = Math.min(6, D.retry + 1); setTimeout(connect, 1000 * 2 ** (D.retry - 1)); };
  ws.onmessage = (m) => {
    if (D.ws !== ws) return;
    const d = JSON.parse(m.data);
    if (d.method === 'slotNotification') { D.slotAt = Date.now(); D.retry = 0; return; }  // en direct seulement quand le relais bat vraiment
    if (d.method === 'accountNotification') { const s = subs.get(d.params.subscription), v = d.params.result; if (s?.c.vaults) change(s.c, s.side, amount(v.value.data[0]), v.context.slot); return; }
    if (d.error && d.id === 1) return void setTimeout(pulse, 1000);
    if (d.error && given.has(d.id)) {  // le relais lâche parfois un abonnement déjà accepté : on le redemande
      const a = given.get(d.id); given.delete(d.id); D.refused++; if (a.c.vaults && a.c.subs[a.side] === a.sub) { subs.delete(a.sub); queue.push({c: a.c, side: a.side, tries: 0}); } return;
    }
    const a = asked.get(d.id); if (!a) return; asked.delete(d.id);
    if (d.error) { D.refused++; if (a.c.vaults && a.tries < 6) setTimeout(() => a.c.vaults && queue.push({...a, tries: a.tries + 1}), 2500); return; }
    if (!a.c.vaults) return queue.push({stop: d.result});
    subs.set(d.result, a); a.c.subs[a.side] = a.sub = d.result; given.set(d.id, a);
  };
}
function listen(c) { for (const side of ['B', 'Q']) queue.push({c, side, tries: 0}); }
/** Un prix est sûr si les deux abonnements vivent, ou si la caisse vient d'être relue. L'observation ne repart de zéro qu'après un vrai trou. */
function watch() { const now = Date.now(), up = D.live(); for (const c of D.coins.values()) if (c.vaults) { const ok = c.B > 0 && (!!(up && c.subs.B && c.subs.Q) || now - c.synced < 14000); if (ok !== c.live) { c.live = ok; c.from = ok ? now : 0; } } }
function drop(c) { for (const id of Object.values(c.subs ?? {})) { subs.delete(id); queue.push({stop: id}); } c.subs = {}; c.live = false; c.from = c.synced = 0; c.vaults = null; c.B = c.Q = 0; c.tape = []; c.slot = {B: 0, Q: 0}; c.rug = c.dev = c.score = c.big = c.out = null; c.checked = 0; c.seen = Date.now(); }
/** Laisse la place à un autre pendant `ms`. */
D.rest = (c, ms) => { drop(c); c.notBefore = Date.now() + ms; };
let nextId = 10;
function beat() {  // une demande toutes les 130 ms : au-delà, le relais refuse
  if (D.ws?.readyState !== 1 || !queue.length) return;
  const q = queue.shift(); if (!q.stop && !q.c.vaults) return;
  const id = ++nextId, account = q.c?.vaults?.[q.side]; if (!q.stop) asked.set(id, q);
  D.ws.send(JSON.stringify(q.stop ? {jsonrpc: '2.0', id, method: 'accountUnsubscribe', params: [q.stop]} : {jsonrpc: '2.0', id, method: 'accountSubscribe', params: [account, {encoding: 'base64', commitment: 'processed'}]}));
}
/** Combien de memecoins attendent une place ? */
D.waiting = () => [...D.coins.values()].filter((c) => !c.vaults && rank(c) >= 0).length;
D.live = () => D.ws?.readyState === 1 && Date.now() - D.slotAt < 10000;
D.candles = async (pool) => { for (let i = 0; i < 12; i++) { const d = await get(`${GECKO}pools/${pool}/ohlcv/minute?aggregate=1&limit=1000&currency=token`), rows = d?.data?.attributes?.ohlcv_list; if (rows) return rows.map(([t, o, h, l, c]) => [t * 1000, o, h, l, c]).sort((a, b) => a[0] - b[0]); await wait(5000); } return []; };
D.start = () => { solPrice(); births(); connect(); discover(); names(); inspect(); setTimeout(choose, 1500); setInterval(beat, 130); setInterval(watch, 500); setInterval(() => { if (D.ws?.readyState === 1 && Date.now() - Math.max(D.slotAt, D.since) > 15000) D.ws.close(); }, 3000); };
Object.assign(D, {meet, settle, change, drop, rank, readRug, readGecko});
root.Direct = D;
})(window);
