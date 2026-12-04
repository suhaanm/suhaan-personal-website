#!/usr/bin/env python3
"""End-to-end checks for Suhaan's notebook site.

Serves ./site on a local port and drives headless Chromium (Playwright) through:
  1. handwriting coverage   every character on the page can be drawn by the handscript
  2. stroke integrity       every word's ink has at least one pen stroke per character, written live and finished at once
  3. completion + overflow  at 1440x900, 820x1180, 390x844 and with reduced motion: all text inked, all drawings done, no sideways overflow
  4. edge cases             fast fling, nav jump, deep link (#maths), keyboard focus, resize mid-play, print, scrolling back
  5. console errors         none anywhere

Usage:
  pip install playwright && python -m playwright install chromium
  python tools/test_site.py            # full run (about 3-4 minutes)
  python tools/test_site.py --quick    # skips the phone-size edge cases
  python tools/test_site.py --browser webkit    # Safari's engine (also: firefox); needs `playwright install webkit`
  python tools/test_site.py --url http://127.0.0.1:8787/    # test a running server instead (e.g. `npx wrangler dev`,
                                                            # which applies _headers, so the CSP is tested too)

Exits 0 if everything passes, 1 otherwise.
"""
import argparse, functools, http.server, pathlib, socketserver, sys, threading, time
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent / 'site'
RESULTS = []
BROWSER = 'chromium'

def check(name, ok, detail=''):
    RESULTS.append((name, bool(ok), detail))
    print(('PASS ' if ok else 'FAIL ') + name + ((' | ' + str(detail)) if detail else ''), flush=True)

