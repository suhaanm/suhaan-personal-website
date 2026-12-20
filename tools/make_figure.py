#!/usr/bin/env python3
"""Draws an article figure from a small JSON description, with the landing page's own pens.

A figure is a diagram or a labelled sketch: boxes, circles, sticky notes, arrows, lines, handwritten labels and the
landing page's doodles, drawn with Rough.js and perfect-freehand and lettered by the handwriting model itself, so it
matches the rest of the notebook. The SVG is cropped to the drawing.

  python tools/make_figure.py articles/figures/<slug>/<name>.json      # -> site/assets/writing/<slug>/<name>.svg
  python tools/make_figure.py spec.json out.svg                         # anywhere else
  python tools/make_figure.py --all                                     # redraw every spec under articles/figures/

Then put it in the article:  ![What it shows, for screen readers](/assets/writing/<slug>/<name>.svg "caption"){.wide}

The description (coordinates in px on a canvas; the result is cropped, so only relative positions matter):

  {
    "seed": 3,                                   # optional: change it for a different hand on the same drawing
    "items": [
      {"box": [x, y, w, h], "label": "the harness", "fill": "yellow", "dashed": false},
      {"circle": [cx, cy, w, h], "label": "the model"},
      {"note": [x, y, w, h], "label": "a sticky note\\nover two lines", "tilt": -3},
      {"arrow": [[x1, y1], [x2, y2]], "bend": 0.25, "label": "asks", "color": "blue"},
      {"line": [[x, y], [x, y], [x, y]], "dashed": true, "color": "pencil"},
      {"text": "a note in the margin", "at": [x, y], "pen": "gel", "color": "blue", "size": 28, "align": "left"},
      {"underline": [x, y, w], "color": "red"},
      {"doodle": "chip", "at": [x, y], "size": 90, "tilt": 6}
    ]
  }

  colour  black (default), blue, red, pencil, green, yellow, or any #hex
  fill    for box and circle: yellow, blue, red, green or #hex (drawn as a translucent wash)
  pen     ballpoint (default for labels), gel (slanted, for notes and asides), felt (bold, for a title)
  size    letter size in px (default 30; labels inside shapes default to 30)
  align   left (default), centre or right, from "at"
  label   "\\n" starts a new line; labels sit in the middle of their shape
  doodle  any site/assets/ink/doodle-<name>.svg: pencil, plane, paper, magnifier, rocket, books, chip, wrench, flask,
          globe, trophy, heart, eye, swirl, spark, weather

Every character must be one the typeface can draw (tools/suhaan-hand-chars.txt). Needs Playwright.
"""
import argparse, functools, http.server, importlib.util, json, pathlib, re, socketserver, sys, threading

ROOT = pathlib.Path(__file__).resolve().parent.parent
SITE = ROOT / 'site'
SPECS = ROOT / 'articles' / 'figures'
CHARS = set((ROOT / 'tools' / 'suhaan-hand-chars.txt').read_text().rstrip('\n')) | set('\n')
spec = importlib.util.spec_from_file_location('make_ink', ROOT / 'tools' / 'make_ink.py')
make_ink = importlib.util.module_from_spec(spec); spec.loader.exec_module(make_ink)

PAGE = '''<!doctype html><html><head><meta charset="utf-8"></head><body>
<script src="/assets/js/vendor/rough.js"></script><script src="/assets/js/vendor/perfect-freehand.js"></script>
<script src="/assets/js/handscript.js"></script></body></html>'''

