#!/usr/bin/env python3
"""Draws the static ink of the writing pages with the landing page's own pens.

The landing page draws everything live. The writing pages are for reading, so their ink is drawn once, here, and
saved as small SVG files. This script opens the landing page (with reduced motion, so it draws everything at once),
lifts the logo and doodles exactly as drawn there, then uses the same libraries to draw the rest:

  site/assets/ink/logo.svg              the integral-sign logo
  site/assets/ink/doodle-<name>.svg     landing-page doodles, for the article cards (front matter: doodle: <name>)
  site/assets/ink/rule.svg              the title underline (used as a mask, so CSS picks the colour)
  site/assets/ink/under-red.svg         a red underline, drawn in under list titles on hover
  site/assets/ink/strike.svg            the scribble through a crossed-out word
  site/assets/ink/under-1..3.svg        heading underlines (masks)
  site/assets/ink/link.svg              the wavy link underline, a seamless tile (blue)
  site/assets/ink/mark.svg              a highlighter swash (yellow)
  site/assets/ink/loop.svg              a loop for note numbers (blue)
  site/assets/ink/squiggle.svg          the section divider (pencil)
  site/assets/ink/tick.svg              the tick for the current section in the contents (red)
  site/assets/ink/curl.svg              a curly arrow (red)
  site/assets/ink/frame.svg             a sketched box, drawn twice over (a border-image: corners fixed, sides stretch)
  site/assets/ink/loop-1..3.svg         a hand-drawn loop round a word (border-image: the ends fixed, the middle stretches)
  site/assets/ink/loop-blue.svg         the same loop in blue, over a sky-blue wash, for links drawn as buttons

Article figures (diagrams, labelled sketches) are drawn by tools/make_figure.py, which uses the same pens (HELPERS_JS).

Usage:
  pip install playwright && python -m playwright install chromium
  python tools/make_ink.py
"""
import functools, http.server, pathlib, re, socketserver, threading

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
SITE = ROOT / 'site'
INK = SITE / 'assets' / 'ink'
DOODLES = ['pencil', 'plane', 'paper', 'magnifier', 'rocket', 'books', 'chip', 'wrench', 'flask', 'globe', 'trophy', 'heart', 'eye', 'swirl', 'spark', 'weather']

HELPERS_JS = r"""
// the landing page's pens, for drawing static ink: perfect-freehand lines, handwritten words, Rough.js shapes
window.INK = (function () {
  function rnd(seed) { return function () { seed = (seed + 0x6D2B79F5) | 0; var t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function f(v) { return (Math.round(v * 10) / 10).toString(); }
  function outline(pts) {
    if (pts.length < 2) return '';
    var d = ['M', f(pts[0][0]), f(pts[0][1]), 'Q'];
    for (var i = 0; i < pts.length; i++) { var a = pts[i], b = pts[(i + 1) % pts.length]; d.push(f(a[0]), f(a[1]), f((a[0] + b[0]) / 2), f((a[1] + b[1]) / 2)); }
    d.push('Z'); return d.join(' ');
  }
  function simplify(P, tol) {   // Ramer-Douglas-Peucker on a closed outline: same shape, a fraction of the points
    if (P.length < 8) return P;
    var keep = new Uint8Array(P.length); keep[0] = keep[P.length - 1] = 1;
    (function rdp(a, b) {
      var ax = P[a][0], ay = P[a][1], dx = P[b][0] - ax, dy = P[b][1] - ay, L = Math.hypot(dx, dy) || 1, best = 0, bi = -1;
      for (var i = a + 1; i < b; i++) { var dd = Math.abs((P[i][0] - ax) * dy - (P[i][1] - ay) * dx) / L; if (dd > best) { best = dd; bi = i; } }
      if (best > tol) { keep[bi] = 1; rdp(a, bi); rdp(bi, b); }
    })(0, P.length - 1);
    return P.filter(function (_, i) { return keep[i]; });
  }
  function line(pts, o) { return outline(simplify(PF.getStroke(pts, Object.assign({ simulatePressure: false, last: true, smoothing: .6, streamline: .35 }, o)), .22)); }
  function curve(n, fn) { var P = []; for (var i = 0; i <= n; i++) P.push(fn(i / n)); return P; }
  function svg(w, h, body, extra) { return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + w + ' ' + h + '"' + (extra || '') + '>' + body + '</svg>'; }
  function path(d, fill, op) { return '<path d="' + d + '" fill="' + fill + '"' + (op ? ' fill-opacity="' + op + '"' : '') + '/>'; }

  // handwritten words, the way the landing page writes them (for labels inside figures)
  function hand(text, x, y, size, seed, pen) {
    pen = pen || {};
    var R = rnd(seed || 7), out = [], cx = x, mess = pen.mess || 1.1, slant = pen.slant || .08, ps = size * (pen.k || .058);
    Array.from(text).forEach(function (ch) {
      if (ch === ' ') { cx += size * .3; return; }
      var g = HandScript.glyph(ch, R, mess); if (!g) { cx += size * .4; return; }
      var dy = (R() - .5) * size * .04;
      g.s.forEach(function (st) {
        var P = st.map(function (p, i) { var t = i / Math.max(1, st.length - 1); return [cx + (p[0] + p[1] * slant) * size, y - p[1] * size + dy, .4 + .3 * Math.sin(Math.PI * t)]; });
        var L = 0; for (var i = 1; i < P.length; i++) L += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]);
        out.push(L < ps * 2.6 ? line(P, { size: ps * 1.3, thinning: 0 }) : line(P, { size: ps, thinning: .42, start: { taper: Math.min(ps * 1.4, L * .28) }, end: { taper: Math.min(ps * 2, L * .36) } }));
      });
      cx += (g.w + .05) * size;
    });
    return { d: out.join(' '), w: cx - x };
  }

  var C = { black: '#1b1d22', blue: '#2347b5', red: '#d3302b', pencil: '#8a8d93', yellow: '#ffd23f', green: '#1f7a4a' };
  // crop the canvas to the drawing
  function crop(str, pad) {
    var d = document.createElement('div'); d.innerHTML = str; document.body.appendChild(d);
    var b = d.firstChild.getBBox(); d.remove();
    return str.replace(/viewBox="[^"]*"/, 'viewBox="' + [b.x - pad, b.y - pad, b.width + 2 * pad, b.height + 2 * pad].map(function (v) { return Math.round(v); }).join(' ') + '"');
  }
  function rs(node) { return new XMLSerializer().serializeToString(node).replace(/ xmlns="[^"]*"/g, ''); }
  return { rnd: rnd, f: f, outline: outline, simplify: simplify, line: line, curve: curve, svg: svg, path: path, hand: hand, C: C, crop: crop, rs: rs };
})();
"""