def serve():
    class Quiet(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a): pass
    handler = functools.partial(Quiet, directory=str(ROOT))
    httpd = socketserver.TCPServer(('127.0.0.1', 0), handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd, 'http://127.0.0.1:%d/index.html' % httpd.server_address[1]

def new_page(p, w, h, reduced=False):
    b = getattr(p, BROWSER).launch(args=['--no-sandbox'] if BROWSER == 'chromium' else [])
    opts = dict(viewport={'width': w, 'height': h}, device_scale_factor=1,
                reduced_motion='reduce' if reduced else 'no-preference', has_touch=w < 700)
    if BROWSER != 'firefox': opts['is_mobile'] = w < 700   # Firefox has no mobile emulation
    ctx = b.new_context(**opts)
    page = ctx.new_page(); errs = []
    page.on('pageerror', lambda e: errs.append('pageerror: ' + str(e)))
    page.on('console', lambda m: errs.append('console: ' + m.text) if m.type == 'error' else None)
    page.set_default_timeout(30000)
    return b, page, errs

# A region is complete when every visible text element is fully inked and no drawing stroke is still hidden.
# (Rough Notation's own annotations animate with CSS and are excluded.)
STATE = """(() => { const out = {}; document.querySelectorAll('.zone').forEach(z => {
  const unw = [...z.querySelectorAll('[data-write]')].filter(e => e.offsetWidth && !e._hwDone).length;
  const hid = [...z.querySelectorAll('path')].filter(p => !p.closest('.rough-annotation') && ((p.style.strokeDashoffset && parseFloat(p.style.strokeDashoffset) > 1) || p.style.opacity === '0')).length;
  out[z.id] = unw + hid; }); out.nibs = document.querySelectorAll('.nib').length; return out; })()"""
STROKES = """(() => { let words = 0, bad = []; document.querySelectorAll('[data-write],[data-hand]').forEach(h => { if (!h._words || !h._hwsvg || !h.offsetWidth) return;
  const by = {}; h._hwsvg.querySelectorAll('path[data-w]').forEach(p => by[p.getAttribute('data-w')] = p);
  h._words.forEach((w, i) => { const letters = [...w.textContent].filter(c => HandScript.glyph(c, () => .5, 1)).length; if (!letters) return; words++;
    const p = by[i], got = p ? ((p.getAttribute('d') || '').match(/M/g) || []).length : 0; if (got < letters) bad.push(w.textContent + ':' + got + '/' + letters); }); });
  return { words, bad }; })()"""

def incomplete(s, keys=None):
    return {k: v for k, v in s.items() if v and (keys is None or k in keys)}

def wait_done(page, ids, limit=10000):
    t0 = time.time()
    while (time.time() - t0) * 1000 < limit:
        s = page.evaluate(STATE)
        if all(s[i] == 0 for i in ids) and s['nibs'] == 0: return round(time.time() - t0, 2)
        page.wait_for_timeout(100)
    return None

def settle(page, quiet_ms=300, limit=6000):
    # wait until a smooth scroll has come to rest
    t0 = time.time(); last = None; still = 0
    while (time.time() - t0) * 1000 < limit:
        y = page.evaluate('Math.round(scrollY)')
        still = still + 50 if y == last else 0; last = y
        if still >= quiet_ms: return
        page.wait_for_timeout(50)

def scroll_through(page, step=600, pause=450):
    H = page.evaluate('document.documentElement.scrollHeight')
    for y in range(0, H, step): page.evaluate("y => window.scrollTo({top: y, behavior: 'instant'})", y); page.wait_for_timeout(pause)

def main():
    global BROWSER
    ap = argparse.ArgumentParser(); ap.add_argument('--quick', action='store_true')
    ap.add_argument('--browser', choices=['chromium', 'firefox', 'webkit'], default='chromium')
    ap.add_argument('--url', help='test this running server instead of serving ./site')
    args = ap.parse_args(); BROWSER = args.browser
    httpd, url = (None, args.url.split('#')[0]) if args.url else serve()
    print('testing %s in %s' % (url, BROWSER), flush=True)
    zones = ['hello', 'made', 'ai', 'path', 'maths', 'school', 'hi']
    with sync_playwright() as p:
        # 1 + 2: coverage and stroke integrity
        b, page, errs = new_page(p, 1440, 900)
        page.goto(url); page.wait_for_timeout(800)
        miss = page.evaluate("""(() => { const m = new Set(); document.querySelectorAll('[data-write],[data-hand]').forEach(e => { for (const c of e.textContent) { if (/\\s/.test(c)) continue; if (!HandScript.glyph(c, () => .5, 1)) m.add(c); } }); return [...m]; })()""")
        check('handwriting can draw every character on the page', not miss, miss)
        page.evaluate("document.documentElement.classList.contains('hw-on')") or check('hand-lettering switched on', False)
        scroll_through(page, 500, 450); page.wait_for_timeout(3500)
        r = page.evaluate(STROKES); check('stroke integrity, written live (%d words)' % r['words'], not r['bad'], r['bad'][:5])
        check('no console errors (live pass)', not errs, errs[:3]); b.close()
        b, page, errs = new_page(p, 1440, 900)
        page.goto(url); page.wait_for_timeout(300)
        page.evaluate("window.dispatchEvent(new Event('beforeprint'))"); page.wait_for_timeout(400)
        r = page.evaluate(STROKES); check('stroke integrity, finished at once (%d words)' % r['words'], not r['bad'], r['bad'][:5]); b.close()

        # 3: completion and overflow at three sizes, plus reduced motion
        for (w, h, red) in [(1440, 900, False), (820, 1180, False), (390, 844, False), (1440, 900, True)]:
            b, page, errs = new_page(p, w, h, reduced=red)
            page.goto(url); page.wait_for_timeout(1200)
            if not red: scroll_through(page); page.wait_for_timeout(4000)
            ov = page.evaluate('[document.documentElement.scrollWidth, innerWidth]')
            st = incomplete(page.evaluate(STATE))
            label = '%dx%d %s' % (w, h, 'reduced motion' if red else 'animated')
            check('complete at ' + label, not st, st)
            check('no sideways overflow at ' + label, ov[0] <= ov[1], ov)
            check('no console errors at ' + label, not errs, errs[:3]); b.close()

        # 4: edge cases
        sizes = [(1440, 900)] if args.quick else [(1440, 900), (390, 844)]
        for (w, h) in sizes:
            tag = '%dpx' % w
            b, page, errs = new_page(p, w, h)
            page.goto(url); page.wait_for_timeout(600)
            H = page.evaluate('document.documentElement.scrollHeight')
            for y in range(0, H, 320): page.evaluate("y => window.scrollTo({top: y, behavior: 'instant'})", y); page.wait_for_timeout(16)
            left = incomplete(page.evaluate(STATE), zones[:-1])
            check('fast fling: everything flown past is complete (%s)' % tag, not left, left)
            t = wait_done(page, zones); check('fast fling: landing region completes (%s)' % tag, t is not None and t < 4, t); b.close()

            b, page, errs = new_page(p, w, h)
            page.goto(url); page.wait_for_timeout(500)
            if w > 900: page.click('.nav a[href="#hi"]')
            else: page.click('.pages-btn'); page.wait_for_timeout(200); page.click('#index a[href="#hi"]')
            settle(page)
            above = wait_done(page, zones[:-1], 1500)
            check('nav jump: regions above are complete once you arrive (%s)' % tag, above is not None, incomplete(page.evaluate(STATE), zones[:-1]))
            check('nav jump: target completes (%s)' % tag, wait_done(page, ['hi']) is not None); b.close()

        b, page, errs = new_page(p, 1440, 900)
        page.goto(url + '#maths')
        above = wait_done(page, zones[:4], 2000)
        check('deep link #maths: regions above are complete within moments of arriving', above is not None, incomplete(page.evaluate(STATE), zones[:4]))
        check('deep link #maths: maths completes', wait_done(page, ['maths']) is not None); b.close()

        b, page, errs = new_page(p, 1440, 900)
        page.goto(url); page.wait_for_timeout(400)
        page.focus('#hi .links a'); page.wait_for_timeout(80)
        check('keyboard focus completes the focused region at once', page.evaluate(STATE)['hi'] == 0); b.close()

        b, page, errs = new_page(p, 1440, 900)
        page.goto(url); page.wait_for_timeout(450)
        page.set_viewport_size({'width': 1000, 'height': 800}); page.wait_for_timeout(400)
        s = page.evaluate(STATE)
        check('resize mid-animation finishes cleanly', s['hello'] == 0 and s['nibs'] == 0, s); b.close()

        b, page, errs = new_page(p, 1440, 900)
        page.goto(url); page.wait_for_timeout(300)
        page.evaluate("window.dispatchEvent(new Event('beforeprint'))"); page.wait_for_timeout(100)
        left = incomplete(page.evaluate(STATE)); check('print completes everything', not left, left); b.close()

        b, page, errs = new_page(p, 1440, 900)
        page.goto(url); page.wait_for_timeout(300)
        page.evaluate("window.scrollTo({top: document.getElementById('path').getBoundingClientRect().top + scrollY - 80, behavior: 'instant'})"); page.wait_for_timeout(250)
        page.evaluate("window.scrollTo({top: 0, behavior: 'instant'})")
        check('scrolling back: a half-written region finishes off-screen', wait_done(page, ['path'], 2000) is not None)
        check('no console errors (edge cases)', not errs, errs[:3]); b.close()
    if httpd: httpd.shutdown()
    failed = [r for r in RESULTS if not r[1]]
    print('\n%d checks, %d failed' % (len(RESULTS), len(failed)))
    sys.exit(1 if failed else 0)

if __name__ == '__main__':
    main()