DRAW_JS = r"""
(spec) => {
  var I = INK, rnd = I.rnd, line = I.line, curve = I.curve, path = I.path, f = I.f;
  var C = Object.assign({}, I.C, { pencil: '#6f737b' });
  var WASH = { yellow: 'rgba(255,210,63,.55)', blue: 'rgba(35,71,181,.16)', red: 'rgba(211,48,43,.16)', green: 'rgba(31,122,74,.18)' };
  var PENS = { ballpoint: { mess: 1.1, slant: .08, k: .058 }, gel: { mess: 1.4, slant: .16, k: .056 }, felt: { mess: 1.6, slant: .06, k: .1 } };
  var holder = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), rc = rough.svg(holder);
  var seed = spec.seed || 1, body = '', n = 0;
  function col(c, d) { return c ? (C[c] || c) : (d || C.black); }
  function next() { n += 1; return seed * 1000 + n * 37; }
  // handwritten text, one or more lines, aligned on (x, y) = the first line's baseline
  function write(text, x, y, o) {
    var pen = PENS[o.pen || 'ballpoint'] || PENS.ballpoint, size = o.size || 30, out = '', s = next();
    String(text).split('\n').forEach(function (ln, i) {
      var w = I.hand(ln, 0, 0, size, s + i, pen).w, x0 = o.align === 'centre' ? x - w / 2 : o.align === 'right' ? x - w : x;
      out += path(I.hand(ln, x0, y + i * size * 1.28, size, s + i, pen).d, col(o.color));
    });
    return out;
  }
  function label(it, cx, cy) {   // centred in a shape
    if (!it.label) return '';
    var size = it.size || 30, lines = String(it.label).split('\n').length;
    return write(it.label, cx, cy + size * .34 - (lines - 1) * size * 1.28 / 2, { pen: it.pen, size: size, color: it.color, align: 'centre' });
  }
  function opts(o, it) {
    o.seed = next(); o.stroke = col(it.color); o.strokeWidth = it.weight || 2; o.roughness = 1.2; o.bowing = 1.1;
    if (it.dashed) o.strokeLineDash = [9, 7];
    if (it.fill) { o.fill = WASH[it.fill] || it.fill; o.fillStyle = 'solid'; }
    return o;
  }
  function arrowhead(tip, from, color, size) {
    var a = Math.atan2(tip[1] - from[1], tip[0] - from[0]), L = size || 13;
    return path(line([[tip[0] - Math.cos(a - .5) * L, tip[1] - Math.sin(a - .5) * L, .5], [tip[0], tip[1], .6], [tip[0] - Math.cos(a + .55) * L, tip[1] - Math.sin(a + .55) * L, .5]], { size: 2.6, thinning: .4 }), color);
  }
  (spec.items || []).forEach(function (it) {
    if (it.box) {
      var b = it.box;
      body += I.rs(rc.rectangle(b[0], b[1], b[2], b[3], opts({}, it)));
      body += label(it, b[0] + b[2] / 2, b[1] + b[3] / 2);
    } else if (it.circle) {
      var c = it.circle;
      body += I.rs(rc.ellipse(c[0], c[1], c[2], c[3] || c[2], opts({}, it)));
      body += label(it, c[0], c[1]);
    } else if (it.note) {
      var q = it.note, x = q[0], y = q[1], w = q[2], h = q[3], fold = Math.min(18, w * .12), t = it.tilt == null ? -2 : it.tilt;
      body += '<g transform="rotate(' + t + ' ' + f(x + w / 2) + ' ' + f(y + h / 2) + ')">' +
        '<path d="M' + x + ' ' + y + 'H' + (x + w) + 'V' + (y + h - fold) + 'L' + (x + w - fold) + ' ' + (y + h) + 'H' + x + 'Z" fill="#fff0a1"/>' +
        '<path d="M' + (x + w) + ' ' + (y + h - fold) + 'L' + (x + w - fold) + ' ' + (y + h) + 'V' + (y + h - fold) + 'Z" fill="#e6cf62"/>' +
        label(Object.assign({ pen: 'gel' }, it), x + w / 2, y + h / 2) + '</g>';
    } else if (it.arrow) {
      var p = it.arrow[0], e = it.arrow[1], dx = e[0] - p[0], dy = e[1] - p[1], L = Math.hypot(dx, dy) || 1, bend = it.bend == null ? .15 : it.bend;
      var mx = (p[0] + e[0]) / 2 - dy / L * L * bend, my = (p[1] + e[1]) / 2 + dx / L * L * bend, R = rnd(next());
      var P = curve(32, function (t) { var u = 1 - t; return [u * u * p[0] + 2 * u * t * mx + t * t * e[0] + (R() - .5) * .8, u * u * p[1] + 2 * u * t * my + t * t * e[1] + (R() - .5) * .8, .42 + .26 * Math.sin(Math.PI * t)]; });
      var color = col(it.color);
      body += path(line(P, { size: it.weight || 2.8, thinning: .45, start: { taper: 14 } }), color);
      body += arrowhead(P[P.length - 1], P[P.length - 5], color);
      if (it.both) body += arrowhead(P[0], P[4], color);
      if (it.label) {   // beside the middle of the curve, on the side it bulges towards
        var ls = it.size || 26, side = bend < 0 ? -1 : 1, nx = -dy / L * side, ny = dx / L * side;
        if (Math.abs(bend) < .02) { nx = dy / L; ny = -dx / L; if (ny > 0) { nx = -nx; ny = -ny; } }   // straight: above it
        var cx2 = .25 * p[0] + .5 * mx + .25 * e[0], cy2 = .25 * p[1] + .5 * my + .25 * e[1];
        var at = it.labelAt || [cx2 + nx * 16, cy2 + ny * 16 + (ny > .3 ? ls * .72 : -4)];
        var al = it.labelAt ? (it.align || 'left') : Math.abs(nx) < .5 ? 'centre' : nx > 0 ? 'left' : 'right';
        body += write(it.label, at[0], at[1], { pen: it.pen || 'gel', size: ls, color: it.labelColor || it.color || 'pencil', align: al });
      }
    } else if (it.line) {
      body += I.rs(rc.linearPath(it.line, opts({}, it)));
    } else if (it.text != null) {
      body += write(it.text, it.at[0], it.at[1], it);
    } else if (it.underline) {
      var u = it.underline, R2 = rnd(next());
      body += path(line(curve(24, function (t) { return [u[0] + t * u[2], u[1] + Math.sin(t * 3 + R2() * 2) * 1.6 - t * 1.5, .45 + .28 * Math.sin(Math.PI * t)]; }), { size: it.weight || 4, thinning: .5, start: { taper: 16 }, end: { taper: 40 } }), col(it.color, C.red));
    } else if (it.doodleSvg) {
      var s = it.size || 90, a = it.at, inner = it.doodleSvg.replace(/^<svg[^>]*>/, '').replace(/<\/svg>\s*$/, ''), vb = (it.doodleSvg.match(/viewBox="([^"]+)"/) || [0, '0 0 100 100'])[1];
      body += '<svg x="' + f(a[0]) + '" y="' + f(a[1]) + '" width="' + s + '" height="' + s + '" viewBox="' + vb + '" overflow="visible"><g transform="rotate(' + (it.tilt || 0) + ' 50 50)">' + inner + '</g></svg>';
    }
  });
  return I.crop(I.svg(spec.width || 1600, spec.height || 1000, body), 14);
}
"""