PAGE_JS = r"""
(function () {
  var rnd = INK.rnd, line = INK.line, curve = INK.curve, svg = INK.svg, path = INK.path, C = INK.C;
  var out = {};

  // the title underline: one long, confident stroke
  var R = rnd(5);
  out['rule.svg'] = svg(1000, 30, path(line(curve(60, function (t) { return [8 + t * 984, 17 - t * 3 + Math.sin(t * 5.2 + .4) * 2.2, .42 + .3 * Math.sin(Math.PI * t)]; }),
    { size: 8, thinning: .5, start: { taper: 60 }, end: { taper: 160 } }), '#000'), ' preserveAspectRatio="none"');
  // heading underlines: short and quick, each a little different
  [[3, .9, 0], [11, -1.4, 1], [17, .4, 2]].forEach(function (s, i) {
    var R2 = rnd(s[0]), P = curve(30, function (t) { return [6 + t * 288, 11 + s[1] * Math.sin(t * 3.1 + R2()) * 2.6 - t * 2.4 * (i - 1), .45 + .28 * Math.sin(Math.PI * t)]; });
    var d = line(P, { size: 5.2, thinning: .5, start: { taper: 24 }, end: { taper: 70 } });
    if (i === 2) d += ' ' + line(curve(20, function (t) { return [40 + t * 230, 16 + Math.sin(t * 2.4) * 1.6 + t * 1.5, .4]; }), { size: 3.2, thinning: .4, start: { taper: 20 }, end: { taper: 50 } });
    out['under-' + (i + 1) + '.svg'] = svg(300, 22, path(d, '#000'), ' preserveAspectRatio="none"');
  });
  // coloured copies, for places a mask cannot reach (an underline drawn in on hover, under a link that wraps)
  out['under-red.svg'] = out['under-1.svg'].replace('fill="#000"', 'fill="' + C.red + '"');
  // a crossed-out word: two quick scribbles through it
  out['strike.svg'] = svg(200, 30, path(line(curve(26, function (t) { return [4 + t * 192, 13 + Math.sin(t * 9) * 2.4 - t * 1.5, .5]; }), { size: 3.4, thinning: .3, start: { taper: 8 }, end: { taper: 14 } }), C.black, .88) +
    path(line(curve(26, function (t) { return [196 - t * 190, 18 + Math.sin(t * 8 + 2) * 2.2, .5]; }), { size: 3, thinning: .3, start: { taper: 8 }, end: { taper: 18 } }), C.black, .85), ' preserveAspectRatio="none"');
  // the link underline: a periodic wave, so tiles meet without a seam
  out['link.svg'] = svg(96, 8, path(line(curve(64, function (t) { var x = -8 + t * 112; return [x, 4.2 + Math.sin(x / 96 * Math.PI * 2) * 1.1 + Math.sin(x / 96 * Math.PI * 6 + 1) * .45, .5]; }),
    { size: 1.6, thinning: 0, start: { cap: true }, end: { cap: true } }), C.blue, .9));
  // a highlighter swash: flat chisel ends, a darker pass where the pen went over twice
  var hl = line(curve(24, function (t) { return [-4 + t * 208, 22 - t * 3 + Math.sin(t * 4) * 1.2, .5]; }), { size: 30, thinning: 0, start: { cap: false }, end: { cap: false } });   // edge to edge: an inset would grow with the width of the line
  var hl2 = line(curve(12, function (t) { return [120 + t * 74, 17 + Math.sin(t * 3) * 1, .5]; }), { size: 12, thinning: 0, start: { cap: false }, end: { cap: false } });
  out['mark.svg'] = svg(200, 40, path(hl, C.yellow, .62) + path(hl2, C.yellow, .3), ' preserveAspectRatio="none"');
  // a loop for note numbers
  out['loop.svg'] = svg(40, 40, path(line(curve(48, function (t) { var a = -1.9 + t * Math.PI * 2.18; return [20 + Math.cos(a) * (15.5 - t * 1.6), 20.5 + Math.sin(a) * (14 - t * .8), .45 + .2 * Math.sin(Math.PI * t)]; }),
    { size: 2.1, thinning: .45, start: { taper: 6 }, end: { taper: 10 } }), C.blue));
  // the section divider: three quick loops
  out['squiggle.svg'] = svg(160, 28, path(line(curve(90, function (t) { var a = t * Math.PI * 6; return [12 + t * 136 + Math.cos(a) * -9, 14 + Math.sin(a) * 8 + Math.sin(t * 3) * 1.5, .45 + .25 * Math.sin(Math.PI * t)]; }),
    { size: 2.6, thinning: .5, start: { taper: 14 }, end: { taper: 24 } }), C.pencil));
  // a tick
  out['tick.svg'] = svg(28, 24, path(line([[3, 13, .4], [7, 17, .5], [10.5, 21, .6], [15, 13, .6], [20, 6.5, .5], [25.5, 2, .4]], { size: 3, thinning: .5, start: { taper: 4 }, end: { taper: 10 } }), C.red));
  // a curly arrow, pointing down and to the right
  var cp = curve(40, function (t) { var a = t * Math.PI * 1.55; return [10 + t * 52 + Math.sin(a) * 10, 8 + t * 34 - Math.cos(a) * 8 + 8, .45 + .25 * Math.sin(Math.PI * t)]; });
  var tip = cp[cp.length - 1], pre = cp[cp.length - 4], ang = Math.atan2(tip[1] - pre[1], tip[0] - pre[0]);
  var head = line([[tip[0] - Math.cos(ang - .55) * 11, tip[1] - Math.sin(ang - .55) * 11, .5], [tip[0], tip[1], .6], [tip[0] - Math.cos(ang + .6) * 11, tip[1] - Math.sin(ang + .6) * 11, .5]], { size: 2.6, thinning: .4 });
  out['curl.svg'] = svg(80, 62, path(line(cp, { size: 2.6, thinning: .5, start: { taper: 12 } }), C.red) + path(head, C.red));

  // a sketched box, two passes of the pen, for border-image with a slice of 24: each side keeps its thickness however
  // far it is stretched, because a side only ever stretches along its own length; the corners never stretch
  function side(x1, y1, x2, y2, seed, size, bow) {
    var R = rnd(seed), dx = x2 - x1, dy = y2 - y1, L = Math.hypot(dx, dy), ux = dx / L, uy = dy / L, o1 = 2.5 + R() * 3.5, o2 = 1.5 + R() * 4.5, b = (R() - .5) * bow;
    return line(curve(26, function (t) { var s = -o1 + t * (L + o1 + o2), w = Math.sin(Math.PI * t) * b; return [x1 + ux * s - uy * w, y1 + uy * s + ux * w, .45 + .25 * Math.sin(Math.PI * t)]; }),
      { size: size, thinning: .45, start: { taper: 9 }, end: { taper: 14 } });
  }
  var box1 = [side(12, 12, 108, 12.6, 31, 2.1, 3), side(108.4, 11, 107.6, 108, 32, 2.1, 3), side(109, 107.6, 11, 108.4, 33, 2.1, 3), side(11.8, 109, 12.4, 11, 34, 2.1, 3)].join(' ');
  var box2 = [side(14.2, 15, 106.6, 13.6, 41, 1.3, 4), side(106, 13.4, 109.4, 105.6, 42, 1.3, 4), side(107, 105.4, 13.2, 106.4, 43, 1.3, 4), side(14.6, 107.8, 13.4, 14.2, 44, 1.3, 4)].join(' ');
  out['frame.svg'] = svg(120, 120, path(box1, C.black, .88) + path(box2, C.black, .5), ' width="120" height="120"');   // a border-image slices by the file's own size
  // a loop round a word: a stadium 64 by 34, started on its left end and taken a little past where it began, so the
  // crossing stays in the left end. As a border-image with a slice of 16, the ends keep their shape, the straight top
  // and bottom stretch with the word, and the 2-unit middle row (the ends at their widest) stretches with its height
  function stadium(s, r, lx, rx, cy) {   // s in [0, 1): clockwise from the top of the left end
    var top = rx - lx, arc = Math.PI * r, per = 2 * top + 2 * arc, d = ((s % 1) + 1) % 1 * per;
    if (d < top) return [lx + d, cy - r];
    d -= top; if (d < arc) { var a = -Math.PI / 2 + d / r; return [rx + Math.cos(a) * r, cy + Math.sin(a) * r]; }
    d -= arc; if (d < top) return [rx - d, cy + r];
    d -= top; var a2 = Math.PI / 2 + d / r; return [lx + Math.cos(a2) * r, cy + Math.sin(a2) * r];
  }
  function loop(seed, color) {
    var R = rnd(seed), s0 = .9 + R() * .04, run = 1.05 + R() * .02, ph = R() * 6;
    var P = curve(90, function (t) {
      var s = s0 + t * run, q = stadium(s, 10.5 + Math.sin(t * 9 + ph) * .4 + t * .7, 16, 48, 17);
      return [q[0], q[1] + Math.sin(t * 14 + ph) * .3, .42 + .22 * Math.sin(Math.PI * t)];
    });
    return path(line(P, { size: 2.2, thinning: .35, start: { taper: 2 }, end: { taper: 5 } }), color);
  }
  [11, 23, 37].forEach(function (seed, i) { out['loop-' + (i + 1) + '.svg'] = svg(64, 34, loop(seed, C.black), ' width="64" height="34"'); });
  var wash = []; for (var k = 0; k < 48; k++) wash.push(stadium(k / 48, 9.2, 16, 48, 17.4));
  out['loop-blue.svg'] = svg(64, 34, path(INK.outline(wash), '#6eafff', .3) + loop(53, C.blue), ' width="64" height="34"');   // the sky blue of the landing page's doodles

  window.__ink = out;
})();
"""


