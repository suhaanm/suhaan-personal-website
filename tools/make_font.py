#!/usr/bin/env python3
"""Builds Suhaan Hand, the typeface of the writing pages, from the notebook's own handwriting model.

The landing page draws every letter live, stroke by stroke (site/assets/js/handscript.js). A long article needs a
real font instead: instant, selectable, searchable and cheap to render. This script asks the same handscript for
each character's pen strokes, inks them with perfect-freehand as the landing page does, merges each letter's
overlapping strokes into one clean outline and writes four TrueType fonts as WOFF2:

  suhaan-hand-regular.woff2   ballpoint: body text
  suhaan-hand-italic.woff2    gel pen, slanted: emphasis, margin notes, captions
  suhaan-hand-bold.woff2      felt-tip: titles, headings, strong
  suhaan-hand-mono.woff2      ballpoint on a fixed grid: code

Every letter and digit is written three times (different seeds, so slightly different), and the fonts' contextual
alternates feature (calt) cycles through the three, so a word never shows the same letter twice in a row.

Usage:
  pip install playwright fonttools skia-pathops brotli && python -m playwright install chromium
  python tools/make_font.py                 # writes site/assets/fonts/suhaan-hand-*.woff2
  python tools/make_font.py --specimen DIR  # also writes DIR/specimen.html (with the fonts) to check legibility
"""
import argparse, json, math, pathlib, shutil, sys

from fontTools.agl import UV2AGL
from fontTools.feaLib.builder import addOpenTypeFeaturesFromString
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib.removeOverlaps import removeOverlaps
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
JS = ROOT / 'site' / 'assets' / 'js'
OUT = ROOT / 'site' / 'assets' / 'fonts'
UPM = 1000
SCALE = 1.1            # handscript's x-height is .46 em; a text face wants about .5
FAMILY = 'Suhaan Hand'
VERSION = '1.000'

# every printable ASCII character, plus the typography the articles use
CHARS = [chr(c) for c in range(33, 127)] + list('\u2018\u2019\u201c\u201d\u2013\u2014\u2026\u00b7\u2022\u2192\u2190\u2191\u2193\u2197\u00d7\u00a9\u222b\u00a3\u20ac\u00b0')
CYCLE = [c for c in CHARS if c.isalnum()]      # letters and digits get three versions each
ALIASES = {0x00a0: ' ', 0x2010: '-', 0x2011: '-', 0x2212: '\u2013'}   # no-break space, hyphens, minus

# the pens. size and gap are in font units; mess and scrap feed handscript (0 = textbook, 1 = landing page)
STYLES = {
    'regular': dict(name='Regular', weight=400, italic=False, seed=11, slant=.06, size=63, thinning=.34, taper=(1.2, 1.8),
                    white=60, depth=120, minsb=10, gap=52, space=285, xscale=1, mess=(.32, .42, .42), scrap=.34, rot=.012, bounce=.006),
    'italic':  dict(name='Italic', weight=400, italic=True, seed=23, slant=.2, size=56, thinning=.52, taper=(1.3, 2.1),
                    white=54, depth=110, minsb=8, gap=40, space=345, xscale=.94, mess=(.45, .58, .58), scrap=.5, rot=.02, bounce=.008),
    'bold':    dict(name='Bold', weight=700, italic=False, seed=37, slant=.05, size=108, thinning=.14, taper=None,
                    white=80, depth=130, minsb=14, gap=92, space=310, xscale=1.02, mess=(.42, .55, .55), scrap=.42, rot=.016, bounce=.007),
    'mono':    dict(name='Regular', weight=400, italic=False, seed=11, slant=.03, size=58, thinning=.3, taper=(1.1, 1.6),
                    white=0, depth=0, minsb=0, gap=0, space=540, xscale=1.1, mono=540, mess=(.3, .4, .4), scrap=.3, rot=.01, bounce=.005),
}

