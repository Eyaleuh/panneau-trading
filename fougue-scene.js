/* Fougue, dessinée en direct : une pousse de fougère originale. Chaque bras se déroule vers un memecoin analysé, l'attrape quand il est
 * acheté, puis s'enroule à la vente. Le relief derrière elle est la courbe du solde. Canvas 2D, sans image ni bibliothèque.
 * Sur un appareil lent, le dessin s'allège tout seul : ombres plus simples, puis moins de détails. Quand aucun bras ne se déplace, 30 images
 * par seconde suffisent : la page est faite pour rester ouverte, il faut ménager la batterie. */
(function (root) {
'use strict';
const TAU = Math.PI * 2, mix = (a, b, k) => a + (b - a) * k, clamp = (x) => Math.max(0, Math.min(1, x)), ease = (k) => k * k * (3 - 2 * k);
const GREEN = {deep: '#0a2119', base: '#123527', lift: '#1f5540', glow: '#7fd1a8'}, GAIN = '#00a651', LOSS = '#d92d20', BLUE = '#2e6be6', INK = '#14211b';
// Où vont les bras : angle de départ sur le corps, place du jeton (largeur, et hauteur dans l'espace libre), place au repos près du corps.
// Les premiers servent en premier.
const SLOTS = [[-1.02, 0.69, 0.13, 92, -98], [-2.05, 0.31, 0.11, -92, -98], [-0.42, 0.88, 0.40, 132, -18], [-2.72, 0.12, 0.40, -132, -18], [-1.55, 0.50, 0, 26, -150], [-0.72, 0.775, 0.60, 120, -58], [-2.42, 0.225, 0.60, -120, -58], [-0.05, 0.90, 0.80, 122, 40], [3.19, 0.10, 0.80, -122, 40], [-1.28, 0.595, 0.34, 58, -126], [-1.84, 0.40, 0.34, -58, -126], [0.2, 0.79, 1, 112, 60]];

/** Trait qui s'affine, du corps vers le bout. */
function limb(g, pts, w0, w1, color, shift = 0) {
  const L = [], R = [], n = pts.length;
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / d, ny = (b[0] - a[0]) / d;
    const w = mix(w0, w1, Math.pow(i / (n - 1), 0.72)) / 2, sx = shift * w * -0.42, sy = shift * w * -0.55;
    L.push([pts[i][0] + nx * w + sx, pts[i][1] + ny * w + sy]); R.push([pts[i][0] - nx * w + sx, pts[i][1] - ny * w + sy]);
  }
  g.beginPath(); L.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); for (let i = n - 1; i >= 0; i--) g.lineTo(R[i][0], R[i][1]); g.closePath(); g.fillStyle = color; g.fill();
  const e = pts[n - 1]; g.beginPath(); g.arc(e[0] + shift * w1 * -0.2, e[1] + shift * w1 * -0.27, w1 / 2, 0, TAU); g.fill();
}
/** Chemin d'un bras : du corps jusqu'à un cercle qu'il enlace (le jeton), ou sur lequel il s'enroule (au repos). */
function reach(from, dir, hand, r, turns, shrink, side, sway) {
  const u = Math.atan2(from[1] - hand[1], from[0] - hand[0]), a0 = u + side, start = [hand[0] + Math.cos(a0) * r, hand[1] + Math.sin(a0) * r];
  const t = [-Math.sin(a0) * side, Math.cos(a0) * side], len = Math.hypot(start[0] - from[0], start[1] - from[1]);
  const c1 = [from[0] + Math.cos(dir) * len * 0.46 + sway, from[1] + Math.sin(dir) * len * 0.46], c2 = [start[0] - t[0] * len * 0.36 + sway * 0.5, start[1] - t[1] * len * 0.36], pts = [];
  for (let i = 0; i <= 34; i++) { const k = i / 34, q = 1 - k; pts.push([q ** 3 * from[0] + 3 * q * q * k * c1[0] + 3 * q * k * k * c2[0] + k ** 3 * start[0], q ** 3 * from[1] + 3 * q * q * k * c1[1] + 3 * q * k * k * c2[1] + k ** 3 * start[1]]); }
  const m = Math.max(10, Math.round(26 * turns));
  for (let i = 1; i <= m; i++) { const k = i / m, a = a0 + side * turns * TAU * k, rr = r * (1 - shrink * k); pts.push([hand[0] + Math.cos(a) * rr, hand[1] + Math.sin(a) * rr]); }
  return pts;
}
/** Folioles : elles s'ouvrent quand le bras se déroule. */
function leaves(g, pts, open, k, t) {
  if (open < 0.05) return;
  for (let i = 11; i < 32; i += 3) for (const s of [-1, 1]) {
    const [x, y] = pts[i], a = pts[i - 1], b = pts[i + 1], dir = Math.atan2(b[1] - a[1], b[0] - a[0]), size = (15 - Math.abs(i - 20) * 0.55) * k * open, w = mix(20, 9, i / 34) * k * 0.4;
    g.save(); g.translate(x + Math.cos(dir + s * Math.PI / 2) * w, y + Math.sin(dir + s * Math.PI / 2) * w); g.rotate(dir + s * (0.95 + Math.sin(t * 1.4 + i) * 0.07));
    g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(size * 0.5, -size * 0.36, size, 0); g.quadraticCurveTo(size * 0.5, size * 0.36, 0, 0); g.fillStyle = s < 0 ? '#246049' : '#17412f'; g.fill(); g.restore();
  }
}
function drawArm(g, arm, body, t, k, level) {
  const e = ease(clamp(arm.out)), from = [body.x + Math.cos(arm.at) * body.w * 0.62, body.y + Math.sin(arm.at) * body.h * 0.55];
  const hand = arm.hand = [mix(arm.rest[0], arm.to[0], e), mix(arm.rest[1], arm.to[1], e) - Math.sin(Math.PI * e) * 26 * k], sway = Math.sin(t * 1.1 + arm.at * 5) * 9 * k;
  const pts = reach(from, arm.at + Math.sin(t * 0.8 + arm.at) * 0.05, hand, mix(15 * k, arm.r + 5 * k, e), mix(1.75, 0.66, e), mix(0.86, 0.06, e), arm.side, sway), w = mix(25, 23, e) * k;
  if (level) { g.save(); g.translate(0, 7 * k); limb(g, pts, w * 1.12, 8.5 * k, 'rgba(16,60,70,.13)'); g.restore(); limb(g, pts, w, 7.5 * k, GREEN.deep); }
  else { g.save(); g.shadowColor = 'rgba(16,60,70,.28)'; g.shadowBlur = 12 * k; g.shadowOffsetY = 8 * k; limb(g, pts, w, 7.5 * k, GREEN.deep); g.restore(); }
  limb(g, pts, w * 0.86, 6 * k, GREEN.base, 0.5); limb(g, pts, w * 0.42, 2.6 * k, GREEN.lift, 1); if (level < 2) { g.globalAlpha = 0.34; limb(g, pts, w * 0.13, k, GREEN.glow, 2.6); g.globalAlpha = 1; }
  leaves(g, pts, e, k, t + arm.at);
}
const pictures = new Map();
function picture(url) {
  if (!url) return null;
  if (!pictures.has(url)) { const i = new Image(); i.referrerPolicy = 'no-referrer'; i.src = url; pictures.set(url, i); if (pictures.size > 200) pictures.delete(pictures.keys().next().value); }
  const i = pictures.get(url); return i.complete && i.naturalWidth ? i : null;
}
const gainText = (x) => `${x >= 0 ? '+' : '−'}${Math.abs(100 * x).toFixed(1).replace('.', ',')} %`;
function drawToken(g, a, t, k, level) {
  const held = a.kind === 'held', show = clamp(held ? a.out * 1.6 : a.seen), x = held ? a.hand[0] : a.to[0], y = held ? a.hand[1] : a.to[1] + Math.sin(t * 0.9 + a.at * 3) * 4 * k, r = a.r, gain = a.item.gain ?? 0, tone = gain >= 0 ? GAIN : LOSS;
  a.box = null; if (show < 0.02) return; a.box = [x, y, r]; g.save(); g.globalAlpha = show;
  g.save(); if (!level) { g.shadowColor = 'rgba(16,60,70,.30)'; g.shadowBlur = 14 * k; g.shadowOffsetY = 6 * k; } g.beginPath(); g.arc(x, y, r, 0, TAU); g.fillStyle = '#fffdf8'; g.fill(); g.restore();
  const img = picture(a.item.img); if (img) { g.save(); g.beginPath(); g.arc(x, y, r - 5 * k, 0, TAU); g.clip(); g.drawImage(img, x - r, y - r, 2 * r, 2 * r); g.restore(); }
  else { g.fillStyle = INK; g.textAlign = 'center'; g.textBaseline = 'middle'; const name = [...String(a.item.sym)].slice(0, a.item.whole ? 6 : 3); g.font = `800 ${[13, 13, 13, 13, 11.5, 9.6, 8.4][name.length] * k}px "Bricolage Grotesque",sans-serif`; g.fillText(name.join(''), x, y + 0.5 * k); }
  g.lineWidth = 3.4 * k; g.lineCap = 'round'; g.beginPath(); g.arc(x, y, r - 2 * k, 0, TAU); g.strokeStyle = held ? tone : '#d5e2e6'; g.stroke();
  if (!held && a.item.score > 0) { g.beginPath(); g.arc(x, y, r - 2 * k, -Math.PI / 2, -Math.PI / 2 + TAU * a.item.score / 100); g.strokeStyle = BLUE; g.lineWidth = 5 * k; g.stroke(); }
  const text = held ? gainText(gain) : a.item.text ?? (a.item.score === null || a.item.score === undefined ? 'analyse…' : `score ${a.item.score}`); if (!text) return g.restore(); g.font = `500 ${13 * k}px "DM Mono",monospace`; g.textAlign = 'center'; g.textBaseline = 'middle';
  const w = g.measureText(text).width + 18 * k, py = y - r - 21 * k; g.beginPath(); g.roundRect(x - w / 2, py - 11.5 * k, w, 23 * k, 11.5 * k); g.fillStyle = held ? (gain >= 0 ? '#00813f' : LOSS) : '#fffdf8'; g.fill(); g.fillStyle = held ? '#fff' : '#1f55c4'; g.fillText(text, x, py + 0.5 * k); g.restore();
}
const glow = (g, x, y, rx, ry, color) => { g.save(); g.translate(x, y); g.scale(1, ry / rx); const s = g.createRadialGradient(0, 0, 0, 0, 0, rx); s.addColorStop(0, color); s.addColorStop(1, color.replace(/[\d.]+\)$/, '0)')); g.fillStyle = s; g.beginPath(); g.arc(0, 0, rx, 0, TAU); g.fill(); g.restore(); };
function drawBody(g, b, t, k, mood, gaze) {
  const breathe = 1 + Math.sin(t * (mood === 'alerte' ? 3.2 : 1.5)) * 0.012, w = b.w * (2 - breathe), h = b.h * breathe, x = b.x, y = b.y;
  glow(g, x, y + h * 0.94, w * 1.35, 22 * k, 'rgba(13,58,69,.38)');
  for (const [dx, tilt, s] of [[-0.30, -0.42, 0.86], [0.06, 0.02, 1.12], [0.36, 0.46, 0.8]]) {  // trois petites crosses sur la tête
    const from = [x + dx * w * 0.8, y - h * 0.86], hand = [from[0] + Math.sin(tilt + Math.sin(t * 1.3 + dx * 9) * 0.06) * 34 * k * s, from[1] - 34 * k * s], pts = reach(from, -Math.PI / 2 + tilt * 0.4, hand, 11 * k * s, 1.45, 0.86, dx < 0 ? -1 : 1, 0);
    limb(g, pts, 11 * k * s, 3.6 * k, GREEN.base); limb(g, pts, 5 * k * s, 1.4 * k, GREEN.lift, 0.9);
  }
  const shape = () => { g.beginPath(); g.moveTo(x, y - h); g.bezierCurveTo(x + w * 0.74, y - h, x + w * 1.04, y - h * 0.12, x + w, y + h * 0.42); g.bezierCurveTo(x + w * 0.95, y + h * 0.9, x + w * 0.5, y + h, x, y + h); g.bezierCurveTo(x - w * 0.5, y + h, x - w * 0.95, y + h * 0.9, x - w, y + h * 0.42); g.bezierCurveTo(x - w * 1.04, y - h * 0.12, x - w * 0.74, y - h, x, y - h); g.closePath(); };
  const skin = g.createRadialGradient(x - w * 0.36, y - h * 0.5, h * 0.06, x, y + h * 0.1, h * 1.25); skin.addColorStop(0, '#2f7257'); skin.addColorStop(0.32, '#1a4a37'); skin.addColorStop(0.72, GREEN.base); skin.addColorStop(1, GREEN.deep); shape(); g.fillStyle = skin; g.fill();
  g.save(); shape(); g.clip(); const rim = g.createLinearGradient(x + w * 0.62, 0, x + w * 1.04, 0); rim.addColorStop(0, 'rgba(170,222,240,0)'); rim.addColorStop(1, mood === 'alerte' ? 'rgba(224,80,60,.55)' : 'rgba(170,222,240,.26)'); g.fillStyle = rim; g.fillRect(x, y - h, w * 1.1, h * 2); glow(g, x - w * 0.4, y - h * 0.52, w * 0.32, h * 0.2, 'rgba(191,240,214,.55)'); g.restore();
  const blink = (t % 4.6) < 0.13 ? 0.12 : mood === 'calme' ? 0.62 : mood === 'alerte' ? 1.14 : 1, ga = Math.atan2(gaze[1] - (y - h * 0.1), gaze[0] - x);
  for (const s of [-1, 1]) {
    g.save(); g.translate(x + s * w * 0.36, y - h * 0.08); g.scale(1, blink); g.beginPath(); g.ellipse(0, 0, w * 0.2, h * 0.215, 0, 0, TAU); g.fillStyle = '#fdfcf4'; g.fill(); g.clip();
    g.beginPath(); g.arc(Math.cos(ga) * w * 0.075, Math.sin(ga) * h * 0.075, w * 0.118, 0, TAU); g.fillStyle = '#081510'; g.fill(); g.beginPath(); g.arc(Math.cos(ga) * w * 0.075 - w * 0.04, Math.sin(ga) * h * 0.075 - h * 0.05, w * 0.036, 0, TAU); g.fillStyle = '#fff'; g.fill(); g.restore();
  }
  const my = y + h * 0.33; g.beginPath(); g.lineWidth = 3.2 * k; g.lineCap = 'round'; g.strokeStyle = '#a9e3c6'; g.moveTo(x - w * 0.15, my); g.quadraticCurveTo(x, my + (mood === 'alerte' ? -9 : 12) * k, x + w * 0.15, my); g.stroke();
}
/** Le relief : solde minute par minute. L'échelle couvre au moins 1 % du capital, pour qu'un petit mouvement reste petit. Renvoie les points. */
function drawLand(g, W, H, k, pts, capital) {
  let lo = Math.min(capital, ...pts.map((p) => p[1])), hi = Math.max(capital, ...pts.map((p) => p[1])); const room = capital * 0.01 - (hi - lo); if (room > 0) { lo -= room / 2; hi += room / 2; }
  const n = pts.length - 1, X = (i) => i / n * W, Y = (x) => H * 0.71 - (x - lo) / (hi - lo) * H * 0.20, ridge = (lag, dy) => { g.beginPath(); g.moveTo(0, H); pts.forEach((_, i) => g.lineTo(X(i), Y(pts[Math.max(0, i - lag)][1]) + dy)); g.lineTo(W, H); g.closePath(); };
  const sky = g.createLinearGradient(0, 0, 0, H), land = g.createLinearGradient(0, H * 0.48, 0, H); sky.addColorStop(0, '#e6f3f7'); sky.addColorStop(0.62, '#cbe4ed'); sky.addColorStop(1, '#a9cfdd'); land.addColorStop(0, '#8fc0d2'); land.addColorStop(1, '#6ba6bb');
  g.fillStyle = sky; g.fillRect(0, 0, W, H); ridge(Math.round(n / 4), -H * 0.07); g.fillStyle = 'rgba(255,255,255,.34)'; g.fill(); ridge(0, 0); g.fillStyle = land; g.fill();
  g.setLineDash([4, 5]); g.lineWidth = 1.4; g.strokeStyle = 'rgba(12,43,51,.45)'; g.beginPath(); g.moveTo(0, Y(capital)); g.lineTo(W, Y(capital)); g.stroke(); g.setLineDash([]); g.fillStyle = '#0c2b33'; g.font = '500 12.5px "DM Mono",monospace'; g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.fillText('départ', 10, Y(capital) + 16);
  const dots = pts.map((p, i) => [X(i), Y(p[1]), p]); g.lineWidth = 3 * Math.max(k, 0.7); g.lineJoin = 'round'; g.strokeStyle = '#fbfdfd'; g.beginPath(); dots.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.stroke();
  for (const [r, c] of [[7, '#fbfdfd'], [4.2, pts[n][1] >= capital ? GAIN : LOSS]]) { g.beginPath(); g.arc(W - 8, dots[n][1], r, 0, TAU); g.fillStyle = c; g.fill(); }
  return dots;
}

