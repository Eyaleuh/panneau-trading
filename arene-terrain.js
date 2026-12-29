/* Le terrain de l'arène : un point par crypto, les zones de chasse, et les lignes des robots vers ce qu'ils tiennent. Ne décide de rien. */
(function (root) {
  'use strict';
  const { COLORS } = root.Robots, still = matchMedia('(prefers-reduced-motion: reduce)');
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x)), RANGE = { x: [-13, 24], y: [0.12, 70] };
  const across = (r) => Math.asinh(clamp(100 * r, ...RANGE.x)), up = (v) => Math.log10(clamp(v, ...RANGE.y));   // le centre est étiré : c'est là que sont presque toutes les cryptos
  const LEFT = across(RANGE.x[0] / 100), RIGHT = across(RANGE.x[1] / 100), LOW = up(RANGE.y[0]), HIGH = up(RANGE.y[1]);
  const ZONES = [['surfeur', 0.02, 0.24, 0.12, 70], ['fusee', 0.03, 0.15, 5, 70], ['radar', -0.015, 0.015, 10, 70], ['plongeur', -0.13, -0.05, 0.12, 70]];
  const CHALK = '230,239,233', GAIN = '79,227,154', LOSS = '255,138,122', MONO = '"DM Mono",ui-monospace,monospace', BIG = '"Bricolage Grotesque",system-ui,sans-serif';
  const tint = (hex, a) => `${hex}${Math.round(255 * a).toString(16).padStart(2, '0')}`;

  function mount(canvas, o) {
    const g = canvas.getContext('2d'), dots = new Map();
    let W = 0, H = 0, box = [0, 0, 1, 1], feet = {}, view = null, events = [], named = [], namedAt = 0, last = 0, pointer = null, on = false, sharp = 2, slow = 33, changed = 0;

    const px = (r) => box[0] + (across(r) - LEFT) / (RIGHT - LEFT) * (box[2] - box[0]), py = (v) => box[3] - (up(v) - LOW) / (HIGH - LOW) * (box[3] - box[1]);
    function measure() {
      const r = canvas.getBoundingClientRect(), k = Math.min(sharp, devicePixelRatio || 1);
      W = r.width; H = r.height; canvas.width = Math.round(W * k); canvas.height = Math.round(H * k); g.setTransform(k, 0, 0, k, 0, 0);
      box = o.box(r); feet = o.feet(r);
      for (const d of dots.values()) d.x = undefined;                       // pas de glissade après un changement de taille
    }

    /** Nouvelle position visée par chaque crypto. */
    function show(v) {
      view = v;
      for (const c in v.F) { const f = v.F[c], d = dots.get(c) ?? dots.set(c, { flash: 0 }).get(c); d.f = f; d.tx = px(f.r60); d.ty = py(Math.max(f.x15, f.x60)); d.r = f.quiet ? 1.5 : clamp(1.9 + (Math.log10(f.day) - 5.5) * 1.15, 1.9, 6); }
      for (const c of dots.keys()) if (!v.F[c]) dots.delete(c);
    }
    const tick = (c, rise) => { const d = dots.get(c); if (d && rise) { d.flash = 1; d.rise = rise > 0; } };
    const tell = (e) => { events.push({ ...e, at: performance.now() }); if (events.length > 12) events.shift(); };

    const curve = (id, d) => { const [fx, fy] = feet[id]; return [fx, fy, fx + (d.x - fx) * 0.22, fy + (d.y - fy) * 0.62, d.x, d.y]; };
    const along = ([a, b, c, d, e, f], t) => [(1 - t) ** 2 * a + 2 * (1 - t) * t * c + t * t * e, (1 - t) ** 2 * b + 2 * (1 - t) * t * d + t * t * f];
    const line = (q) => { g.beginPath(); g.moveTo(q[0], q[1]); g.quadraticCurveTo(q[2], q[3], q[4], q[5]); g.stroke(); };
    const text = (s, x, y, color, font, align = 'left') => { g.font = font; g.textAlign = align; g.fillStyle = color; g.fillText(s, x, y); };

    function ground() {
      const small = W < 700, f = `400 ${small ? 11 : 12.5}px ${MONO}`, name = `700 ${small ? 13 : 16}px ${BIG}`;
      g.lineWidth = 1;
      for (const v of small ? [1, 5, 10, 50] : [0.2, 1, 5, 10, 50]) { const y = Math.round(py(v)) + 0.5; g.strokeStyle = `rgba(${CHALK},${v === 1 ? 0.16 : 0.06})`; g.beginPath(); g.moveTo(box[0], y); g.lineTo(box[2], y); g.stroke(); text(`×${String(v).replace('.', ',')}`, box[0] - 7, y + 4, `rgba(${CHALK},.62)`, f, 'right'); }
      for (const r of W < 350 ? [-5, 0, 5] : small ? [-5, 0, 5, 15] : [-10, -5, -2, 0, 2, 5, 10, 20]) { const x = Math.round(px(r / 100)) + 0.5; g.strokeStyle = `rgba(${CHALK},${r === 0 ? 0.16 : 0.06})`; g.beginPath(); g.moveTo(x, box[1]); g.lineTo(x, box[3]); g.stroke(); text(`${r > 0 ? '+' : r < 0 ? '−' : ''}${Math.abs(r)} %`, x, box[3] + 16, `rgba(${CHALK},.62)`, f, 'center'); }
      for (const [id, a, b, c, d] of ZONES) {
        const x = px(a), y = py(d), w = px(b) - x, h = py(c) - y, dim = view?.pick && view.pick !== id, hot = view?.pick === id;
        g.fillStyle = tint(COLORS[id][0], dim ? 0.02 : hot ? 0.14 : id === 'surfeur' ? 0.045 : 0.075); g.strokeStyle = tint(COLORS[id][0], dim ? 0.15 : hot ? 0.95 : 0.5); g.lineWidth = hot ? 2 : 1.3; g.setLineDash([5, 6]);
        g.beginPath(); g.roundRect(x, y, w, h, 12); g.fill(); g.stroke(); g.setLineDash([]);
        const right = id === 'surfeur', low = right || (small && id === 'plongeur');       // sur un téléphone, « Plongeur » déborde de sa zone étroite : en bas, il ne touche personne
        text(o.names[id] + (right ? ' ▲' : ''), right ? x + w - 11 : x + 11, low ? y + h - 12 : y + (small ? 19 : 24), tint(COLORS[id][0], dim ? 0.3 : 1), name, right ? 'right' : 'left');
      }
    }

    /** Le marché : la moitié des cryptos est à sa gauche. Élève et Élève double attendent qu'il passe leur ligne. */
    function crowd() {
      const m = view?.market, small = W < 700, x = px(o.wait), mine = ['eleve', 'double'].includes(view?.pick), dim = view?.pick && !mine, hot = m?.now || mine, c = COLORS[view?.pick === 'double' ? 'double' : 'eleve'][0];
      g.strokeStyle = tint(c, dim ? 0.2 : hot ? 1 : 0.75); g.lineWidth = hot ? 2.4 : 1.4; g.setLineDash(m?.now ? [] : [5, 6]); g.beginPath(); g.moveTo(x, box[1] + (small ? 26 : 32)); g.lineTo(x, box[3]); g.stroke(); g.setLineDash([]);
      text(view?.pick !== 'double' ? o.names.eleve : small ? 'Double' : o.names.double, x, box[1] + (small ? 19 : 24), tint(c, dim ? 0.3 : 1), `700 ${small ? 13 : 16}px ${BIG}`, 'center');
      if (!m) return;
      const y = box[1], q = px(m.hour); g.strokeStyle = `rgba(${CHALK},.4)`; g.lineWidth = 1; g.beginPath(); g.moveTo(q, y); g.lineTo(q, box[3]); g.stroke();
      g.fillStyle = '#fff'; g.beginPath(); g.moveTo(q, y + 6); g.lineTo(q + 6, y - 3); g.lineTo(q - 6, y - 3); g.closePath(); g.fill(); text('marché', q, y - 8, '#fff', `500 ${small ? 11.5 : 13}px ${MONO}`, 'center');
    }

    function dot(d, c, dim) {
      const f = d.f, a = f.quiet ? 0.26 : dim ? 0.28 : 0.72, { x, y, r } = d;
      if (d.flash > 0.02) { g.fillStyle = `rgba(${d.rise ? GAIN : LOSS},${0.3 * d.flash})`; g.beginPath(); g.arc(x, y, r + 5 * d.flash + 1, 0, 7); g.fill(); }
      g.fillStyle = d.flash > 0.35 ? `rgb(${d.rise ? GAIN : LOSS})` : `rgba(${CHALK},${a})`;
      g.beginPath();
      if (f.r24 >= 0.15 && !f.quiet) { const s = r + 2.4; g.moveTo(x, y - s); g.lineTo(x + s, y + s * 0.8); g.lineTo(x - s, y + s * 0.8); g.closePath(); } else g.arc(x, y, r, 0, 7);
      g.fill();
    }

    /** Un nom à côté de son point, sans en recouvrir un autre. */
    function label(d, parts, taken, must, size) {
      g.font = `500 ${size}px ${MONO}`;
      const w = parts.reduce((z, [s]) => z + g.measureText(s).width, 0) + 12, h = size + 8, gap = d.r + 6;
      let best = null;
      for (const [x, y] of [[d.x + gap, d.y - h / 2], [d.x - gap - w, d.y - h / 2], [d.x - w / 2, d.y - gap - h], [d.x - w / 2, d.y + gap], [d.x + gap, d.y - h - 4], [d.x - gap - w, d.y + 4]]) {
        const a = clamp(x, 4, W - w - 4), b = clamp(y, box[1] - 4, box[3] - h), hit = taken.reduce((z, q) => z + Math.max(0, Math.min(a + w, q[2]) - Math.max(a, q[0])) * Math.max(0, Math.min(b + h, q[3]) - Math.max(b, q[1])), 0);
        if (!best || hit < best[2]) best = [a, b, hit];
        if (!hit) break;
      }
      if (best[2] && !must) return;
      taken.push([best[0], best[1], best[0] + w, best[1] + h]);
      if (must) { g.fillStyle = 'rgba(9,17,13,.86)'; g.beginPath(); g.roundRect(best[0], best[1], w, h, 6); g.fill(); }
      let x = best[0] + 6;
      for (const [s, color] of parts) { text(s, x, best[1] + h / 2 + size * 0.35, color, `500 ${size}px ${MONO}`); x += g.measureText(s).width; }
    }

    function frame(ts) {
      if (!on) return;
      requestAnimationFrame(frame);
      const gap = ts - last;
      if (gap < (still.matches ? 400 : 30) || !W) return;
      last = ts;
      slow += (Math.min(gap, 150) - slow) * 0.04;                               // appareil trop lent : une image un peu moins fine, plutôt que saccadée
      if (slow > 62 && sharp > 1 && ts - changed > 2500 && !still.matches) { sharp -= 0.5; slow = 33; changed = ts; const keep = [...dots.values()].map((d) => [d, d.x, d.y]); measure(); for (const [d, x, y] of keep) { d.x = x; d.y = y; } }
      const ease = still.matches ? 1 : 1 - Math.exp(-Math.min(gap, 400) / 220), pick = view?.pick;
      g.clearRect(0, 0, W, H);
      ground(); crowd();
      if (!view) return;
      const mine = new Set(view.held.filter((p) => p.id === pick).map((p) => p.c));
      for (const d of dots.values()) { if (d.x === undefined) { d.x = d.tx; d.y = d.ty; } else { d.x += (d.tx - d.x) * ease; d.y += (d.ty - d.y) * ease; } d.flash *= Math.exp(-gap / 650); }
      for (const quiet of [true, false]) for (const [c, d] of dots) if (d.f.quiet === quiet) dot(d, c, pick && !mine.has(c));

      const taken = [], size = W < 700 ? 11.5 : 13;
      for (const [id, c] of Object.entries(view.aims)) {                       // ce que chaque robot vise : en pointillé
        const d = dots.get(c);
        if (!d || (pick && pick !== id)) continue;
        g.strokeStyle = tint(COLORS[id][0], 0.75); g.lineWidth = 1.4; g.setLineDash([3, 7]); g.lineDashOffset = still.matches ? 0 : -ts / 45; line(curve(id, d)); g.setLineDash([]);
        g.lineWidth = 1.6; g.beginPath(); g.arc(d.x, d.y, d.r + 6 + (still.matches ? 0 : Math.sin(ts / 260)), 0, 7); g.stroke();
      }
      const rings = {};
      for (const p of view.held) {                                              // ce qu'il tient : une ligne pleine et un anneau
        const d = dots.get(p.c), dim = pick && pick !== p.id;
        if (!d) continue;
        const n = rings[p.c] = (rings[p.c] ?? 0) + 1;
        g.strokeStyle = tint(COLORS[p.id][0], dim ? 0.12 : 0.6); g.lineWidth = 1.6; line(curve(p.id, d));
        g.strokeStyle = tint(COLORS[p.id][0], dim ? 0.3 : 1); g.lineWidth = 2.2; g.beginPath(); g.arc(d.x, d.y, d.r + 1.5 + 3.4 * n, 0, 7); g.stroke();
      }
      for (const e of events) {
        const age = ts - e.at, d = dots.get(e.c);
        if (!d || age < 0) continue;
        if (e.kind === 'achat' && age < 1500 && !still.matches) {
          const q = curve(e.id, d), t = clamp(age / 520, 0, 1);
          if (t < 1) for (let i = 0; i < 7; i++) { const [x, y] = along(q, Math.max(0, t - i * 0.028)); g.fillStyle = tint(COLORS[e.id][0], 1 - i / 7); g.beginPath(); g.arc(x, y, 5 - i * 0.55, 0, 7); g.fill(); }
          else { const k = (age - 520) / 980; g.strokeStyle = tint(COLORS[e.id][0], 1 - k); g.lineWidth = 3 * (1 - k) + 0.5; g.beginPath(); g.arc(d.x, d.y, d.r + 6 + 44 * k, 0, 7); g.stroke(); }
        }
        if (e.kind === 'vente' && age < 3600) {
          const k = clamp(age / 3600, 0, 1), y = d.y - 16 - (still.matches ? 0 : 34 * k), color = e.gain > 0 ? GAIN : LOSS;
          if (age < 500 && !still.matches) { const q = curve(e.id, d), [x2, y2] = along(q, 1 - age / 500); g.strokeStyle = tint(COLORS[e.id][0], 0.8); g.lineWidth = 2; g.beginPath(); g.moveTo(q[0], q[1]); g.lineTo(x2, y2); g.stroke(); }
          g.globalAlpha = 1 - Math.max(0, k - 0.7) / 0.3; text(e.text, clamp(d.x, 40, W - 40), y, `rgb(${color})`, `800 ${W < 700 ? 19 : 25}px ${BIG}`, 'center'); g.globalAlpha = 1;
        }
      }
      events = events.filter((e) => ts - e.at < 4000);

      const byCoin = {};
      for (const p of view.held) if (!pick || pick === p.id) (byCoin[p.c] ??= []).push(p);
      for (const [c, l] of Object.entries(byCoin)) { const d = dots.get(c); if (d) label(d, [[`${c} `, '#f3faf5'], [l[0].text, `rgb(${l[0].r > 0 ? GAIN : LOSS})`]], taken, true, size); }
      for (const [id, c] of Object.entries(view.aims)) { const d = dots.get(c); if (d && !byCoin[c] && (!pick || pick === id)) label(d, [[c, COLORS[id][0]]], taken, true, size); }
      if (ts - namedAt > 2500) {                                                // les plus agitées portent leur nom, revu toutes les 2,5 secondes : rien ne clignote
        namedAt = ts;
        named = [...dots].filter(([, d]) => !d.f.quiet).sort((a, b) => stir(b[1].f) - stir(a[1].f)).slice(0, W < 700 ? 9 : 22).map(([c]) => c);
      }
      const aimed = new Set(Object.values(view.aims));
      if (!pick) for (const c of named) { const d = dots.get(c); if (d && !byCoin[c] && !aimed.has(c)) label(d, [[c, `rgba(${CHALK},.72)`]], taken, false, size - 0.5); }
      if (pointer) { const d = nearest(); if (d) { g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.beginPath(); g.arc(d[1].x, d[1].y, d[1].r + 4, 0, 7); g.stroke(); } o.read(d ? { c: d[0], f: d[1].f, x: d[1].x, y: d[1].y, width: W } : null); }
    }
    const stir = (f) => Math.abs(across(f.r60)) + Math.max(0, up(Math.max(f.x15, f.x60))) * 1.3;
    function nearest() { let best = null, top = 26 ** 2; for (const e of dots) { const q = (e[1].x - pointer[0]) ** 2 + (e[1].y - pointer[1]) ** 2; if (q < top) { top = q; best = e; } } return best; }
    const at = (e) => { const r = canvas.getBoundingClientRect(); pointer = [e.clientX - r.left, e.clientY - r.top]; }, out = () => { pointer = null; o.read(null); };
    canvas.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') at(e); }); canvas.addEventListener('pointerdown', at); canvas.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') out(); });
    document.addEventListener('pointerdown', (e) => { if (e.target !== canvas) out(); });

    new IntersectionObserver(([e]) => { const was = on; on = e.isIntersecting; if (on && !was) { last = 0; requestAnimationFrame(frame); } }).observe(canvas);
    new ResizeObserver(measure).observe(canvas);
    document.fonts?.ready.then(measure);
    return { show, tick, tell, measure, dots, get view() { return view; } };
  }
  root.Terrain = { mount, ZONES };
})(window);