PAGE_JS = r"""
window.buildFace = function (spec) {
  function rnd(seed) { return function () { seed = (seed + 0x6D2B79F5) | 0; var t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function resample(P, step) {
    var out = [P[0]];
    for (var i = 1; i < P.length; i++) { var a = P[i - 1], b = P[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(L / step)); for (var k = 1; k <= n; k++) out.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]); }
    return out;
  }
  function len(P) { var L = 0; for (var i = 1; i < P.length; i++) L += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); return L; }
  var U = spec.upm * spec.scale, out = {};
  spec.chars.forEach(function (ch) {
    var vs = [], nv = spec.cycle.indexOf(ch) >= 0 ? 3 : 1;
    for (var vi = 0; vi < nv; vi++) {
      HandScript.scrap = spec.scrap;
      var R0 = rnd(spec.seed * 1009 + vi * 104729 + ch.codePointAt(0) * 7919), calls = 0;
      // a and g have a rarer second form; the font always uses the main one
      var R = function () { calls++; var r = R0(); return calls === 6 && (ch === 'a' || ch === 'g') ? .99 : r; };
      var g = HandScript.glyph(ch, R, spec.mess[vi]);
      if (!g) { vs.push(null); continue; }
      if (spec.mono) {   // code: a dotted zero, and slabs on the narrow letters so each fills its cell (a gap after an i reads as a space)
        var SL = { '0': [[[g.w * .45, .32], [g.w * .49, .35]]], i: [[[-.05, .46], [.08, .46]], [[-.04, 0], [.22, 0]]], l: [[[-.05, .76], [.09, .76]], [[-.04, 0], [.08, 0]]],
                   I: [[[-.01, .7], [.21, .7]], [[-.01, 0], [.21, 0]]], j: [[[.02, .46], [.15, .46]]], '1': [[[.05, 0], [.37, 0]]], r: [[[-.03, 0], [.19, 0]]] };
        (SL[ch] || []).forEach(function (st) { g.s.push(st); });
      }
      var rot = (R0() - .5) * 2 * spec.rot, dy = (R0() - .5) * 2 * spec.bounce, cr = Math.cos(rot), sr = Math.sin(rot), mid = g.w / 2;
      var fx = spec.xscale * (spec.mono ? Math.min(1, (spec.mono / U - .08) / g.w) : 1);
      var contours = [];
      g.s.forEach(function (st) {
        var P = resample(st.map(function (p) {
          var x = p[0] - mid, y = p[1] - .23, X = (x * cr - y * sr) * fx + mid * fx, Y = x * sr + y * cr + .23 + dy;
          return [(X + Y * spec.slant) * U, Y * U];
        }), 12), n = P.length, L = len(P);
        P = P.map(function (p, i) { return [p[0], p[1], .38 + .3 * Math.sin(Math.PI * i / Math.max(1, n - 1))]; });
        var o;
        if (L < spec.size * 2.6) o = { size: spec.size * 1.3, thinning: 0, smoothing: .5, streamline: .2, simulatePressure: false, last: true };
        else {
          var tp = !!spec.taper && L >= spec.size * 2.2;
          o = { size: spec.size, thinning: spec.thinning, smoothing: .55, streamline: .3, simulatePressure: false,
                start: { taper: tp ? Math.min(spec.size * spec.taper[0], L * .28) : 0, cap: true },
                end: { taper: tp ? Math.min(spec.size * spec.taper[1], L * .36) : 0, cap: true }, last: true };
        }
        var q = PF.getStroke(P, o);
        if (q.length > 2) contours.push(q.map(function (z) { return [Math.round(z[0]), Math.round(z[1])]; }));
      });
      vs.push({ w: g.w * fx * U, c: contours });
    }
    out[ch] = vs;
  });
  return out;
};
"""


def gname(ch):
    if ch.isascii() and ch.isalnum():
        return ch if not ch.isdigit() else ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'][int(ch)]
    return UV2AGL.get(ord(ch), 'uni%04X' % ord(ch))


def strokes(page, key):
    st = STYLES[key]
    spec = dict(upm=UPM, scale=SCALE, chars=CHARS, cycle=CYCLE, **{k: st[k] for k in ('seed', 'slant', 'size', 'thinning', 'taper', 'xscale', 'mess', 'scrap', 'rot', 'bounce')})
    spec['mono'] = st.get('mono', 0)
    return page.evaluate('spec => buildFace(spec)', spec)


def glyph_from(contours):
    pen = TTGlyphPen(None)
    for c in contours:
        pts = []
        for p in c:
            p = (int(p[0]), int(p[1]))
            if not pts or p != pts[-1]:
                pts.append(p)
        if len(pts) > 1 and pts[0] == pts[-1]:
            pts.pop()
        if len(pts) < 3:
            continue
        pen.qCurveTo(*pts, None)     # perfect-freehand's outline points are the control points of a smooth closed curve
        pen.closePath()
    return pen.glyph()


BAND = 16                      # height of one horizontal slice when measuring a letter's edges, in font units
Y0, Y1 = -380, 980