const POP = 2600;
function drawPop(g, p, ms, k, still) {
  const u = clamp((ms - p.t0) / POP), y = p.y + (p.tone ? -34 * (still ? 0.5 : ease(u)) : 48) * k; g.save(); g.globalAlpha = clamp(u * 12) * clamp((1 - u) * 4); g.font = `800 ${19 * k}px "Bricolage Grotesque",sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  const w = g.measureText(p.text).width + 26 * k; g.beginPath(); g.roundRect(p.x - w / 2, y - 18 * k, w, 36 * k, 18 * k); g.fillStyle = {up: '#00813f', down: LOSS}[p.tone] ?? INK; g.fill(); g.fillStyle = '#fff'; g.fillText(p.text, p.x, y + 0.5 * k); g.restore();
}

/** `model` est lu à chaque image : {mood, curve: [[t, solde]], capital, holds: [{key, sym, img, gain}], scans: [{key, sym, img, score}]}.
 * `clear()` : bas des textes de la scène, en pixels. `onPick(key)` : jeton touché. `onRead(x, y, quoi)` : ce qu'il y a sous la souris, ou rien.
 * Pour une autre page : `land` dessine un autre relief ; `right()` laisse de la place à droite ; `scale(largeur)` règle la taille de la créature ; `floor()` : ce sur quoi
 * elle est posée, en pixels ; `scouts` : le nombre de bras qui peuvent viser ; `spots` : la place de chaque
 * jeton, [largeur de 0 à 1, rangée, tour de service], au lieu de celles de SLOTS. */
function mount(canvas, model, {clear = () => 0, onPick = () => {}, onRead = () => {}, land = drawLand, right = () => 0, scale = (w) => Math.min(1, w / 700), floor = () => 0, scouts = SLOTS.length, spots = null} = {}) {
  const g = canvas.getContext('2d'), back = document.createElement('canvas'), quiet = matchMedia('(prefers-reduced-motion:reduce)'), arms = SLOTS.map(([at, x, v, rx, ry], i) => ({at, spot: [x, v], home: [rx, ry], order: i, side: Math.cos(at) >= 0 ? 1 : -1, kind: 'rest', item: null, out: 0, seen: 0, box: null}));
  let W = 0, H = 0, k = 1, body, dots = [], shown = true, was = 0, drawn = 0, avg = 16, count = 0; if (spots) arms.sort((a, b) => spots[a.order][2] - spots[b.order][2]); const pops = [], it = {arms, pops, level: 0, frames: 0, cost: 0, land: '', size: '', moving: true};
  /** Place les bras sous les textes. Ne refait la toile que si sa taille change. */
  function fit() {
    const r = canvas.getBoundingClientRect(), d = Math.min([2, 1.5, 1][it.level], devicePixelRatio || 1), size = `${r.width}x${r.height}x${d}`; if (!r.width) { W = 0; return; }
    if (it.size !== size) { it.size = size; it.land = ''; W = r.width; H = r.height; for (const c of [canvas, back]) { c.width = Math.round(W * d); c.height = Math.round(H * d); c.getContext('2d').setTransform(d, 0, 0, d, 0, 0); } }
    const room = W - right(); const base = floor(); k = base ? Math.min(scale(room), (base - clear() - 4) / 349) : scale(room); body = {x: room * 0.5, y: base ? base - 88 * k : H * 0.80, w: 70 * k, h: 84 * k}; const top = base ? clear() + 64 * Math.max(k, 0.88) + 4 : Math.max(0.33 * H, clear() + 58), low = base ? base - 30 : 0.84 * H;
    for (const a of arms) { a.to = spots ? [spots[a.order][0] * room, top + spots[a.order][1] * 86 * Math.max(k, 0.88)] : [a.spot[0] * room, top + a.spot[1] * (low - top)]; a.rest = [body.x + a.home[0] * k, body.y + a.home[1] * k]; }
  }
  /** Chaque jeton garde son bras tant qu'il est là. Une position prend la place d'une analyse s'il le faut. */
  function assign(dt) {
    it.moving = false;
    const want = new Map([...model.scans.map((x) => [x.key, ['scan', x]]), ...model.holds.map((x) => [x.key, ['held', x]])]);
    for (const a of arms) if (a.item) { const w = want.get(a.item.key); if (w) { [a.kind, a.item] = w; a.leaving = false; want.delete(a.item.key); } else a.leaving = true; }
    for (const [kind, item] of [...want.values()].sort((x, y) => (y[0] === 'held') - (x[0] === 'held'))) { const a = arms.find((x) => !x.item && (kind === 'held' || arms.indexOf(x) < scouts)) ?? (kind === 'held' ? arms.find((x) => x.kind === 'scan') : null); if (a) Object.assign(a, {item, kind, leaving: false, seen: 0}); }
    for (const a of arms) {
      const goal = a.item && !a.leaving ? (a.kind === 'held' ? 1 : 0.55) : 0, step = quiet.matches ? 1 : 1 - Math.exp(-dt * (goal > a.out ? 2.4 : 3)); if (Math.abs(goal - a.out) > 0.01) it.moving = true; a.out += (goal - a.out) * step; a.seen += ((a.item && !a.leaving ? 1 : 0) - a.seen) * step; a.r = (a.kind === 'held' ? 27 : 23) * Math.max(k, 0.74);
      if (a.leaving && a.out < 0.03) Object.assign(a, {item: null, kind: 'rest', leaving: false, box: null});
    }
  }
  function draw(ms) {
    const t = quiet.matches ? 0.6 : ms / 1000, pts = model.curve, key = `${pts.length}|${pts.at(-1)[1].toFixed(2)}|${pts[0][0]}`; assign(Math.min(0.1, (ms - drawn) / 1000)); drawn = ms;
    if (it.land !== key) { it.land = key; dots = land(back.getContext('2d'), W, H, k, pts, model.capital, W - right()); }  // le relief ne change que quand le solde change
    g.drawImage(back, 0, 0, W, H); const big = Math.max(k, 0.88);
    // Au repos, sept bras suffisent.
    const seen = arms.filter((a) => a.item || a.out > 0.02 || a.order < 5 || a.order === 7 || a.order === 8); for (const a of seen) drawArm(g, a, body, t, k, it.level); for (const a of seen) if (a.item) drawToken(g, a, t, big, it.level);
    const look = arms.filter((a) => a.item).sort((x, y) => (y.kind === 'held') - (x.kind === 'held') || y.seen - x.seen)[0]; drawBody(g, body, t, k, model.mood, look ? look.to : [W * (0.5 + 0.3 * Math.sin(t * 0.4)), H * 0.3]);
    for (const p of pops) drawPop(g, p, ms, big, quiet.matches); while (pops.length && ms - pops[0].t0 > POP) pops.shift();
  }
  /** Un mot qui s'envole du jeton `key` : « acheté », ou un gain. À appeler avant que le jeton disparaisse. */
  it.pop = (key, text, tone) => { const a = arms.find((x) => x.item?.key === key); if (!W) return; const [x, y] = a ? (a.kind === 'held' ? a.hand : a.to) : [body.x, body.y - body.h * 1.3]; pops.push({x, y, text, tone, t0: performance.now()}); it.moving = true; };
  function frame(ms) {
    requestAnimationFrame(frame); const gap = ms - was; was = ms;
    if (!W || !shown || document.hidden || (quiet.matches && ms - drawn < 1000) || ((it.level === 2 || !it.moving) && ms - drawn < 30)) return;
    if (gap < 250 && !quiet.matches) { avg += (gap - avg) * 0.03; if (++count > 45 && avg > 26 && it.level < 2) { it.level++; count = 0; avg = 16; fit(); } }
    const a = performance.now(); draw(ms); it.frames++; it.cost += performance.now() - a;
  }
  const under = (e) => { const r = canvas.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; return [x, y, arms.find((a) => a.item && a.box && Math.hypot(a.box[0] - x, a.box[1] - y) < a.box[2] + 12)]; };
  canvas.addEventListener('click', (e) => { const [, , a] = under(e); if (a) onPick(a.item.key); });
  canvas.addEventListener('pointermove', (e) => {
    const [x, y, a] = under(e); canvas.style.cursor = a ? 'pointer' : ''; if (a) return onRead(a.box[0], a.box[1] - a.box[2] - 34 * Math.max(k, 0.88), a.item);
    const d = dots.reduce((m, q) => Math.abs(q[0] - x) < Math.abs(m[0] - x) ? q : m, dots[0]); if (d && Math.abs(d[1] - y) < 34) onRead(d[0], d[1], d[2]); else onRead();
  });
  canvas.addEventListener('pointerleave', () => onRead());
  new ResizeObserver(fit).observe(canvas); new IntersectionObserver((e) => { shown = e.at(-1).isIntersecting; }).observe(canvas); document.fonts?.ready.then(() => { it.land = ''; }); fit(); requestAnimationFrame(frame); it.at = () => ({top: body.y - body.h * 1.3, bottom: body.y + body.h, tokens: arms.filter((x) => x.box).map((x) => x.box)}); return Object.assign(it, {fit});
}
root.Scene = {mount, SLOTS, gainText};
})(window);
