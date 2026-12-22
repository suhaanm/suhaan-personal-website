/* Suhaan's notebook, v11: an endless sheet that writes and draws itself, quickly.
   Each region of the board has its own clock. When the region comes into view its steps play on that clock:
   words are written behind a pen nib, drawings are made stroke by stroke (pencil, then ink, then colour),
   annotations follow the words. The clock runs fast by default and faster still while you scroll quickly;
   a region you scroll past, jump over, tab into or print is finished at once, so nothing is ever left half
   drawn. Shapes: Rough.js. Ink: perfect-freehand. Annotations: Rough Notation. Reduced motion: all drawn, still. */
(function () {
  'use strict';
  var D = document, NS = 'http://www.w3.org/2000/svg';
  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var fine = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  var rough = window.rough, RN = window.RoughNotation, PF = window.PF;
  var BASE = 3.2;            // the whole board plays 3.2x faster than a natural hand
  function $$(s, r) { return Array.prototype.slice.call((r || D).querySelectorAll(s)); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function el(tag, attrs) { var e = D.createElementNS(NS, tag); for (var k in attrs) e.setAttribute(k, attrs[k]); return e; }
  function clear(s) { while (s.firstChild) s.removeChild(s.firstChild); }
  function rnd(seed) { return function () { seed = (seed + 0x6D2B79F5) | 0; var t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function ease(p) { return p < .5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2; }
  function sub(p, a, b) { return clamp((p - a) / (b - a), 0, 1); }
  function box(x) { var r = x.getBoundingClientRect(); return [r.width, r.height]; }
  var seedN = 11;
  function seedOf(x) { if (!x._seed) x._seed = (seedN += 37); return x._seed; }

  var C = { black: '#1b1d22', blue: '#2347b5', red: '#d3302b', green: '#1f7a4a', pencil: '#72767e', gold: '#a87308', orange: '#e2562b',
    'hl-yellow': 'rgba(255,210,40,.62)', 'hl-blue': 'rgba(110,175,255,.5)', 'hl-green': 'rgba(95,210,140,.5)', 'hl-orange': 'rgba(255,145,75,.5)', 'hl-pink': 'rgba(255,125,180,.45)' };
  var NOTE = { yellow: '#fff0a1', pink: '#ffd4e5', green: '#d4f2d9', white: '#fffdf7' };
  var EDGE = { yellow: '#e6cf62', pink: '#eaa9c4', green: '#9fd2a9', white: '#d9d2c2' };
  var MARK = { red: '#d3302b', blue: '#2347b5', green: '#1f7a4a', gold: '#c48c0c', orange: '#e2562b', yellow: 'rgba(255,214,0,.55)', pink: 'rgba(255,120,180,.4)' };
  var SWASH = { mint: 'rgba(110,215,165,.3)', yellow: 'rgba(255,212,50,.34)', blue: 'rgba(115,170,255,.22)' };
  var defs = D.querySelector('svg.defs');

  /* ================= the clock ================= */
  // A step is (start ms, duration ms, fn). fn runs when the clock reaches start; if it returns an update(p)
  // function, that is driven from 0 to 1 over the duration. finish() runs every step and update at once.
  function TL() { this.t = 0; this.steps = []; this.live = []; this.i = 0; this.done = false; this.instant = false; this.sorted = false; }
  TL.prototype.add = function (s, d, fn) { this.steps.push({ s: s, d: d || 0, fn: fn, n: this.steps.length }); };
  TL.prototype.step = function (dt) {
    if (this.done) return;
    if (!this.sorted) { this.steps.sort(function (a, b) { return a.s - b.s || a.n - b.n; }); this.sorted = true; }
    this.t += dt;
    while (this.i < this.steps.length && this.steps[this.i].s <= this.t) {
      var st = this.steps[this.i++], u = st.fn(this);
      if (typeof u === 'function') { if (st.d > 0 && !this.instant) this.live.push({ s: st.s, d: st.d, u: u }); else u(1); }
    }
    for (var k = this.live.length - 1; k >= 0; k--) {
      var w = this.live[k], p = this.instant ? 1 : clamp((this.t - w.s) / w.d, 0, 1);
      w.u(p); if (p >= 1) this.live.splice(k, 1);
    }
    if (this.i >= this.steps.length && !this.live.length) this.done = true;
  };
  TL.prototype.finish = function () { if (this.done) return; this.instant = true; this.step(1e9); };

  // one loop drives every playing region; its speed follows how fast you scroll
  var running = [], looping = false, last = 0, vel = 0, lastY = window.pageYOffset, lastS = performance.now();
  function boost() { return 1 + clamp((vel - .45) * 3, 0, 10); }
  function loop(now) {
    var dt = Math.min(64, now - last); last = now;
    vel *= Math.pow(.88, dt / 16);
    var k = BASE * boost();
    for (var i = 0; i < running.length; i++) {
      try { running[i].step(dt * k); } catch (err) { running[i].done = true; reveal(running[i].z); if (window.console) console.warn(err); }
    }
    running = running.filter(function (tl) { return !tl.done; });
    if (running.length) requestAnimationFrame(loop); else looping = false;
  }
  function kick() { if (!looping && running.length) { looping = true; last = performance.now(); requestAnimationFrame(loop); } }
  window.addEventListener('scroll', function () {
    var now = performance.now(), y = window.pageYOffset, dt = Math.max(8, now - lastS);
    vel = Math.max(Math.abs(y - lastY) / dt, vel * .7); lastY = y; lastS = now;
  }, { passive: true });

  /* ================= drawing primitives (each returns an update(p) where it animates) ================= */
  function hidePaths(svg) {
    $$('path', svg).forEach(function (p) {
      var st = p.getAttribute('stroke');
      if (st && st !== 'none') { var L = p.getTotalLength(); p._L = L; p.style.strokeDasharray = L + ' ' + L; p.style.strokeDashoffset = L; }
      else { p._fill = true; p.style.opacity = 0; }
    });
  }
  function ordered(svg) {
    var gs = $$(':scope > g', svg), out = [];
    if (!gs.length) return $$('path', svg);
    gs.forEach(function (g) { out = out.concat($$('path', g).reverse()); });
    return out;
  }
  function scaleOf(svg) { var vb = svg.viewBox && svg.viewBox.baseVal; return vb && vb.width ? (svg.getBoundingClientRect().width / vb.width) : 1; }
  // a pen-order plan for Rough.js output: outline, then shading, with short pen lifts; pencil passes go quickly
  function planDraw(svg, speed) {
    var t = 0, sc = scaleOf(svg), steps = [];
    ordered(svg).forEach(function (p) {
      if (p._fill) { steps.push({ p: p, s: t, d: 90 }); t += 90; return; }
      if (p._L === undefined) return;
      var pen = p.closest && p.closest('.pencil');
      var d = clamp(p._L * sc / (speed || 2), 80, 620) * (pen ? .38 : 1); steps.push({ p: p, s: t, d: d }); t += d + (pen ? 8 : 35);
    });
    return { steps: steps, total: Math.max(t, 1) };
  }
  function drawT(plan) {
    var from = 0;
    return function (p) {
      var now = p * plan.total;
      for (var i = from; i < plan.steps.length; i++) {
        var st = plan.steps[i]; if (now < st.s) break;
        var q = clamp((now - st.s) / st.d, 0, 1);
        if (st.p._fill) st.p.style.opacity = q; else st.p.style.strokeDashoffset = st.p._L * (1 - q);
        if (q >= 1 && i === from) from++;
      }
    };
  }

  var measurer;
  function sample(d, n) {
    if (!measurer) { measurer = el('path', {}); defs.appendChild(measurer); }
    measurer.setAttribute('d', d);
    var L = measurer.getTotalLength(), out = [];
    for (var i = 0; i <= n; i++) { var q = measurer.getPointAtLength(L * i / n); out.push([q.x, q.y]); }
    return out;
  }
  function outline(pts) {
    if (pts.length < 2) return '';
    var d = ['M', pts[0][0].toFixed(2), pts[0][1].toFixed(2), 'Q'];
    for (var i = 0; i < pts.length; i++) { var a = pts[i], b = pts[(i + 1) % pts.length]; d.push(a[0].toFixed(2), a[1].toFixed(2), ((a[0] + b[0]) / 2).toFixed(2), ((a[1] + b[1]) / 2).toFixed(2)); }
    d.push('Z'); return d.join(' ');
  }
  function inkPath(svg, color, op) { var p = el('path', { fill: color }); if (op) p.setAttribute('fill-opacity', op); svg.appendChild(p); return p; }
  // a perfect-freehand stroke written out as p goes from 0 to 1
  function inkT(path, pts, opt) {
    var last = -1, n = pts.length;
    return function (p) { var k = Math.max(2, Math.ceil(ease(p) * n)); if (k === last) return; last = k; path.setAttribute('d', outline(PF.getStroke(pts.slice(0, k), opt))); };
  }
  function pool(svg, x, y, r, color) { svg.appendChild(el('circle', { cx: x.toFixed(1), cy: y.toFixed(1), r: r.toFixed(2), fill: color, 'fill-opacity': .38 })); }
  function quad(a, c, b, n) { var o = []; for (var i = 0; i <= n; i++) { var t = i / n, u = 1 - t; o.push([u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1], .55]); } return o; }
  function arrowT(svg, a, b, color, bend, size) {
    var dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1, nx = -dy / len, ny = dx / len;
    var c = [(a[0] + b[0]) / 2 + nx * len * bend, (a[1] + b[1]) / 2 + ny * len * bend];
    var ang = Math.atan2(b[1] - c[1], b[0] - c[0]), hl = clamp(len * .16, 9, 16), sz = size || 3.2;
    pool(svg, a[0], a[1], sz * .62, color);
    var u0 = inkT(inkPath(svg, color), quad(a, c, b, 30), { size: sz, thinning: .5, smoothing: .5, streamline: .35, simulatePressure: false, end: { taper: 6 }, last: true });
    var hopt = { size: sz * .95, thinning: .4, simulatePressure: false, last: true };
    var u1 = inkT(inkPath(svg, color), [[b[0] - Math.cos(ang - .5) * hl, b[1] - Math.sin(ang - .5) * hl, .5], [b[0], b[1], .6]], hopt);
    var u2 = inkT(inkPath(svg, color), [[b[0], b[1], .6], [b[0] - Math.cos(ang + .5) * hl, b[1] - Math.sin(ang + .5) * hl, .5]], hopt);
    return function (p) { u0(sub(p, 0, .72)); if (p > .72) u1(sub(p, .72, .86)); if (p > .86) u2(sub(p, .86, 1)); };
  }
  function blotT(svg, cx, cy, r, color) {
    var pts = [];
    for (var i = 0; i <= 40; i++) { var t = i / 40, a = t * Math.PI * 2 * 1.7, rr = r * (.25 + .6 * t); pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, .6]); }
    return inkT(inkPath(svg, color), pts, { size: r * 1.15, thinning: .2, smoothing: .5, streamline: .3, simulatePressure: false, last: true });
  }
  var LOGO = 'M67 27C67 13 52 11 49 26L44 70C41 85 29 84 29 71';
  function logoT(svg) {
    clear(svg);
    var raw = sample(LOGO, 70), n = raw.length;
    var pts = raw.map(function (q, i) { var t = i / (n - 1); return [q[0], q[1], .42 + .4 * Math.sin(Math.PI * Math.min(1, t * 1.15))]; });
    var u = inkT(inkPath(svg, C[svg.dataset.color || 'black'], .95), pts, { size: 7.6, thinning: .62, smoothing: .6, streamline: .4, simulatePressure: false, start: { taper: 6 }, end: { taper: 10 }, last: true });
    var b1 = blotT(svg, 67, 27, 5.6, C.orange), b2 = blotT(svg, 29, 71, 5.6, C.orange);
    return function (p) { u(sub(p, 0, .74)); if (p > .18) b1(sub(p, .18, .44)); if (p > .74) b2(sub(p, .74, 1)); };
  }
  function boxArrowT(svg) {
    clear(svg);
    var wh = box(svg), w = wh[0], h = wh[1]; if (!w || !h) return null;
    var f = svg.dataset.from.split(',').map(Number), t = svg.dataset.to.split(',').map(Number);
    return arrowT(svg, [f[0] * w, f[1] * h], [t[0] * w, t[1] * h], C[svg.dataset.color || 'black'], -.25);
  }
  function flowT(svg) {
    clear(svg);
    var wh = box(svg), w = wh[0], h = wh[1]; if (!w || !h) return null;
    var left = svg.classList.contains('f-left');
    return arrowT(svg, [left ? w * .15 : w * .85, 4], [left ? w * .7 : w * .3, h - 6], 'rgba(27,29,34,.55)', left ? .35 : -.35, 2.6);
  }
  function swashT(svg) {
    clear(svg);
    var wh = box(svg), w = wh[0], h = wh[1]; if (!w || !h) return null;
    var R = rnd(seedOf(svg)), rows = 3, pts = [], size = h / 3.1;
    for (var i = 0; i < rows; i++) {
      var y = size * .55 + i * (h - size * 1.1) / (rows - 1), l = w * (.04 + R() * .08), r = w * (.9 + R() * .07);
      var from = i % 2 ? r : l, to = i % 2 ? l : r;
      for (var k = 0; k <= 12; k++) { var t = k / 12; pts.push([from + (to - from) * t, y + Math.sin(t * Math.PI) * size * .08 * (R() - .5), .6]); }
    }
    return inkT(inkPath(svg, SWASH[svg.dataset.swash] || SWASH.yellow), pts, { size: size, thinning: 0, smoothing: .6, streamline: .45, simulatePressure: false, start: { cap: true }, end: { cap: true }, last: true });
  }
  function tallyT(svg) {
    clear(svg);
    var wh = box(svg), w = wh[0], h = wh[1], n = parseInt(svg.dataset.tally, 10) || 4, us = [];
    for (var i = 0; i < n; i++) {
      var x = 6 + i * (w - 12) / Math.max(1, n - 1) * .9;
      us.push(inkT(inkPath(svg, C.green), [[x + 2, 3, .5], [x, h * .5, .6], [x - 1.5, h - 3, .5]], { size: 3.4, thinning: .5, simulatePressure: false, last: true }));
    }
    return function (p) { us.forEach(function (u, i) { if (p * n > i) u(clamp(p * n - i, 0, 1)); }); };
  }
  function smudge(svg) {
    clear(svg); var wh = box(svg), w = wh[0], h = wh[1]; if (!w || !h) return;
    var R = rnd(seedOf(svg)), pts = [];
    for (var i = 0; i <= 14; i++) { var t = i / 14; pts.push([w * .08 + w * .84 * t, h * .55 + Math.sin(t * 3.1) * h * .12 + (R() - .5) * 4, .5]); }
    var p = inkPath(svg, 'rgba(40,36,30,.05)'); p.setAttribute('filter', 'url(#smudge)');
    p.setAttribute('d', outline(PF.getStroke(pts, { size: h * .42, thinning: .2, smoothing: .7, streamline: .5, simulatePressure: false, start: { taper: w * .3 }, end: { taper: w * .15 }, last: true })));
    for (var k = 0; k < 5; k++) svg.appendChild(el('circle', { cx: (w * (.78 + R() * .2)).toFixed(1), cy: (h * (.2 + R() * .6)).toFixed(1), r: (.6 + R() * 1.3).toFixed(2), fill: 'rgba(27,29,34,.5)' }));
  }
  function blot(svg) {
    clear(svg); var wh = box(svg), w = wh[0], h = wh[1]; if (!w || !h) return;
    var R = rnd(seedOf(svg)), col = C[svg.dataset.inkColor || 'black'], cx = w * .5, cy = h * .5, r = Math.min(w, h) * .16, pts = [];
    for (var i = 0; i <= 26; i++) { var a = i / 26 * Math.PI * 2, rr = r * (.75 + R() * .5); pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr * .85, .7]); }
    var b = inkPath(svg, col, .88); b.setAttribute('d', outline(PF.getStroke(pts, { size: r * .9, thinning: 0, smoothing: .7, streamline: .3, simulatePressure: false, last: true })));
    var drip = inkPath(svg, col, .85); drip.setAttribute('d', outline(PF.getStroke([[cx + r * .3, cy + r * .5, .6], [cx + r * .45, cy + r * 1.4, .45], [cx + r * .5, cy + r * 1.9, .3]], { size: r * .35, thinning: .6, simulatePressure: false, last: true })));
    for (var k = 0; k < 11; k++) { var an = R() * Math.PI * 2, dd = r * (1.4 + R() * 1.6); svg.appendChild(el('circle', { cx: (cx + Math.cos(an) * dd).toFixed(1), cy: (cy + Math.sin(an) * dd).toFixed(1), r: (r * (.05 + R() * .16)).toFixed(2), fill: col, 'fill-opacity': .85 })); }
  }
  function trailT(svg) {
    clear(svg); var wh = box(svg), w = wh[0], h = wh[1]; if (!w || !h) return null;
    var d = 'M' + w * .02 + ' ' + h * .92 + ' C' + w * .3 + ' ' + h * .98 + ' ' + w * .3 + ' ' + h * .3 + ' ' + w * .48 + ' ' + h * .42 +
      ' C' + w * .66 + ' ' + h * .54 + ' ' + w * .58 + ' ' + h * .92 + ' ' + w * .46 + ' ' + h * .74 + ' C' + w * .36 + ' ' + h * .56 + ' ' + w * .66 + ' ' + h * .16 + ' ' + w * .84 + ' ' + h * .24;
    var pts = sample(d, 130), us = [], o = { size: 2.3, thinning: .3, simulatePressure: false, last: true };
    for (var i = 0; i + 6 < pts.length; i += 10) us.push(inkT(inkPath(svg, 'rgba(35,71,181,.7)'), pts.slice(i, i + 7).map(function (q) { return [q[0], q[1], .5]; }), o));
    return function (p) { var m = us.length; us.forEach(function (u, i) { if (p * m > i) u(clamp(p * m - i, 0, 1)); }); };
  }

  /* ================= shapes and doodles ================= */
  // Rough.js shapes behind a host element: box, circle, loop, note
  function drawHost(h, bump) {
    var w = h.offsetWidth, ht = h.offsetHeight; if (!w || !ht) return;
    var s = h._rsvg;
    if (!s) { s = el('svg', { 'class': 'rsvg', 'aria-hidden': 'true', focusable: 'false' }); h.insertBefore(s, h.firstChild); h._rsvg = s; }
    s.setAttribute('width', w); s.setAttribute('height', ht); clear(s);
    var rc = rough.svg(s), t = h.dataset.rough, f = h.dataset.fill;
    var o = { seed: seedOf(h) + (bump || 0), stroke: C[h.dataset.stroke || 'black'], strokeWidth: parseFloat(h.dataset.sw || 1.7), roughness: 1.35, bowing: 1.4 };
    if (t === 'box') {
      if (f) { if (f.indexOf('hl-') === 0) { o.fill = C[f]; o.fillStyle = 'hachure'; o.hachureGap = 7; o.fillWeight = 1.6; o.hachureAngle = -38; } else { o.fill = NOTE[f]; o.fillStyle = 'solid'; } }
      s.appendChild(rc.rectangle(3, 3, w - 6, ht - 6, o));
    } else if (t === 'circle') s.appendChild(rc.ellipse(w / 2, ht / 2, w + 12, ht + 8, o));
    else if (t === 'loop') { o.roughness = 1.7; s.appendChild(rc.ellipse(w / 2, ht / 2, w + 24, ht + 14, o)); }
    else if (t === 'note') {
      var nf = f || 'yellow';
      s.appendChild(rc.polygon([[1, 3], [w - 2, 0], [w, ht - 5], [2, ht]], { seed: o.seed, fill: NOTE[nf], fillStyle: 'solid', stroke: EDGE[nf], strokeWidth: 1.1, roughness: 0.8 }));
      s.appendChild(rc.polygon([[w - 22, ht - 1], [w, ht - 5], [w - 4, ht - 24]], { seed: o.seed + 3, fill: EDGE[nf], fillStyle: 'solid', stroke: 'none', roughness: 0.4 }));
    }
    h._size = w + 'x' + ht;
  }


  var ICONS = {
    phone: [{ p: 'M30 20C22 20 18 26 20 34C26 58 44 74 68 80C76 82 82 77 82 70L82 63L67 56L59 64C49 58 43 52 37 42L45 34L39 20Z', fill: 1 }, { p: 'M58 8L94 8L94 36L74 36L63 46L65 36L58 36Z' }, { p: 'M66 18L86 18M66 26L80 26' }],
    podium: [{ p: 'M8 62L34 62L34 92L8 92Z' }, { p: 'M34 42L66 42L66 92L34 92Z' }, { p: 'M66 56L92 56L92 92L66 92Z', fill: 1 }, { p: 'M79 24L82 33L91 33L84 39L87 48L79 42L71 48L74 39L67 33L76 33Z' }],
    cloud: [{ p: 'M28 60C12 60 12 40 27 38C27 22 47 18 53 31C59 20 80 24 77 40C92 41 90 60 75 60Z', fill: 1 }, { p: 'M34 70L30 84M50 70L46 84M66 70L62 84' }],
    dice: [{ p: 'M12 34L52 24L62 64L22 74Z', fill: 1 }, { p: 'M37 48L37.6 48.6' }, { p: 'M25 41L25.6 41.6' }, { p: 'M49 56L49.6 56.6' }, { p: 'M62 40L88 48L77 86L42 76', fill: 0 }, { p: 'M74 56L74.6 56.6' }, { p: 'M66 73L66.6 73.6' }],
    trophy: [{ p: 'M30 14L70 14L70 34C70 52 60 60 50 60C40 60 30 52 30 34Z', fill: 1 }, { p: 'M30 20C14 20 14 42 32 44' }, { p: 'M70 20C86 20 86 42 68 44' }, { p: 'M50 60L50 74' }, { p: 'M34 74L66 74L66 88L34 88Z' }],
    medal: [{ p: 'M34 4L48 36M66 4L52 36' }, { c: [50, 60, 40], fill: 1 }, { p: 'M50 46L54 55L64 55L56 61L59 71L50 65L41 71L44 61L36 55L46 55Z' }],
    check: [{ p: 'M12 54C20 60 28 70 36 80C50 58 66 36 88 18', w: 1.7 }],
    cap: [{ p: 'M6 38L50 20L94 38L50 56Z', fill: 1 }, { p: 'M24 46L24 66C36 77 64 77 76 66L76 46' }, { p: 'M94 38L94 62' }],
    paper: [{ p: 'M24 8L62 8L78 24L78 92L24 92Z', fill: 1 }, { p: 'M62 8L62 24L78 24' }, { p: 'M34 44L68 44M34 58L68 58M34 72L56 72' }],
    heart: [{ p: 'M50 84C18 62 10 42 24 30C34 22 46 28 50 38C54 28 66 22 76 30C90 42 82 62 50 84Z', fill: 1 }],
    mail: [{ p: 'M10 24L90 24L90 78L10 78Z' }, { p: 'M10 24L50 54L90 24' }],
    arrow: [{ p: 'M10 52C34 46 58 50 84 50' }, { p: 'M64 32L86 50L64 68' }],
    chat: [{ p: 'M12 18L88 18L88 62L48 62L30 80L34 62L12 62Z' }, { p: 'M30 34L70 34M30 46L58 46', w: .8 }],
    spark: [{ p: 'M50 6C54 38 62 46 94 50C62 54 54 62 50 94C46 62 38 54 6 50C38 46 46 38 50 6Z', fill: 1 }],
    weather: [{ c: [34, 34, 36], fill: 1, fc: 'hl-yellow' }, { p: 'M34 4L34 10M6 34L12 34M14 14L18 18M54 14L50 18', w: .8 }, { p: 'M34 72C18 72 18 52 33 50C33 34 53 30 59 43C65 32 86 36 83 52C98 53 96 72 81 72Z', fill: 1 }, { p: 'M42 80L38 92M58 80L54 92M74 80L70 92', w: .8 }],
    umbrella: [{ p: 'M8 52C8 22 92 22 92 52C82 46 72 46 62 52C56 46 44 46 38 52C28 46 18 46 8 52Z', fill: 1 }, { p: 'M50 52L50 84C50 94 38 94 38 84' }, { p: 'M50 22L50 15' }],
    globe: [{ c: [50, 50, 80], fill: 1 }, { p: 'M50 10C30 30 30 70 50 90C70 70 70 30 50 10' }, { p: 'M10 50L90 50M18 30L82 30M18 70L82 70', w: .8 }],
    eye: [{ p: 'M6 50C26 22 74 22 94 50C74 78 26 78 6 50Z' }, { c: [50, 50, 30], fill: 1 }, { c: [50, 50, 9], solid: 1 }],
    wrench: [{ p: 'M64 8C50 10 44 24 50 34L12 72C6 78 14 92 24 86L62 50C72 56 88 50 92 36L80 38L70 30L72 16Z', fill: 1 }],
    magnifier: [{ c: [42, 42, 54], fill: 1 }, { p: 'M62 62L90 90', w: 1.6 }, { p: 'M30 42L39 52L55 32' }],
    briefcase: [{ p: 'M10 34L90 34L90 84L10 84Z', fill: 1 }, { p: 'M38 34L38 22L62 22L62 34' }, { p: 'M10 54L90 54' }, { p: 'M46 50L54 50L54 60L46 60Z' }],
    flask: [{ p: 'M30 66L70 66L82 82C86 88 82 92 76 92L24 92C18 92 14 88 18 82Z', fill: 1 }, { p: 'M38 8L62 8M44 8L44 38L18 82C14 88 18 92 24 92L76 92C82 92 86 88 82 82L56 38L56 8' }, { c: [44, 79, 8] }, { c: [59, 84, 5] }],
    clapper: [{ p: 'M12 46L88 46L88 88L12 88Z', fill: 1 }, { p: 'M10 28L84 14L88 32L14 46Z' }, { p: 'M30 24L38 40M50 20L58 36M70 16L78 32', w: .9 }],
    swirl: [{ p: 'M50 50C50 44 58 44 58 50C58 58 44 60 42 50C40 38 60 34 66 48C72 64 50 74 38 64C24 52 34 26 56 26C78 28 86 52 78 66', w: .9 }],
    squiggle: [{ p: 'M4 50C14 30 22 70 32 50C42 30 50 70 60 50C70 30 78 70 88 50L96 46' }],
    compass: [{ p: 'M50 4L50 13' }, { c: [50, 20, 13] }, { p: 'M46 28L24 92M54 28L76 92' }, { p: 'M16 78C34 96 66 96 84 78', w: .8 }],
    geometry: [{ c: [50, 52, 80], fill: 1 }, { p: 'M50 12L85 72L15 72Z' }, { p: 'M50 12L50 72', w: .7 }],
    books: [{ p: 'M12 68L88 68L88 88L12 88Z', fill: 1 }, { p: 'M18 48L82 48L82 68L18 68Z' }, { p: 'M26 28L74 28L74 48L26 48Z', fill: 1 }],
    pencil: [{ p: 'M16 84L24 60L72 12L88 28L40 76Z', fill: 1 }, { p: 'M16 84L24 60L40 76Z' }, { p: 'M64 20L80 36' }],
    plane: [{ p: 'M6 52L94 14L66 88L50 60Z', fill: 1 }, { p: 'M94 14L50 60' }],
    rocket: [{ p: 'M50 6C66 20 72 42 66 70L34 70C28 42 34 20 50 6Z', fill: 1 }, { c: [50, 36, 16] }, { p: 'M35 52L18 74L34 70Z' }, { p: 'M65 52L82 74L66 70Z' },
      { p: 'M42 72C42 84 47 88 50 96C53 88 58 84 58 72', fill: 1, fc: 'hl-orange' }],
    chip: [{ p: 'M26 26L74 26L74 74L26 74Z', fill: 1 }, { p: 'M40 40L60 40L60 60L40 60Z' }, { p: 'M36 26L36 13M50 26L50 13M64 26L64 13M36 74L36 87M50 74L50 87M64 74L64 87M26 36L13 36M26 50L13 50M26 64L13 64M74 36L87 36M74 50L87 50M74 64L87 64', w: .8 }],
    mathscene: { vb: [300, 210], shapes: [
      { c: [112, 92, 124] }, { p: 'M112 30L166 124L58 124Z', fill: 1, fc: 'hl-blue' }, { p: 'M112 30L112 124', w: .7 }, { p: 'M74 124C76 114 70 108 66 106', w: .7 },
      { c: [236, 38, 16] }, { p: 'M236 22L236 10' }, { p: 'M231 50L200 134M241 50L268 130' }, { p: 'M170 126C190 148 220 152 246 142', w: .8 },
      { p: 'M18 178L282 168L284 192L20 202Z', fill: 1, fc: 'hl-yellow' },
      { p: 'M40 177L40 186M62 176L62 182M84 175L84 184M106 174L106 180M128 174L128 183M150 173L150 179M172 172L172 181M194 171L194 177M216 170L216 179M238 170L238 176M260 169L260 178', w: .6 }
    ] },
    mailbox: { vb: [200, 230], shapes: [
      { p: 'M58 80C58 44 142 44 142 80L142 206L58 206Z', fill: 1, fc: 'hl-pink' }, { p: 'M50 80L150 80', w: 1.2 }, { p: 'M50 92L150 92' },
      { p: 'M78 110L122 110L122 118L78 118Z' }, { p: 'M46 206L154 206L154 220L46 220Z' }, { p: 'M88 146L112 146L112 170L88 170Z', w: .7 },
      { p: 'M70 36L118 26L124 54L76 64Z', fill: 1, fc: 'hl-yellow' }, { p: 'M70 36L99 49L118 26', w: .8 }
    ] },
    desk: { vb: [300, 240], shapes: [
      { p: 'M70 8L230 8L230 100L70 100Z', fill: 1, fc: 'hl-blue' }, { p: 'M150 8L150 100M70 54L230 54', w: .8 },
      { c: [198, 32, 24], fill: 1, fc: 'hl-yellow' }, { p: 'M88 44C80 44 80 34 88 33C89 25 100 24 103 31C107 25 118 28 116 35C124 35 123 44 116 44Z' },
      { p: 'M62 104L238 104', w: 1.2 },
      { p: 'M4 222C80 218 220 225 296 220', w: 1.3 },
      { p: 'M10 220L34 220' },
      { p: 'M22 220L22 178L46 154' },
      { p: 'M38 146L62 137L68 161L47 168Z', fill: 1, fc: 'hl-yellow' },
      { p: 'M58 168L68 192M48 170L50 194', w: .7 },
      { p: 'M78 132L170 132L170 190L78 190Z', fill: 1, fc: 'hl-blue' },
      { p: 'M68 194L180 194L172 205L76 205Z' },
      { p: 'M88 144L122 144M88 154L146 154M88 164L136 164M88 174L112 174', w: .8 },
      { p: 'M190 176L218 176L215 214L193 214Z', fill: 1, fc: 'hl-orange' },
      { p: 'M218 183C232 183 232 203 216 205' },
      { p: 'M198 166C192 158 204 154 198 144M210 166C204 158 216 154 210 144', w: .8 },
      { p: 'M232 200L292 200L292 218L232 218Z', fill: 1, fc: 'hl-green' },
      { p: 'M238 184L288 184L288 200L238 200Z', fill: 1, fc: 'hl-pink' },
      { p: 'M252 166L272 166L268 184L256 184Z', fill: 1, fc: 'hl-orange' },
      { p: 'M262 166C252 150 244 152 240 140C252 140 260 152 262 166C264 150 272 140 284 138C282 152 272 156 262 166' }
    ] }
  };

  function drawIcon(svg) {
    var def = ICONS[svg.dataset.icon]; if (!def) return;
    var shapes = def.shapes || def, vb = def.vb || [100, 100];
    var px = box(svg)[0] || 60, k = px / vb[0], rc = rough.svg(svg), stroke = C[svg.dataset.stroke || 'black'], fill = C[svg.dataset.fill || ''] || null, sw = 1.75 / k;
    svg.setAttribute('viewBox', '0 0 ' + vb[0] + ' ' + vb[1]); clear(svg);
    function shape(sh, o) { return sh.c ? rc.circle(sh.c[0], sh.c[1], sh.c[2], o) : rc.path(sh.p, o); }
    if (svg.hasAttribute('data-pencil')) {
      // a light pencil sketch first, which the ink then goes over
      var g = el('g', { 'class': 'pencil' });
      shapes.forEach(function (sh, i) { g.appendChild(shape(sh, { seed: seedOf(svg) + 50 + i, stroke: 'rgba(105,108,114,.5)', strokeWidth: sw * .5, roughness: 2.4, bowing: 2.2, disableMultiStroke: true })); });
      svg.appendChild(g);
    }
    shapes.forEach(function (sh, i) {
      var o = { seed: seedOf(svg) + i, stroke: stroke, strokeWidth: sw * (sh.w || 1), roughness: 1.25, bowing: 1.2 };
      var fc = (sh.fc && C[sh.fc]) || fill;
      if (sh.solid) { o.fill = stroke; o.fillStyle = 'solid'; }
      else if (sh.fill && fc) { o.fill = fc; o.fillStyle = 'hachure'; o.hachureGap = Math.max(5, 6 / k); o.fillWeight = sw * 1.3; o.hachureAngle = -40 + (i % 3) * 25; }
      svg.appendChild(shape(sh, o));
    });
  }


  /* ---------- words written behind a pen nib ---------- */
  function wrapWords(node) {
    var words = [];
    (function walk(n) {
      Array.prototype.slice.call(n.childNodes).forEach(function (ch) {
        if (ch.nodeType === 3) {
          if (!ch.textContent.trim()) return;
          var frag = D.createDocumentFragment();
          ch.textContent.split(/(\s+)/).forEach(function (p) {
            if (!p) return;
            if (/^\s+$/.test(p)) frag.appendChild(D.createTextNode(p));
            else { var s = D.createElement('span'); s.className = 'w'; s.textContent = p; frag.appendChild(s); words.push(s); }
          });
          n.replaceChild(frag, ch);
        } else if (ch.nodeType === 1 && !ch.matches('svg, br, .rsvg')) walk(ch);
      });
    })(node);
    node._words = words; node.classList.add('ready');
    return words;
  }
  function planWrite(e) {
    var ws = e._words || [], fs = parseFloat(window.getComputedStyle(e).fontSize) || 18, per = clamp(fs * .44, 9, 34), t = 0, last = null, plan = [];
    ws.forEach(function (w) {
      var top = w.getBoundingClientRect().top, gap = last === null ? 0 : (Math.abs(top - last) > fs * .5 ? 120 : 38);
      last = top; t += gap;
      var d = clamp(w.textContent.length * per, 60, 700); plan.push({ w: w, s: t, d: d }); t += d;
    });
    return { plan: plan, total: Math.max(t, 1) };
  }
  var NIB = '<svg viewBox="0 0 26 26" aria-hidden="true"><path d="M3 23L6.5 14.5L18 3L23 8L11.5 19.5Z" fill="currentColor"/><path d="M3 23L9 17" stroke="#f4f1ea" stroke-width="1.1" stroke-linecap="round"/><circle cx="10.2" cy="15.8" r="1.25" fill="#f4f1ea"/><path d="M18 3L23 8" stroke="#8a8e96" stroke-width="2.4" stroke-linecap="round"/></svg>';
  var queue = [], pumping = false, lastPump = 0;
  function enqueue(e) { if (e._queued) return; e._queued = true; queue.push(e); if (!pumping) { pumping = true; lastPump = performance.now(); requestAnimationFrame(pump); } }
  function pump() {
    // about half of each frame: scrolling stays smooth at 60 or 120Hz, and the queue still drains quickly where frames
    // come slowly (Low Power Mode caps them at 30 a second; throttled and headless browsers go lower)
    var t0 = performance.now(), budget = clamp((t0 - lastPump) * .5, 4, 24); lastPump = t0;
    while (queue.length && performance.now() - t0 < budget) { var e = queue.shift(); e._queued = false; renderHand(e); }
    if (queue.length) requestAnimationFrame(pump); else pumping = false;
  }
  function flush(z) { queue = queue.filter(function (e) { if (!z || z.contains(e)) { e._queued = false; renderHand(e); return false; } return true; }); }
  function writeT(e, P, tl) {
    if (tl.instant) { if (tl.defer) enqueue(e); else renderHand(e); return null; }
    var svg = hwLayer(e); clear(svg);
    var items = [], total = 0;
    e._words.forEach(function (w, wi) {
      var ws = wordStrokes(w, e), path = null;
      ws.strokes.forEach(function (pts, si) {
        var L = 0; for (var k = 1; k < pts.length; k++) L += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]);
        var gap = si === 0 ? (wi === 0 ? 0 : 3.2) : 1;
        items.push({ wi: wi, pts: pts, opt: strokeOpt(ws.st, pts), color: ws.st.color, op: ws.st.op, gapW: gap, lenW: Math.max(L, 2) });
        total += gap + Math.max(L, 2);
      });
    });
    var acc = 0;
    items.forEach(function (it) { acc += it.gapW; it.a = acc / total; acc += it.lenW; it.b = acc / total; });
    var paths = {}, done = {}, cur = 0, nib = D.createElement('div');
    nib.className = 'nib'; nib.setAttribute('aria-hidden', 'true'); nib.innerHTML = NIB; nib.style.color = window.getComputedStyle(e).color; D.body.appendChild(nib);
    function pathFor(it) { if (!paths[it.wi]) { paths[it.wi] = el('path', { fill: it.color, 'fill-opacity': it.op, 'data-w': it.wi }); svg.appendChild(paths[it.wi]); } return paths[it.wi]; }
    return function (p) {
      var tip = null;
      while (cur < items.length && p >= items[cur].b) { var it = items[cur], prev = done[it.wi] || ''; done[it.wi] = (prev ? prev + ' ' : '') + outline(PF.getStroke(it.pts, it.opt)); pathFor(it).setAttribute('d', done[it.wi]); cur++; }
      if (cur < items.length && p > items[cur].a) {
        var c = items[cur], q = (p - c.a) / (c.b - c.a), k = Math.max(2, Math.ceil(q * c.pts.length)), part = c.pts.slice(0, k);
        var prev2 = done[c.wi] || ''; pathFor(c).setAttribute('d', (prev2 ? prev2 + ' ' : '') + outline(PF.getStroke(part, c.opt)));
        tip = part[part.length - 1];
      } else if (cur < items.length) tip = items[cur].pts[0];
      if (p >= 1 || cur >= items.length) { if (nib) { nib.parentNode && nib.parentNode.removeChild(nib); nib = null; } e._hwDone = true; return; }
      if (nib && tip) { var r = e.getBoundingClientRect(); nib.style.transform = 'translate(' + (r.left + tip[0] - 3).toFixed(1) + 'px,' + (r.top + tip[1] - 23).toFixed(1) + 'px)'; }
    };
  }

  /* ---------- real hand-lettering ----------
     Every letter is drawn as pen strokes (single-stroke letterforms from EMS Readability and EMS Allure),
     and every single letter is varied: its own slight rotation, size, slant, baseline drift and wobble, with
     pen pressure that swells mid-stroke. The real text stays in the page, invisible, underneath the ink, so
     wrapping, selection, copying, search and screen readers all still work. */
  var HS = window.HandScript;
  function resample(pts, step) {
    var out = [pts[0]];
    for (var i = 1; i < pts.length; i++) {
      var a = pts[i - 1], b = pts[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(L / step));
      for (var k = 1; k <= n; k++) out.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]);
    }
    return out;
  }
  function offsetIn(node, host) {
    var x = 0, y = 0, n = node;
    while (n && n !== host) { x += n.offsetLeft; y += n.offsetTop; n = n.offsetParent; }
    if (n === host) return [x, y];
    var a = node.getBoundingClientRect(), b = host.getBoundingClientRect(); return [a.left - b.left, a.top - b.top];
  }
  var styleCache = new WeakMap();
  // which stationery pen the text is written with: felt-tip for titles and headings, gel pen for notes, ballpoint otherwise
  function penOf(node) {
    var par = node.parentNode, st = styleCache.get(par);
    if (st) return st;
    var cs = window.getComputedStyle(par), fw = parseFloat(cs.fontWeight) || 400, fs = parseFloat(cs.fontSize) || 18;
    var felt = !!par.closest('.title, .title2, .huge, .h, .hub, .big');
    var gel = !felt && /caveat/i.test(cs.fontFamily);
    st = { color: cs.color, fs: fs, pen: felt ? 'felt' : gel ? 'gel' : 'ball', k: gel ? 1.02 : 1, mess: felt ? 1.9 : gel ? 1.5 : 1.2, slant: gel ? .16 : .07,
      size: felt ? Math.max(2.4, fs * (.082 + clamp((fw - 600) / 400, 0, 1) * .03)) : gel ? Math.max(1.2, fs * .066) : Math.max(1.05, fs * (.05 + clamp((fw - 400) / 400, 0, 1) * .045)),
      thin: felt ? .16 : gel ? .55 : .42, op: felt ? .96 : gel ? 1 : .9 };
    styleCache.set(par, st); return st;
  }
  // the pen strokes for one word, in the host's own coordinates; every letter is generated fresh (and seeded, so stable)
  function wordStrokes(w, host) {
    var st = penOf(w), fs = st.fs, s = fs * st.k, o = offsetIn(w, host), ww = w.offsetWidth, wh = w.offsetHeight;
    var R = rnd(seedOf(w)), chars = Array.from(w.textContent), gl = [], nat = 0, gap = .045;
    chars.forEach(function (c) { var g = HS.glyph(c, R, st.mess); gl.push(g); nat += (g ? g.w : .4) + gap; });
    var natPx = nat * s, sx = natPx > ww ? Math.max(.86, ww / natPx) : 1, extra = Math.max(0, ww - natPx * sx);
    var add = Math.min(extra / Math.max(1, chars.length), fs * .05), x = o[0] + (extra - add * chars.length) / 2;
    var base = o[1] + (wh - fs) / 2 + fs * .8, slope = (R() - .5) * .05, out = [], cx = 0, prevEnd = null, prevExit = false, joins = st.pen === 'felt' ? 0 : st.pen === 'gel' ? .42 : .3;
    gl.forEach(function (g) {
      if (!g) { cx += .4 * s * sx + add; prevEnd = null; return; }
      var gx0 = x + cx, adv = g.w * s * sx;
      var rot = (R() - .5) * .095 * st.mess, sc = 1 + (R() - .5) * .11, sh = st.slant + (R() - .5) * .13, dy = (R() - .5) * .06 * fs * st.mess + cx * slope;
      var cr = Math.cos(rot), sr = Math.sin(rot), lowEnd = null;
      g.s.forEach(function (stroke, gi) {
        var pts = resample(stroke.map(function (p) { return [p[0] * s * sx * sc, p[1] * s * sc]; }), Math.max(1.4, fs * .045)), n = pts.length;
        var P0 = pts.map(function (p, i) { var X = p[0] + p[1] * sh, Y = p[1], t = i / Math.max(1, n - 1);
          return [x + cx + X * cr - Y * sr, base - (X * sr + Y * cr) + dy, .38 + .3 * Math.sin(Math.PI * t) + (R() - .5) * .08]; });
        // keep only the points the rendered size needs (fewer points, same line)
        var minD = Math.max(1.1, fs * .035), P = [P0[0]];
        for (var pi = 1; pi < P0.length - 1; pi++) { var lp = P[P.length - 1]; if (Math.hypot(P0[pi][0] - lp[0], P0[pi][1] - lp[1]) >= minD) P.push(P0[pi]); }
        if (P0.length > 1) P.push(P0[P0.length - 1]);
        n = P.length;
        // (only from a letter that leaves on its right, into a letter that starts on its left: joining from the stem foot
        //  of r, b, p, s or x runs under that letter and closes it up, so r reads as c; joining into the top of o, a, d, g,
        //  q, c or s cuts through its bowl)
        if (gi === 0 && prevEnd && joins && R() < joins && prevExit && g.s[0][0][0] <= g.w * .36) {
          // a quick hairline join from the last letter, as fast handwriting does
          var s0 = P[0], dxj = s0[0] - prevEnd[0];
          if (dxj > -fs * .05 && dxj < fs * .45 && prevEnd[1] > base - fs * .22 && s0[1] > base - fs * .58) {
            var mx = (prevEnd[0] + s0[0]) / 2, my = Math.max(prevEnd[1], s0[1]) + fs * .04, Jn = [];
            for (var q = 0; q <= 8; q++) { var tq = q / 8, uq = 1 - tq; Jn.push([uq * uq * prevEnd[0] + 2 * uq * tq * mx + tq * tq * s0[0], uq * uq * prevEnd[1] + 2 * uq * tq * my + tq * tq * s0[1], .24]); }
            out.push(Jn);
          }
        }
        out.push(P);
        if (!lowEnd || P[P.length - 1][1] > lowEnd[1]) lowEnd = P[P.length - 1];
        if (st.pen === 'felt' && n > 5 && R() < .32) {
          var ox = (R() - .5) * st.size * .55, oy = (R() - .5) * st.size * .55, a0 = Math.floor(n * R() * .3), a1 = n - Math.floor(n * R() * .3);
          out.push(P.slice(a0, Math.max(a0 + 2, a1)).map(function (q) { return [q[0] + ox, q[1] + oy, q[2] * .75]; }));
        }
      });
      prevEnd = lowEnd; prevExit = !!lowEnd && lowEnd[0] >= gx0 + adv * .55;
      cx +=(g.w + gap + (R() - .5) * .045 * st.mess) * s * sx + add;
    });
    if (w.closest('.xo')) {
      var y0 = base - fs * .2, x0 = x - fs * .06, x1 = x + cx + fs * .02, lines = R() < .5 ? 1 : 2;
      for (var li = 0; li < lines; li++) { var P2 = []; for (var k = 0; k <= 12; k++) { var t = k / 12; P2.push([x0 + (x1 - x0) * t, y0 + li * fs * .13 + Math.sin(t * 9 + li * 2) * fs * .035 + (R() - .5) * fs * .02, .55]); } out.push(P2); }
    }
    return { strokes: out, st: st };
  }
  function strokeOpt(st, pts) {
    var L = 0; for (var i = 1; i < pts.length; i++) L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    if (L < st.size * 2.6) return { size: st.size * 1.3, thinning: 0, smoothing: .5, streamline: .2, simulatePressure: false, last: true };
    // perfect-freehand collapses a short tapered stroke to a line with no width (a t's cross vanishes, so t reads as l);
    // short strokes get round ends instead, and tapers never take more than about two thirds of a stroke
    var tp = st.pen !== 'felt' && L >= 3.5 + st.size * 2;
    return { size: st.size, thinning: st.thin, smoothing: .55, streamline: .28, simulatePressure: false, start: { taper: tp ? Math.min(st.size * 1.4, L * .28) : 0, cap: true }, end: { taper: tp ? Math.min(st.size * 2, L * .36) : 0, cap: true }, last: true };
  }
  function hwLayer(host) {
    if (window.getComputedStyle(host).position === 'static') host.style.position = 'relative';
    var svg = host._hwsvg;
    if (!svg) { svg = el('svg', { 'class': 'hw', 'aria-hidden': 'true', focusable: 'false' }); host.appendChild(svg); host._hwsvg = svg; }
    svg.setAttribute('width', Math.max(1, host.offsetWidth)); svg.setAttribute('height', Math.max(1, host.offsetHeight));
    return svg;
  }
  // draw a host's text, all at once
  function renderHand(host) {
    if (!host._words) wrapWords(host);
    if (!host.offsetWidth) return;
    if (!host._hwsvg && window.getComputedStyle(host).position === 'static') host.style.position = 'relative';
    // measure every word first, then write all the ink at once: one layout per host, not one per word
    var inks = host._words.map(function (w) {
      var ws = wordStrokes(w, host);
      return ws.strokes.length ? { st: ws.st, d: ws.strokes.map(function (pts) { return outline(PF.getStroke(pts, strokeOpt(ws.st, pts))); }).join(' ') } : null;
    });
    var svg = hwLayer(host), frag = D.createDocumentFragment(); clear(svg);
    inks.forEach(function (k, i) { if (k) frag.appendChild(el('path', { fill: k.st.color, 'fill-opacity': k.st.op, 'data-w': i, d: k.d })); });
    svg.appendChild(frag);
    host._hwDone = true;
  }

  /* ---------- annotations ---------- */
  function mark(e) {
    if (e._rn) return e._rn;
    var type = e.dataset.mark, par = e.parentElement;
    if (par && window.getComputedStyle(par).position === 'static') par.style.position = 'relative';
    e._rn = RN.annotate(e, { type: type, color: MARK[e.dataset.color || 'red'], animate: !reduced,
      strokeWidth: parseFloat(e.dataset.sw || (type === 'highlight' ? 1 : 2)),
      padding: parseFloat(e.dataset.pad || (type === 'circle' ? 8 : type === 'underline' ? 2 : 5)),
      iterations: parseInt(e.dataset.iter || (type === 'circle' || type === 'box' ? 2 : 1), 10),
      animationDuration: 600, multiline: true });
    return e._rn;
  }
  function showMark(a, tl) {
    a.animate = !tl.instant && !reduced;
    a.animationDuration = Math.round(clamp(620 / (BASE * boost()) * 2, 90, 480));
    a.show();
  }

  /* ---------- positional ink: mind-map branches, the timeline, the harness arrows ---------- */
  function rel(r, b) { return { l: r.left - b.left, t: r.top - b.top, r: r.right - b.left, b: r.bottom - b.top, cx: (r.left + r.right) / 2 - b.left, cy: (r.top + r.bottom) / 2 - b.top }; }
  function edgeTowards(from, to, pad) {
    var dx = to.cx - from.cx, dy = to.cy - from.cy, hw = (from.r - from.l) / 2 + pad, hh = (from.b - from.t) / 2 + pad;
    var k = Math.min(hw / (Math.abs(dx) || 1e-6), hh / (Math.abs(dy) || 1e-6));
    return [from.cx + dx * k, from.cy + dy * k];
  }
  function branchT(node) {
    var mind = node.closest('.mind'), svg = mind.querySelector('.branches'), hub = mind.querySelector('.hub');
    var b = mind.getBoundingClientRect(), H = rel(hub.getBoundingClientRect(), b), N = rel(node.getBoundingClientRect(), b);
    var single = window.getComputedStyle(mind).gridTemplateColumns.trim().split(/\s+/).length === 1;
    var a = edgeTowards(H, N, 10), z = edgeTowards(N, H, 12);
    if (single) { a = [N.l - 40, N.t - 2]; z = [N.l - 8, N.t + 28]; }
    var ic = node.querySelector('[data-icon]'), col = (ic && C[ic.dataset.stroke]) || C.black;
    var bend = (N.cx < H.cx) === (N.cy < H.cy) ? .16 : -.16;
    return arrowT(svg, a, z, col, single ? .3 : bend, 2.8);
  }
  function drawAllBranches() { $$('.mind').forEach(function (m) { clear(m.querySelector('.branches')); $$('[data-branch]', m).forEach(function (n) { branchT(n)(1); }); }); }
  function tlGeometry(zone) {
    var b = zone.getBoundingClientRect();
    return $$('.dot', zone).map(function (d) { var r = d.getBoundingClientRect(); return [(r.left + r.right) / 2 - b.left, (r.top + r.bottom) / 2 - b.top]; });
  }
  function tlLineT(zone) {
    var svg = zone.querySelector('.tl-ink'), P = tlGeometry(zone); clear(svg); if (P.length < 2) return null;
    var R = rnd(seedOf(zone)), pts = [], vertical = Math.abs(P[1][0] - P[0][0]) < Math.abs(P[1][1] - P[0][1]);
    var lead = vertical ? [P[0][0], P[0][1] - 40] : [P[0][0] - 60, P[0][1]], tail = vertical ? [P[P.length - 1][0], P[P.length - 1][1] + 40] : [P[P.length - 1][0] + 60, P[P.length - 1][1]];
    var all = [lead].concat(P, [tail]);
    for (var i = 0; i < all.length - 1; i++) {
      var a = all[i], c = all[i + 1], mid = [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2], off = (R() - .5) * (vertical ? 16 : 26);
      pts = pts.concat(quad(a, vertical ? [mid[0] + off, mid[1]] : [mid[0], mid[1] + off], c, 14).slice(i ? 1 : 0));
    }
    pool(svg, pts[0][0], pts[0][1], 2.2, C.black);
    return inkT(inkPath(svg, C.black, .85), pts, { size: 2.6, thinning: .35, smoothing: .5, streamline: .4, simulatePressure: false, start: { taper: 10 }, end: { taper: 14 }, last: true });
  }
  function tlDotT(zone, li) {
    var svg = zone.querySelector('.tl-ink'), b = zone.getBoundingClientRect(), d = li.querySelector('.dot').getBoundingClientRect();
    var cx = (d.left + d.right) / 2 - b.left, cy = (d.top + d.bottom) / 2 - b.top, first = li === li.parentNode.firstElementChild;
    var g = rough.svg(svg).circle(cx, cy, first ? 22 : 18, { seed: seedOf(li), stroke: first ? C.red : C.black, strokeWidth: 1.9, roughness: 1.1, fill: first ? 'rgba(211,48,43,.85)' : '#fffdf7', fillStyle: 'solid' });
    svg.appendChild(g); hidePaths(g);
    return drawT(planDraw(g));
  }
  function drawTimelineStatic(zone) { var u = tlLineT(zone); if (u) u(1); $$('[data-tl]', zone).forEach(function (li) { tlDotT(zone, li)(1); }); }
  function harnessArrowT(lbl) {
    var sk = lbl.closest('.sketch'), svg = sk.querySelector('.sketch-ink'), b = sk.getBoundingClientRect();
    var L = rel(lbl.getBoundingClientRect(), b), Hn = rel(sk.querySelector('.harness').getBoundingClientRect(), b);
    var col = lbl.classList.contains('blue') ? C.blue : lbl.classList.contains('red') ? C.red : C.black;
    return arrowT(svg, edgeTowards(L, Hn, 6), edgeTowards(Hn, L, 16), col, (L.cy < Hn.cy) ? -.2 : .2);
  }
  function drawSketchStatic(sk) { clear(sk.querySelector('.sketch-ink')); $$('.lbl', sk).forEach(function (l) { harnessArrowT(l)(1); }); }

  /* ================= choreography: each region becomes a list of steps on its own clock ================= */
  var WRAP = /^(box|circle|loop)$/;
  function build(z) {
    var tl = new TL(), flows = []; tl.z = z;
    function walk(node, t) {
      var join = t;
      Array.prototype.slice.call(node.children).forEach(function (c) {
        if (c.matches('svg.patch, svg.rsvg, svg.branches, svg.sketch-ink, svg.tl-ink, .nib')) return;
        if (c.hasAttribute('data-track')) { join = Math.max(join, walk1(c, t)); t += parseInt(c.dataset.stagger || 260, 10); return; }
        t = walk1(c, Math.max(t, join));
      });
      return Math.max(t, join);
    }
    function walk1(c, t) {
      if (c.hasAttribute('data-drop')) { tl.add(t, 0, function (tl) { if (tl.instant) c.classList.add('now'); c.classList.add('on'); }); t += 200; }
      if (c.matches('svg[data-swash]')) { tl.add(t, 650, function () { c._done = true; return swashT(c); }); t += 450; }
      if (c.hasAttribute('data-branch')) { tl.add(t, 580, function () { return branchT(c); }); t += 540; }
      if (c.hasAttribute('data-tl')) { tl.add(t, 380, function () { return tlDotT(z, c); }); t += 380; }
      if (c.matches('ol.tl')) { tl.add(t, 950, function () { return tlLineT(z); }); t += 600; }
      if (c.matches('svg[data-smudge], svg[data-blot]')) { tl.add(t, 0, function () { c.classList.add('on'); }); return t; }
      if (c.matches('svg[data-ink="trail"]')) { tl.add(t, 1100, function () { c._done = true; return trailT(c); }); t += 850; }
      if (c.matches('svg[data-icon]')) { var pl = planDraw(c, parseFloat(c.dataset.speed) || 2); tl.add(t, pl.total, function () { return drawT(pl); }); t += Math.min(pl.total, 900) + 50; }
      if (c.matches('svg[data-tally]')) { tl.add(t, 520, function () { return tallyT(c); }); t += 600; }
      if (c.matches('svg[data-ink="logo"]')) { tl.add(t, 1290, function () { return logoT(c); }); t += 1250; }
      if (c.matches('svg[data-ink="arrow"]')) { tl.add(t, 580, function () { c._done = true; return boxArrowT(c); }); t += 560; }
      if (c.matches('svg.flow')) { flows.push(c); return t; }
      if (c.hasAttribute('data-write')) {
        $$('svg[data-icon]', c).forEach(function (ic) { var pli = planDraw(ic); tl.add(t, pli.total, function () { return drawT(pli); }); t += Math.min(pli.total, 650) + 40; });
        var P = planWrite(c); tl.add(t, P.total, function (tl) { return writeT(c, P, tl); }); t += P.total + 90;
        if (c.classList.contains('lbl')) { tl.add(t, 580, function () { return harnessArrowT(c); }); t += 560; }
        (c.hasAttribute('data-mark') ? [c] : []).concat($$('[data-mark]', c)).forEach(function (m) { var a = mark(m); tl.add(t, 0, function (tl) { showMark(a, tl); }); t += 300; });
      } else {
        t = walk(c, t);
        if (c.hasAttribute('data-mark')) { var a2 = mark(c); tl.add(t, 0, function (tl) { showMark(a2, tl); }); t += 300; }
      }
      if (c.hasAttribute('data-rough') && WRAP.test(c.dataset.rough) && c._rsvg) {
        var pl2 = planDraw(c._rsvg); tl.add(t, pl2.total, function () { c._drawnAt = 1; return drawT(pl2); }); t += Math.min(pl2.total, 800) + 50;
      }
      return t;
    }
    var end = walk(z, 60);
    flows.forEach(function (f, i) { tl.add(end + i * 200, 870, function () { f._done = true; return flowT(f); }); });
    return tl;
  }

  /* ---------- which regions play, and when ---------- */
  var zones = [];
  function play(z, instant) {
    if (!z._tl) { z._tl = build(z); if (instant) { z._tl.finish(); return; } running.push(z._tl); kick(); }
    else if (instant) z._tl.finish();
  }
  function enter(z) {
    // anything above that was jumped over (a link, a restored scroll position, a fast fling) is finished at once,
    // so scrolling back up never shows a half-drawn region
    for (var i = 0, idx = zones.indexOf(z); i < idx; i++) if (zones[i].getBoundingClientRect().bottom <= 0) play(zones[i], true);
    flush(z);
    play(z, false);
  }
  function leave(z) { if (z._tl && !z._tl.done) { z._tl.defer = true; z._tl.finish(); } }

  /* ================= setup ================= */
  function setupStatic() {
    $$('[data-write]').forEach(function (e) { wrapWords(e); renderHand(e); });
    $$('[data-rough]').forEach(function (h) { drawHost(h); h._drawnAt = 1; });
    $$('[data-icon]').forEach(drawIcon);
    $$('svg[data-ink="logo"], svg[data-ink="logo-static"]').forEach(function (s) { logoT(s)(1); });
    [[boxArrowT, 'svg[data-ink="arrow"]'], [swashT, 'svg[data-swash]'], [tallyT, 'svg[data-tally]'], [flowT, 'svg.flow'], [trailT, 'svg[data-ink="trail"]']].forEach(function (pair) {
      $$(pair[1]).forEach(function (s) { var u = pair[0](s); if (u) u(1); });
    });
    $$('svg[data-smudge]').forEach(function (s) { smudge(s); s.classList.add('on'); });
    $$('svg[data-blot]').forEach(function (s) { blot(s); s.classList.add('on'); });
    drawAllBranches();
    $$('.zone.path').forEach(drawTimelineStatic);
    $$('.sketch').forEach(drawSketchStatic);
    $$('[data-mark]').forEach(function (m) { var a = mark(m); a.animate = false; a.show(); });
    $$('[data-drop]').forEach(function (d) { d.classList.add('on', 'now'); });
    zones.forEach(function (z) { z._tl = new TL(); z._tl.done = true; });
  }
  function setupMotion() {
    $$('[data-write]').forEach(wrapWords);
    $$('[data-rough]').forEach(function (h) { drawHost(h); if (h.closest('.zone') && WRAP.test(h.dataset.rough)) hidePaths(h._rsvg); else h._drawnAt = 1; });
    $$('[data-icon]').forEach(function (s) { drawIcon(s); hidePaths(s); });
    $$('svg[data-ink="logo-static"]').forEach(function (s) { logoT(s)(1); });
    $$('svg[data-smudge]').forEach(smudge);
    $$('svg[data-blot]').forEach(blot);
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) enter(e.target); else leave(e.target); });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0 });
    zones.forEach(function (z) { io.observe(z); });
    // arriving part-way down (a link to #section, a restored scroll position): finish everything above at once
    var above = function () { zones.forEach(function (z) { if (z.getBoundingClientRect().bottom <= 0) play(z, true); }); };
    above(); requestAnimationFrame(above); window.addEventListener('load', above);
    // focus (keyboard, find-in-page) or printing reveals everything at once
    D.addEventListener('focusin', function (e) { var z = e.target.closest && e.target.closest('.zone'); if (z) { play(z, true); flush(z); } });
    window.addEventListener('beforeprint', function () { zones.forEach(function (z) { play(z, true); }); flush(null); });
  }

  // keep drawings fitted when the layout changes size; a region still playing is finished first
  function watch() {
    if (!('ResizeObserver' in window)) return;
    var ro = new ResizeObserver(function (es) {
      es.forEach(function (e) {
        var x = e.target, sz = x.offsetWidth + 'x' + x.offsetHeight;
        if (x._rs === undefined) {
          x._rs = sz;
          // a sticky note's paper drawn at a size the layout has since left is redrawn (the first observation used to keep it)
          if (x._size && x._size !== sz && x.dataset.rough === 'note') drawHost(x, 0);
          return;
        }
        if (x._rs === sz) return;
        x._rs = sz;
        var z = x.classList.contains('zone') ? x : x.closest('.zone');
        if (z && z._tl && !z._tl.done) z._tl.finish();
        if (z) flush(z);
        if (x.hasAttribute('data-rough')) { drawHost(x, 0); if (!reduced && z && !z._tl && WRAP.test(x.dataset.rough)) hidePaths(x._rsvg); }
        if (x.classList.contains('zone') && x._tl) {
          $$('[data-write]', x).forEach(function (h) { if (h._hwDone) renderHand(h); });
          if (x.classList.contains('path')) drawTimelineStatic(x);
          [[flowT, 'svg.flow'], [swashT, 'svg[data-swash]'], [boxArrowT, 'svg[data-ink="arrow"]'], [trailT, 'svg[data-ink="trail"]']].forEach(function (pair) {
            $$(pair[1], x).forEach(function (s) { var u = pair[0](s); if (u) u(1); });
          });
          $$('svg[data-smudge]', x).forEach(smudge);
          if ($$('.mind', x).length) drawAllBranches();
          $$('.sketch', x).forEach(drawSketchStatic);
        }
      });
    });
    $$('[data-rough], .zone').forEach(function (x) { ro.observe(x); });
  }

  /* ---------- navigation, hover boil, CV note ---------- */
  function nav() {
    var links = $$('.nav a'), current = null;
    var spy = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        if (!e.isIntersecting) return;
        var a = links.filter(function (l) { return l.getAttribute('href') === '#' + e.target.id; })[0] || null;
        if (a === current) return;
        if (current && current._rn) current._rn.hide();
        current = a;
        if (a) { if (!a._rn) a._rn = RN.annotate(a, { type: 'underline', color: MARK.red, strokeWidth: 2.2, padding: 0, animationDuration: 380, animate: !reduced }); a._rn.show(); }
      });
    }, { rootMargin: '-45% 0px -50% 0px' });
    $$('.zone').forEach(function (z) { spy.observe(z); });

    var btn = D.querySelector('.pages-btn'), idx = D.getElementById('index');
    function setOpen(o) {
      btn.setAttribute('aria-expanded', String(o)); idx.hidden = !o;
      if (o) { drawHost(idx.querySelector('[data-rough]'), 0); $$('[data-hand]', idx).forEach(renderHand); var f = idx.querySelector('a'); if (f) f.focus(); }
    }
    btn.addEventListener('click', function () { setOpen(idx.hidden); });
    $$('a', idx).forEach(function (a) { a.addEventListener('click', function () { setOpen(false); }); });
    D.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !idx.hidden) { setOpen(false); btn.focus(); } });
    D.addEventListener('click', function (e) { if (!idx.hidden && !idx.contains(e.target) && !btn.contains(e.target)) setOpen(false); });

    if (fine && !reduced) {
      $$('[data-boil]').forEach(function (h) {
        var k = 0, timer = null;
        h.addEventListener('pointerenter', function () { if (!h._drawnAt) return; clearInterval(timer); timer = setInterval(function () { k = (k % 3) + 1; drawHost(h, k * 101); }, 130); });
        h.addEventListener('pointerleave', function () { clearInterval(timer); timer = null; if (h._drawnAt) drawHost(h, 0); });
      });
      $$('.links a, .index-card a, .lnk').forEach(function (a) {
        var an = null;
        a.addEventListener('pointerenter', function () { if (!an) an = RN.annotate(a, { type: 'underline', color: MARK.orange, strokeWidth: 2.4, padding: 1, animationDuration: 300 }); an.show(); });
        a.addEventListener('pointerleave', function () { if (an) an.hide(); });
      });
    }
    if (window.__DEMO__) {
      var toast = D.querySelector('.toast'), tt;
      $$('[data-cv]').forEach(function (a) { a.addEventListener('click', function (e) { e.preventDefault(); toast.hidden = false; renderHand(toast); clearTimeout(tt); tt = setTimeout(function () { toast.hidden = true; }, 2600); }); });
    }
  }


  function reveal(z) {
    if (!z) return;
    $$('[data-write]', z).forEach(function (e) { e.classList.add('ready'); });
    $$('[data-write]', z).forEach(function (e) { try { renderHand(e); } catch (x) { D.documentElement.classList.remove('hw-on'); } });
    $$('path', z).forEach(function (p) { p.style.strokeDashoffset = 0; p.style.opacity = ''; });
    $$('[data-drop], svg[data-smudge], svg[data-blot]', z).forEach(function (d) { d.classList.add('on', 'now'); });
    $$('.nib').forEach(function (n) { n.parentNode.removeChild(n); });
  }
  function failsafe() { D.documentElement.classList.remove('hw-on'); $$('[data-write]').forEach(function (e) { e.classList.add('ready'); $$('.w', e).forEach(function (w) { w.classList.add('wd'); }); }); $$('[data-drop]').forEach(function (d) { d.classList.add('on', 'now'); }); }
  var started = false;
  function start() {
    if (started) return; started = true;
    try {
      if (!rough || !RN || !PF || !window.HandScript) throw new Error('drawing libraries missing');
      zones = $$('.zone');
      $$('.bar [data-rough], .pages-btn[data-rough]').forEach(function (h) { drawHost(h); });
      D.documentElement.classList.add('hw-on'); $$('[data-hand]').forEach(renderHand);
      if (reduced) setupStatic(); else setupMotion();
      watch(); nav();
      var rt = null; window.addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(function () { $$('[data-hand]').forEach(function (h) { if (h.offsetWidth) renderHand(h); }); }, 150); });
      if (!reduced) requestAnimationFrame(function () { D.documentElement.classList.add('smooth'); });
    } catch (err) { failsafe(); if (window.console) console.warn(err); }
  }
  if (D.fonts && D.fonts.ready) { D.fonts.ready.then(start); setTimeout(start, 2500); } else window.addEventListener('load', start);
})();