def profile(contours, slant):
    """The letter's leftmost and rightmost ink in each horizontal slice, measured upright (italic slant removed)."""
    n = (Y1 - Y0) // BAND
    L, R = [None] * n, [None] * n
    for c in contours:
        m = len(c)
        for i in range(m):
            (x0, y0), (x1, y1) = c[i], c[(i + 1) % m]
            if y0 == y1:
                continue
            lo, hi = min(y0, y1), max(y0, y1)
            for k in range(max(0, math.ceil((lo - Y0) / BAND - .5)), min(n, math.ceil((hi - Y0) / BAND - .5))):
                y = Y0 + (k + .5) * BAND
                if lo <= y < hi:
                    x = x0 + (x1 - x0) * (y - y0) / (y1 - y0) - y * slant
                    if L[k] is None or x < L[k]: L[k] = x
                    if R[k] is None or x > R[k]: R[k] = x
    return L, R


HANG_LEFT = 'j'   # letters whose descender hooks back left: without this, "project" read as "pro ject"


def space(contours, ch, st):
    """Optical spacing: each side gets the same amount of white, counting the room inside an open or round side, so
    straight stems (n, l, i) sit further from their neighbours than rounds (o, c) and diagonals (v, w)."""
    sl = st['slant']
    L, R = profile(contours, sl)
    ink = [k for k in range(len(L)) if L[k] is not None]
    x0 = min(L[k] for k in ink); x1 = max(R[k] for k in ink)
    if ch.isalnum():   # measure in the zone the letter shares with its neighbours: x-height or cap height
        top = .46 * SCALE * UPM if ch.islower() else .7 * SCALE * UPM
        bot = 0
    else:
        bot, top = Y0 + ink[0] * BAND, Y0 + (ink[-1] + 1) * BAND
    pad = (top - bot) * .06
    ks = [k for k in range(len(L)) if bot + pad <= Y0 + (k + .5) * BAND <= top - pad]
    md, c, W = st['depth'], .55, st['white']
    kl = ks
    if ch in HANG_LEFT:   # its tail hangs under the letter before (as in any typeface): space it by its stem alone,
        kl = [k for k in ks if Y0 + (k + .5) * BAND >= bot + (top - bot) * .45]   # above where the hook curls back up
        x0 = min(L[k] for k in kl if L[k] is not None)
    dl = sum(min(md, L[k] - x0) if L[k] is not None else md for k in kl) / len(kl)
    dr = sum(min(md, x1 - R[k]) if R[k] is not None else md for k in ks) / len(ks)
    sbl, sbr = max(st['minsb'], W - c * dl), max(st['minsb'], W - c * dr)
    dx = sbl - x0
    return [[(p[0] + dx, p[1]) for p in cc] for cc in contours], round(sbl + (x1 - x0) + sbr), sbl


KERN_LEFT = 'TVWYFPALKXR7'
KERN_LEFT_LOWER = 'rfvwy'


def kerning(base, st):
    """Collision-based kerning: where two letters leave a much bigger gap than a stem would (To, AV, LT, r.), pull them
    together, never closer than a stem's spacing at their nearest point."""
    prof = {ch: profile(g['c'], st['slant']) for ch, g in base.items()}
    W, pairs = st['white'], {}
    rights = [c for c in base if c.isalpha()] + list('.,')
    for a in KERN_LEFT + KERN_LEFT_LOWER:
        for b in rights if a in KERN_LEFT else '.,':
            La, Ra = prof[a]; Lb, Rb = prof[b]
            gaps = [base[a]['adv'] - Ra[k] + Lb[k] for k in range(len(Ra)) if Ra[k] is not None and Lb[k] is not None]
            if not gaps:
                continue
            target = W + base[b]['sb'] if b.isalnum() else W * .9
            k = round((target - min(gaps)) * .5)
            k = max(k, -round(.42 * base[a]['adv']))
            if k <= -24:
                pairs[(a, b)] = k
    return pairs


