/* Le sismographe du robot de panique : la variation sur une heure de chaque memecoin (traits fins) et leur moyenne (trait épais), tracée par le robot.
   Tout est tiré des prix : le stylo est à la hauteur de la moyenne en direct. */
(function (root) {
  'use strict';
  const { MIN, HOUR, RULE } = root.Panique, NS = 'http://www.w3.org/2000/svg', SPAN = 3 * HOUR;
  const el = (parent, tag, attrs = {}, text) => {
    const e = parent.appendChild(document.createElementNS(NS, tag));
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    if (text !== undefined) e.textContent = text;
    return e;
  };
  const set = (e, attrs) => { for (const [k, v] of Object.entries(attrs)) if (e.getAttribute(k) !== String(v)) e.setAttribute(k, v); };
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const EYES = { calme: [15, 9, 4.5], attention: [15, 19, 7.5], panique: [20, 25, 10], tient: [15, 19, 7.5], coupe: [17, 3.4, 1.7] };   // largeur, hauteur, arrondi
  const LAMP = { calme: '#3ddc8c', attention: '#ffb020', panique: '#ff5a45', tient: '#7fabff', coupe: '#8b867c' };

  function mount(svg, words) {
    const defs = el(svg, 'defs'), heat = el(defs, 'linearGradient', { id: 'chaleur', gradientUnits: 'userSpaceOnUse', x1: 0, x2: 0 });
    const stops = ['#fff7e6', '#fff7e6', '#ff7a5c', '#ff7a5c'].map((c) => el(heat, 'stop', { 'stop-color': c }));
    const clip = el(el(defs, 'clipPath', { id: 'bande' }), 'rect'), glow = el(defs, 'linearGradient', { id: 'braise', x1: 0, x2: 0, y1: 0, y2: 1 });
    el(glow, 'stop', { 'stop-color': '#ff5a45', 'stop-opacity': 0 }); el(glow, 'stop', { offset: 1, 'stop-color': '#ff5a45', 'stop-opacity': 0.2 });
    const danger = el(svg, 'rect', { x: 0, fill: 'url(#braise)' }), grid = el(svg, 'g', { class: 'grid' }), inked = el(svg, 'g', { 'clip-path': 'url(#bande)' });
    const thin = {}, thinBox = el(inked, 'g', { class: 'thin' }), limits = el(svg, 'g', { class: 'limits' }), bold = el(inked, 'path', { class: 'bold', stroke: 'url(#chaleur)' }), tip = el(inked, 'path', { class: 'bold' });
    const flags = el(svg, 'g', { class: 'flags' }), cross = el(svg, 'g', { class: 'cross', visibility: 'hidden' }), crossLine = el(cross, 'line'), crossDot = el(cross, 'circle', { r: 4.5 });
    const bot = drawBot(svg);
    let box = null, view = null, sc = null, last = null, pen = null, blink = 0, frame = 0, hover = null, drawn = 0, minute = null;

    function measure() {
      const { width: W, height: H } = svg.getBoundingClientRect(), small = W < 700;
      if (!W) return;
      const k = small ? 0.62 : 1, bw = 176 * k, [above, below] = words.room(), top = Math.round(above) + (small ? 66 : 74), bottom = H - Math.round(below) - 44;   // le tracé prend la place que les textes laissent
      box = { W, H, small, k, left: 0, pen: W - bw - (small ? 44 : 118), top, bottom, bx: W - bw - (small ? 4 : 26), by: (top + bottom) / 2 - 70 * k };
      set(svg, { viewBox: `0 0 ${W} ${H}` });
      set(clip, { x: 0, y: top - 12, width: box.pen + 1, height: bottom - top + 32 });
      set(bot.root, { transform: `translate(${box.bx} ${box.by}) scale(${k})` });
      paint();
    }
    /** L'échelle s'ouvre si la chute dépasse le cadre, et ne bouge pas sinon : une petite baisse reste petite à l'œil. */
    function scale() {
      const low = Math.min(RULE.drop * 1.3, ...view.trace.map((x) => Math.min(...Object.values(x.falls), 0)), ...Object.values(view.falls)) * 1.04;
      const high = Math.max(0.03, Math.min(0.2, ...[Math.max(0.03, ...view.trace.map((x) => x.crowd ?? 0), view.crowd ?? 0) * 1.1]));
      const y = (v) => box.top + (high - Math.max(low, Math.min(high * 1.6, v))) / (high - low) * (box.bottom - box.top);
      const x = (t) => box.pen - (view.t - t) / SPAN * (box.pen - box.left);
      return { x, y, low, high };
    }
    const path = (points) => points.map(([x, y], i) => `${i && points[i - 1][2] !== true ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join('');

    function paint() {
      if (!box || !view) return;
      const { x, y } = sc = scale();
      drawn = performance.now(); minute = view.s.t;
      set(heat, { y1: box.top, y2: box.bottom });
      const cut = Math.max(0, Math.min(1, (y(RULE.crowd) - box.top) / (box.bottom - box.top)));
      stops.forEach((e, i) => set(e, { offset: [0, cut, cut, 1][i] }));
      grid.replaceChildren(); limits.replaceChildren(); flags.replaceChildren();
      set(danger, { y: y(RULE.crowd), width: box.pen, height: box.bottom + 8 - y(RULE.crowd) });
      el(grid, 'text', { x: box.small ? 18 : 26, y: box.top - 50, class: 'title' }, words.title(box.W));
      const every = box.small ? HOUR : HOUR / 2;
      for (let t = Math.ceil((view.t - SPAN) / every) * every; t <= view.t; t += every) {
        const gx = x(t);
        el(grid, 'line', { x1: gx, x2: gx, y1: box.top - 8, y2: box.bottom + 8 });
        if (gx > 26 && gx < box.pen - 54) el(grid, 'text', { x: gx, y: box.bottom + 26, 'text-anchor': 'middle' }, words.hour(t));
      }
      el(grid, 'text', { x: box.pen, y: box.bottom + 26, 'text-anchor': 'middle', class: 'now' }, words.now(view));
      el(grid, 'line', { x1: 0, x2: box.pen, y1: y(0), y2: y(0), class: 'zero' });
      el(limits, 'text', { x: 14, y: y(0) - 7 }, '0 %');
      for (const [v, name, text] of [[RULE.crowd, 'crowd', [`panique : ${words.rate(RULE.crowd)}`, ' en moyenne']], [RULE.drop, 'drop', [`achat : ${words.rate(RULE.drop)}`, ' pour l’un d’eux']]]) {
        el(limits, 'line', { x1: 0, x2: box.pen, y1: y(v), y2: y(v), class: name });
        el(limits, 'text', { x: 14, y: y(v) - 7, class: name }, box.W < 350 ? text[0] : text.join(''));
      }
      const names = Object.keys(view.falls);
      for (const c of Object.keys(thin)) if (!names.includes(c)) { thin[c].remove(); delete thin[c]; }
      for (const c of names) {
        thin[c] ??= el(thinBox, 'path');
        const line = view.trace.filter((q) => q.falls[c] !== undefined).map((q) => [x(q.t + MIN), y(q.falls[c])]);
        set(thin[c], { d: path([...line, [box.pen, y(view.falls[c])]]), class: view.held.has(c) ? 'held' : '' });
      }
      const body = view.trace.filter((q) => q.crowd !== null).map((q) => [x(q.t + MIN), y(q.crowd)]);
      set(bold, { d: path(body) });
      last = body.at(-1) || null;
      const edges = [-1e9, -1e9];                        // achats et ventes : un repère vertical, et le texte sur la première des deux lignes où il tient
      for (const f of view.flags) {
        const fx = x(f.t);
        if (fx < 0) continue;
        el(flags, 'line', { x1: fx, x2: fx, y1: box.top - 8, y2: box.bottom + 8, class: f.kind });
        const wide = f.text.length * 7.4 + 14, at = Math.min(Math.max(fx, 4), box.pen - wide);
        const row = edges.findIndex((edge) => at >= edge + 6), up = box.top - 34 + 28 * row;
        if (row < 0) continue;
        el(flags, 'rect', { x: at, y: up, width: wide, height: 24, rx: 5, class: f.kind });
        el(flags, 'text', { x: at + wide / 2, y: up + 17, 'text-anchor': 'middle', class: f.kind }, f.text);
        edges[row] = at + wide;
      }
      point();
      if (pen === null || view.jump || calm.matches) pen = target();
      wake();
    }
    const target = () => sc.y(view.crowd ?? 0);

    /** Le bras : deux segments, et le coude trouvé par la géométrie. Le stylo touche toujours la fin du trait. */
    function arm() {
      const k = box.k, sx = 24, sy = 118, tx = (box.pen - box.bx) / k, ty = (pen - box.by) / k, dx = tx - sx, dy = ty - sy;
      const L = Math.max(96, Math.hypot(dx, dy) / 2 + 3), d = Math.min(Math.hypot(dx, dy), 2 * L - 0.01), base = Math.atan2(dy, dx), bend = Math.acos(d / (2 * L));
      const ex = sx + L * Math.cos(base - bend), ey = sy + L * Math.sin(base - bend);
      set(bot.upper, { d: `M${sx} ${sy}L${ex.toFixed(1)} ${ey.toFixed(1)}` });
      set(bot.fore, { d: `M${ex.toFixed(1)} ${ey.toFixed(1)}L${(tx + 15).toFixed(1)} ${(ty + (ey - ty) * 0.16).toFixed(1)}` });
      set(bot.elbow, { cx: ex.toFixed(1), cy: ey.toFixed(1) });
      set(bot.nib, { d: `M${(tx + 26).toFixed(1)} ${(ty + (ey - ty) * 0.24).toFixed(1)}L${tx.toFixed(1)} ${ty.toFixed(1)}` });
      set(bot.dot, { cx: tx.toFixed(1), cy: ty.toFixed(1) });
      set(tip, { d: last && view.crowd !== null ? path([last, [box.pen, pen]]) : '', stroke: view.crowd <= RULE.crowd ? '#ff7a5c' : '#fff7e6' });
      const look = Math.max(-5, Math.min(5, (ty - 40) / 26));
      set(bot.eyes, { transform: `translate(-4 ${look.toFixed(1)})` });
    }
    function face(now) {
      const [w, h, r] = EYES[view.mood] || EYES.calme, shut = now < blink ? 2.4 : h;
      bot.eye.forEach((e, i) => set(e, { x: 62 + i * 36 - w / 2, y: 44 - shut / 2, width: w, height: shut, rx: Math.min(r, shut / 2) }));
      set(bot.lamp, { fill: LAMP[view.mood] || LAMP.calme, class: view.mood });
      set(bot.mouth, { d: view.smile > 0 ? 'M70 68Q80 76 90 68' : view.smile < 0 ? 'M70 72Q80 64 90 72' : 'M72 70H88' });
    }
    function tick(now) {
      frame = 0;
      if (!view || !box || !sc) return;
      const gap = target() - pen;
      pen += Math.abs(gap) < 0.15 ? gap : gap * 0.2;
      arm(); face(now);
      if (Math.abs(target() - pen) > 0.01 || now < blink) wake();
    }
    const wake = () => { frame ||= requestAnimationFrame(tick); };
    setInterval(() => { if (!document.hidden && !calm.matches && view && view.mood !== 'coupe') { blink = performance.now() + 130; wake(); setTimeout(wake, 150); } }, 4300);

    /** Lecture au doigt ou à la souris : l'heure, la moyenne et le plus touché à cet instant. */
    function point() {
      const q = hover === null || !view.trace.length ? null : view.trace.reduce((a, b) => (Math.abs(sc.x(b.t + MIN) - hover) < Math.abs(sc.x(a.t + MIN) - hover) ? b : a));
      if (!q || q.crowd === null) { set(cross, { visibility: 'hidden' }); words.read(null); return; }
      const s = sc, cx = s.x(q.t + MIN), [name, worst] = Object.entries(q.falls).sort((a, b) => a[1] - b[1])[0];
      set(cross, { visibility: 'visible' });
      set(crossLine, { x1: cx, x2: cx, y1: box.top - 8, y2: box.bottom + 8 });
      set(crossDot, { cx, cy: s.y(q.crowd) });
      words.read({ x: cx, y: box.top, t: q.t + MIN, crowd: q.crowd, name, worst, width: box.W });
    }
    const aim = (e) => { const r = svg.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; hover = box && x < box.pen && y > box.top - 30 && y < box.bottom + 30 ? x : null; if (view) point(); };
    svg.addEventListener('pointermove', aim); svg.addEventListener('pointerdown', aim);
    svg.addEventListener('pointerleave', () => { hover = null; if (view) point(); });
    new ResizeObserver(measure).observe(svg);
    measure();
    /** Le tracé entier une fois par seconde ou à chaque nouvelle minute ; entre les deux, seul le stylo bouge. */
    return { measure, show(v) { view = v; if (!sc || v.replay || v.s.t !== minute || performance.now() - drawn > 950) paint(); else wake(); } };
  }

  /** Le robot, dans une boîte de 176 sur 240. L'épaule du bras qui écrit est à (24, 118). */
  function drawBot(svg) {
    const g = el(svg, 'g', { class: 'bot', 'aria-hidden': 'true' }), CREAM = '#f1ead8', SHADE = '#cfc5ab', DARK = '#15120f';
    el(g, 'path', { d: 'M56 196V222M104 196V222', stroke: SHADE, 'stroke-width': 15, 'stroke-linecap': 'round' });
    el(g, 'path', { d: 'M40 232H70M92 232H122', stroke: CREAM, 'stroke-width': 13, 'stroke-linecap': 'round' });
    el(g, 'path', { d: 'M136 122Q160 138 152 172', stroke: SHADE, 'stroke-width': 13, fill: 'none', 'stroke-linecap': 'round' });
    el(g, 'circle', { cx: 151, cy: 176, r: 9.5, fill: CREAM });
    el(g, 'rect', { x: 24, y: 98, width: 112, height: 100, rx: 24, fill: CREAM });
    el(g, 'path', { d: 'M24 158H136V174A24 24 0 0 1 112 198H48A24 24 0 0 1 24 174Z', fill: SHADE, opacity: 0.55 });
    el(g, 'path', { d: 'M52 146H66L72 128L82 164L90 138L94 146H108', stroke: '#c2412d', 'stroke-width': 4, fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
    el(g, 'path', { d: 'M80 10V-8', stroke: SHADE, 'stroke-width': 5, 'stroke-linecap': 'round' });
    const lamp = el(g, 'circle', { cx: 80, cy: -15, r: 9 });
    el(g, 'rect', { x: 14, y: 8, width: 132, height: 82, rx: 30, fill: CREAM });
    el(g, 'rect', { x: 27, y: 19, width: 106, height: 60, rx: 21, fill: DARK });
    el(g, 'path', { d: 'M72 92H88', stroke: SHADE, 'stroke-width': 12 });
    const eyes = el(g, 'g', { fill: '#ffe9b8' }), eye = [el(eyes, 'rect'), el(eyes, 'rect')], mouth = el(eyes, 'path', { stroke: '#ffe9b8', 'stroke-width': 3, fill: 'none', 'stroke-linecap': 'round' });
    const line = { fill: 'none', 'stroke-linecap': 'round' };
    const upper = el(g, 'path', { ...line, stroke: SHADE, 'stroke-width': 13 }), fore = el(g, 'path', { ...line, stroke: CREAM, 'stroke-width': 11 }), nib = el(g, 'path', { ...line, stroke: '#ffcf7a', 'stroke-width': 4 });
    const elbow = el(g, 'circle', { r: 9, fill: CREAM, stroke: DARK, 'stroke-width': 2.5 }), dot = el(g, 'circle', { r: 4.5, fill: '#fff' });
    el(g, 'circle', { cx: 24, cy: 118, r: 11, fill: CREAM, stroke: DARK, 'stroke-width': 2.5 });
    return { root: g, lamp, eyes, eye, mouth, upper, fore, elbow, nib, dot };
  }

  root.Robot = { mount };
})(window);