def tidy_doodle(html):
    """A drawn landing-page doodle, as a standalone SVG file (numbers rounded, page-only attributes dropped)."""
    html = re.sub(r'\s(class|data-[a-z-]+|aria-hidden|focusable|style|width|height)="[^"]*"', '', html, count=0)
    html = html.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"', 1)
    return re.sub(r'(\d+\.\d)\d+', r'\1', html)


def main():
    INK.mkdir(parents=True, exist_ok=True)

    class Quiet(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a): pass
    httpd = socketserver.TCPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=str(SITE)))
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    with sync_playwright() as p:
        b = p.chromium.launch()
        pg = b.new_page(viewport={'width': 1440, 'height': 900}, reduced_motion='reduce')
        pg.goto('http://127.0.0.1:%d/index.html' % httpd.server_address[1], wait_until='networkidle')
        pg.wait_for_timeout(1500)
        files = {}
        logo = pg.evaluate("document.querySelector('.brand-mark').outerHTML")
        files[INK / 'logo.svg'] = tidy_doodle(logo)
        for name in DOODLES:
            h = pg.evaluate("n => { const s = document.querySelector('svg[data-icon=\"' + n + '\"]'); return s ? s.outerHTML : null; }", name)
            if h:
                files[INK / ('doodle-%s.svg' % name)] = tidy_doodle(h)
            else:
                print('no %s doodle on the landing page' % name)
        pg.add_script_tag(content=HELPERS_JS)
        pg.add_script_tag(content=PAGE_JS)
        for name, svg in pg.evaluate('window.__ink').items():
            files[INK / name] = re.sub(r'(\d+\.\d)\d+', r'\1', svg)
        b.close()
    httpd.shutdown()
    for path, svg in files.items():
        path.write_text(svg)
        print('wrote %s (%.1f KB)' % (path.relative_to(ROOT), len(svg) / 1024))


if __name__ == '__main__':
    main()