def build(key, data):
    st = STYLES[key]
    mono = st.get('mono')
    family = FAMILY + (' Mono' if mono else '')
    order, glyphs, metrics, cmap = ['.notdef', 'space'], {}, {}, {}

    pen = TTGlyphPen(None)                       # .notdef: an empty box
    for (x0, y0, x1, y1) in ((60, 0, 440, 700), (110, 50, 390, 650)):
        pts = [(x0, y0), (x0, y1), (x1, y1), (x1, y0)] if x0 == 60 else [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]
        pen.moveTo(pts[0]); [pen.lineTo(p) for p in pts[1:]]; pen.closePath()
    glyphs['.notdef'] = pen.glyph(); metrics['.notdef'] = (500, 60)
    glyphs['space'] = TTGlyphPen(None).glyph(); metrics['space'] = (st['space'], 0)
    cmap[32] = 'space'

    spaced, groups = {}, {}
    for ch in CHARS:
        vs = data.get(ch) or []
        if not vs or not vs[0]:
            sys.exit('handscript cannot draw %r' % ch)
        base = gname(ch)
        groups[ch] = []
        for vi, v in enumerate(vs):
            name = base if vi == 0 else '%s.alt%d' % (base, vi)
            contours, sb = v['c'], 0
            if mono:      # centre the ink on the fixed advance
                xs = [p[0] for c in contours for p in c]
                shift = (mono - (min(xs) + max(xs))) / 2 if xs else 0
                contours = [[(p[0] + shift, p[1]) for p in c] for c in contours]
                adv = mono
            else:
                contours, adv, sb = space(contours, ch, st)
            if vi == 0:
                spaced[ch] = dict(c=contours, adv=adv, sb=sb)
            order.append(name)
            groups[ch].append(name)
            glyphs[name] = glyph_from(contours)
            metrics[name] = (adv, 0)
        cmap[ord(ch)] = base
    for cp, ch in ALIASES.items():
        cmap[cp] = 'space' if ch == ' ' else gname(ch)

    fb = FontBuilder(UPM, isTTF=True)
    fb.setupGlyphOrder(order)
    fb.setupCharacterMap(cmap)
    fb.setupGlyf(glyphs)
    fb.setupHorizontalMetrics(metrics)
    asc, desc = 900, -320
    fb.setupHorizontalHeader(ascent=asc, descent=desc, lineGap=0)
    style = st['name']
    fb.setupNameTable({
        'familyName': family, 'styleName': style, 'uniqueFontIdentifier': '%s %s %s' % (family, style, VERSION),
        'fullName': '%s %s' % (family, style), 'psName': (family + '-' + style).replace(' ', ''), 'version': 'Version ' + VERSION,
        'manufacturer': 'Suhaan Mobhani', 'designer': 'Suhaan Mobhani',
        'description': "Built from the pen strokes of the handwriting model on suhaanmobhani.com (tools/make_font.py).",
        'copyright': '\u00a9 2026 Suhaan Mobhani',
    })
    xh, caps = round(.46 * SCALE * UPM), round(.7 * SCALE * UPM)
    fs = (1 if st['italic'] else 0) | (32 if st['weight'] >= 700 else 0)
    fs = fs or 64
    fb.setupOS2(sTypoAscender=asc, sTypoDescender=desc, sTypoLineGap=0, usWinAscent=1000, usWinDescent=360,
                sxHeight=xh, sCapHeight=caps, usWeightClass=st['weight'], fsSelection=fs | 128, achVendID='SMHN', fsType=0, version=4)
    angle = -math.degrees(math.atan(st['slant'])) if st['italic'] else 0
    fb.setupPost(isFixedPitch=1 if mono else 0, italicAngle=round(angle, 1), underlinePosition=-110, underlineThickness=50)
    font = fb.font
    font['head'].macStyle = (1 if st['weight'] >= 700 else 0) | (2 if st['italic'] else 0)
    font['head'].fontRevision = float(VERSION)

    hmtx, glyf = font['hmtx'], font['glyf']

    def true_lsb():                              # left side bearing = the glyph's left edge
        for name in order:
            g = glyf[name]
            if g.numberOfContours:
                g.recalcBounds(glyf)
                hmtx[name] = (hmtx[name][0], g.xMin)
    true_lsb()                                   # before removeOverlaps, which redraws each glyph at its lsb:
    removeOverlaps(font)                         # with lsb 0 it moved every letter's spacing onto its right side
    true_lsb()

    base = ' '.join(gname(c) for c in CYCLE)
    fea = """
languagesystem DFLT dflt;
languagesystem latn dflt;
@base = [%s];
@alt1 = [%s];
@alt2 = [%s];
# the same letter is never written the same way twice in a row: each letter after a base form takes its first
# alternate, each after a first alternate takes its second, and after a second the cycle starts again
lookup cycle {
  sub @base @base' by @alt1;
  sub @alt1 @base' by @alt2;
} cycle;
feature calt { lookup cycle; } calt;
""" % (base, ' '.join(gname(c) + '.alt1' for c in CYCLE), ' '.join(gname(c) + '.alt2' for c in CYCLE))
    if not mono:
        pairs = kerning(spaced, st)
        used = sorted({a for a, _ in pairs}), sorted({b for _, b in pairs})
        cls = lambda side, ch: '@k%s_%s' % (side, gname(ch).replace('.', '_'))
        fea += ''.join('%s = [%s];\n' % (cls('L', ch), ' '.join(groups[ch])) for ch in used[0])
        fea += ''.join('%s = [%s];\n' % (cls('R', ch), ' '.join(groups[ch])) for ch in used[1])
        fea += 'feature kern {\n' + ''.join('  pos %s %s %d;\n' % (cls('L', a), cls('R', b), v) for (a, b), v in sorted(pairs.items())) + '} kern;\n'
        print('  %s: %d kerning pairs' % (key, len(pairs)))
    addOpenTypeFeaturesFromString(font, fea)
    font.flavor = 'woff2'
    path = OUT / ('suhaan-hand-%s.woff2' % key)
    font.save(str(path))
    return path