def check_chars(spec, where):
    text = ''.join(str(it.get(k, '')) for it in spec.get('items', []) for k in ('label', 'text'))
    bad = sorted(set(text) - CHARS)
    if bad:
        sys.exit('%s: the typeface cannot draw %s' % (where, ' '.join(repr(c) for c in bad)))


def out_for(src):
    try:
        rel = src.resolve().relative_to(SPECS.resolve())
    except ValueError:
        sys.exit('%s is not under articles/figures/: give an output path' % src)
    return SITE / 'assets' / 'writing' / rel.with_suffix('.svg')


def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('spec', nargs='?', help='a figure description (.json)')
    ap.add_argument('out', nargs='?', help='where to write the SVG (default: mirrors articles/figures/ into site/assets/writing/)')
    ap.add_argument('--all', action='store_true', help='redraw every description under articles/figures/')
    a = ap.parse_args()
    jobs = [(p, out_for(p)) for p in sorted(SPECS.rglob('*.json'))] if a.all else []
    if a.spec:
        jobs.append((pathlib.Path(a.spec), pathlib.Path(a.out) if a.out else out_for(pathlib.Path(a.spec))))
    if not jobs:
        ap.error('give a description, or --all')
    from playwright.sync_api import sync_playwright

    class Quiet(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *x): pass

        def do_GET(self):
            if self.path == '/_figure.html':
                body = PAGE.encode(); self.send_response(200); self.send_header('Content-Type', 'text/html'); self.send_header('Content-Length', str(len(body))); self.end_headers(); self.wfile.write(body)
            else:
                super().do_GET()
    httpd = socketserver.TCPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=str(SITE)))
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    try:
        with sync_playwright() as p:
            b = p.chromium.launch()
            pg = b.new_page()
            pg.goto('http://127.0.0.1:%d/_figure.html' % httpd.server_address[1], wait_until='load')
            pg.add_script_tag(content=make_ink.HELPERS_JS)
            for src, out in jobs:
                spec = json.loads(src.read_text())
                check_chars(spec, src)
                for it in spec.get('items', []):
                    if 'doodle' in it:
                        f = SITE / 'assets' / 'ink' / ('doodle-%s.svg' % it['doodle'])
                        if not f.exists():
                            sys.exit('%s: there is no doodle called %s' % (src, it['doodle']))
                        it['doodleSvg'] = f.read_text()
                svg = re.sub(r'(\d+\.\d)\d+', r'\1', pg.evaluate(DRAW_JS, spec))
                out.parent.mkdir(parents=True, exist_ok=True)
                out.write_text(svg)
                print('wrote %s (%.1f KB)' % (out.resolve().relative_to(ROOT) if out.resolve().is_relative_to(ROOT) else out, len(svg) / 1024))
            b.close()
    finally:
        httpd.shutdown()


if __name__ == '__main__':
    main()