SPECIMEN = """<!doctype html><meta charset="utf-8"><title>Suhaan Hand specimen</title>
<style>
@font-face { font-family: SH; src: url(suhaan-hand-regular.woff2); }
@font-face { font-family: SH; src: url(suhaan-hand-italic.woff2); font-style: italic; }
@font-face { font-family: SH; src: url(suhaan-hand-bold.woff2); font-weight: 700; }
@font-face { font-family: SHM; src: url(suhaan-hand-mono.woff2); }
body { background: #f4f1ea; color: #1b1d22; font-family: SH; margin: 40px; max-width: 760px; }
.s { font-size: 19px; line-height: 1.6; } .m { font-size: 22px; } .b { font-weight: 700; font-size: 64px; line-height: 1.05; }
.i { font-style: italic; font-size: 24px; color: #2347b5; } pre { font-family: SHM; font-size: 16px; line-height: 1.55; }
</style>
<p class="b">Teaching a website to write</p>
<p class="i">How every word on my homepage is drawn as pen strokes &mdash; and why r kept turning into c.</p>
<p class="s">The quick brown fox jumps over the lazy dog. Sphinx of black quartz, judge my vow! Bookkeeper, letter, will, address, Mississippi.
rn m cl d ri n rr nn ll il li I1l| 0O o a e c r: "curly" 'quotes', dashes &ndash; and &mdash; em; 3rd in the UK, 124 medals (97 gold), 5000+ mathletes; 100% &pound;12 &euro;30 $4.</p>
<p class="b" style="font-size:44px">To Te Ta Yo Vo We AV LT Fr. Ty P. r. off. Typeface, Writing, Velocity</p>
<p class="m">ABCDEFGHIJKLMNOPQRSTUVWXYZ abcdefghijklmnopqrstuvwxyz 0123456789 !?&amp;@#%*()[]{}&lt;&gt;/\\|_~^`</p>
<pre>function wordStrokes(w, host) {
  var R = rnd(seedOf(w)), gap = .045;   // seeded
  return { strokes: out, st: st };
}</pre>
"""


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--specimen', metavar='DIR', help='also write a specimen page (and copies of the fonts) to DIR')
    ap.add_argument('--only', help='build one style (regular, italic, bold or mono)')
    a = ap.parse_args()
    keys = [a.only] if a.only else list(STYLES)
    with sync_playwright() as p:
        b = p.chromium.launch()
        page = b.new_page()
        page.set_content('<!doctype html><meta charset="utf-8"><body></body>')
        page.add_script_tag(path=str(JS / 'vendor' / 'perfect-freehand.js'))
        page.add_script_tag(path=str(JS / 'handscript.js'))
        page.add_script_tag(content=PAGE_JS)
        data = {k: strokes(page, k) for k in keys}
        b.close()
    for k in keys:
        path = build(k, data[k])
        print('wrote %s (%.1f KB)' % (path.relative_to(ROOT), path.stat().st_size / 1024))
    # the build script checks every article against this list, so no character ever falls back to another typeface
    (ROOT / 'tools' / 'suhaan-hand-chars.txt').write_text(' ' + ''.join(CHARS) + ''.join(chr(c) for c in ALIASES) + '\n')
    if a.specimen:
        d = pathlib.Path(a.specimen); d.mkdir(parents=True, exist_ok=True)
        for k in STYLES:
            f = OUT / ('suhaan-hand-%s.woff2' % k)
            if f.exists():
                shutil.copy(f, d / f.name)
        (d / 'specimen.html').write_text(SPECIMEN)
        print('wrote %s' % (d / 'specimen.html'))


if __name__ == '__main__':
    main()
