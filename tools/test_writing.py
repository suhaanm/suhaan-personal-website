#!/usr/bin/env python3
"""End-to-end checks for the writing pages (/article and /article/<slug>).

The checks run on a throwaway copy of site/, built with `tools/build_articles.py --out TMP --with tools/fixtures`, so
the specimen page in tools/fixtures/ (which uses every piece an article can use) is always there to test, even before
any real article is published. The copy is served with tools/serve.py's handler (clean URLs, _headers with the CSP,
_redirects) and a real browser checks:
  1. every page loads with no console errors (CSP violations included)
  2. no typeface shows through: every piece of text is set in Suhaan Hand, and the font can draw every character
  3. no sideways overflow at 1440, 1100, 820, 390 and 320 pixels wide
  4. every internal link and image works, screenshots included
  5. notes and the project card sit in the margin on wide screens, clear of the text and of each other;
     on a phone a note opens under its line
  6. the contents link to real headings and tick the section being read
  7. the highlighter draws as it scrolls into view, and is already drawn with reduced motion
  8. the feed and the sitemap list every article, and the landing page links to the list
and, without a browser, that site/ itself holds only real articles: nothing from tools/fixtures/ or from the local-only
articles/_reference/, and an empty list says so.

Usage:
  python tools/test_writing.py                     # Chromium
  python tools/test_writing.py --browser webkit    # or firefox (needs `python -m playwright install webkit`)
Exits 0 if everything passes, 1 otherwise.
"""
import argparse, functools, http.server, importlib.util, pathlib, re, shutil, subprocess, sys, tempfile, threading, urllib.request
import xml.etree.ElementTree as ET
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
SITE = ROOT / 'site'
FIXTURES = ROOT / 'tools' / 'fixtures'
REFERENCE = ROOT / 'articles' / '_reference'
SPECIMEN = '/article/specimen'
spec = importlib.util.spec_from_file_location('serve', ROOT / 'tools' / 'serve.py')
serve = importlib.util.module_from_spec(spec); spec.loader.exec_module(serve)
CHARS = set((ROOT / 'tools' / 'suhaan-hand-chars.txt').read_text().rstrip('\n')) | set('\n\t\u00a0')
RESULTS = []


def check(name, ok, detail=''):
    RESULTS.append((name, bool(ok)))
    print(('PASS ' if ok else 'FAIL ') + name + ((' | ' + str(detail)) if detail and not ok else ''), flush=True)


def front(path):
    """(draft?, slug) of a Markdown article"""
    head = path.read_text().split('\n---\n', 1)[0]
    return bool(re.search(r'^draft:\s*true\b', head, re.M | re.I)), path.stem


def check_live_folder():
    """site/ holds only the real articles: no fixture, nothing local-only, an honest empty state"""
    real = sorted(slug for draft, slug in map(front, (ROOT / 'articles').glob('*.md')) if not draft)
    built = sorted(p.stem for p in (SITE / 'article').glob('*.html'))
    check('site/ has exactly the real articles (run tools/build_articles.py if not)', built == real, {'built': built, 'articles/': real})
    fixtures = [p.stem for p in FIXTURES.glob('*.md')] + [str(p.relative_to(FIXTURES / 'site')) for p in (FIXTURES / 'site').rglob('*') if p.is_file()]
    leaked = [f for f in fixtures if (SITE / 'article' / (f + '.html')).exists() or (SITE / f).exists()]
    check('no test fixture is in site/', not leaked, leaked)
    if REFERENCE.is_dir():
        refs = [p.stem for p in REFERENCE.glob('*.md')]
        files = [str(p.relative_to(REFERENCE / 'site')) for p in (REFERENCE / 'site').rglob('*') if p.is_file()] if (REFERENCE / 'site').is_dir() else []
        leaked = [r for r in refs if (SITE / 'article' / (r + '.html')).exists() or ('/article/%s<' % r) in (SITE / 'sitemap.xml').read_text()] + [f for f in files if (SITE / f).exists()]
        check('nothing from the local-only articles/_reference/ is in site/', not leaked, leaked)
    listed = (SITE / 'article.html').read_text()
    check('the list says it is empty exactly when there is nothing to list', ('class="empty"' in listed) == (not real))
    feed = ET.parse(SITE / 'article' / 'feed.xml')
    in_feed = sorted(i.findtext('link').rsplit('/', 1)[-1] for i in feed.iter('item'))
    check("site/'s feed lists exactly the real articles", in_feed == real, in_feed)


def build_copy():
    tmp = pathlib.Path(tempfile.mkdtemp(prefix='writing-test-'))
    out = tmp / 'site'
    r = subprocess.run([sys.executable, str(ROOT / 'tools' / 'build_articles.py'), '--out', str(out), '--with', str(FIXTURES)], capture_output=True, text=True)
    check('the pages build, with the specimen page', r.returncode == 0 and (out / 'article' / 'specimen.html').exists(), (r.stderr or r.stdout)[-400:])
    return tmp, out


def start(root):
    serve.use_root(root)

    class Quiet(serve.Handler):
        def log_message(self, *a): pass
    httpd = serve.Server(('127.0.0.1', 0), functools.partial(Quiet, directory=str(serve.SITE)))
    httpd.handle_error = lambda *a: None   # a browser dropping a request it no longer needs is not a failure
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd, 'http://127.0.0.1:%d' % httpd.server_address[1]


FONTS_JS = """() => {
  const bad = [], seen = new Set();
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) {
    const n = walk.currentNode, el = n.parentElement;
    if (!n.textContent.trim() || !el || seen.has(el)) continue;
    seen.add(el);
    const cs = getComputedStyle(el), r = el.getBoundingClientRect();
    if (cs.visibility === 'hidden' || cs.display === 'none' || (!r.width && !r.height)) continue;
    if (!/^"?Suhaan Hand/.test(cs.fontFamily)) bad.push(el.tagName + '.' + el.className + ': ' + cs.fontFamily);
  }
  return bad.slice(0, 5);
}"""

# boxes in the margin: each clear of the text column, inside the window, and clear of each other
MARGIN_JS = """() => {
  const p = document.querySelector('.prose').getBoundingClientRect(), box = e => e.getBoundingClientRect();
  const items = [...document.querySelectorAll('.prose .slip, .sn, .prose .sticky')].map(e => [e.className.split(' ')[0], box(e)]);
  const out = items.map(([c, r]) => [c, r.left >= p.right + 8, r.width > 100, r.right <= innerWidth]);
  const overlaps = [];
  for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
    const a = items[i][1], b = items[j][1];
    if (a.left < b.right - 6 && b.left < a.right - 6 && a.top < b.bottom - 6 && b.top < a.bottom - 6) overlaps.push(items[i][0] + '/' + items[j][0]);
  }
  return { items: out, overlaps };
}"""


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--browser', default='chromium', choices=['chromium', 'firefox', 'webkit'])
    a = ap.parse_args()
    check_live_folder()
    tmp, copy = build_copy()
    httpd, base = start(copy)
    slugs = sorted(p.stem for p in (copy / 'article').glob('*.html'))
    pages = ['/article'] + ['/article/' + s for s in slugs]
    try:
        with sync_playwright() as p:
            browser = getattr(p, a.browser).launch()

            def page_at(w, h=900, reduced=False):
                ctx = browser.new_context(viewport={'width': w, 'height': h}, reduced_motion='reduce' if reduced else 'no-preference')
                pg = ctx.new_page(); errs = []
                pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
                pg.on('pageerror', lambda e: errs.append(str(e)))
                return ctx, pg, errs

            links, imgs = set(), set()
            for path in pages:
                ctx, pg, errs = page_at(1440)
                r = pg.goto(base + path, wait_until='networkidle')
                pg.evaluate('document.fonts.ready')
                check('%s loads' % path, r and r.status == 200, r and r.status)
                text = pg.evaluate('document.body.innerText')
                check('%s: the typeface can draw every character' % path, not (set(text) - CHARS), sorted(set(text) - CHARS))
                check('%s: every piece of text is in Suhaan Hand' % path, not pg.evaluate(FONTS_JS), pg.evaluate(FONTS_JS))
                faces = pg.evaluate("[...document.fonts].filter(f => f.family.startsWith('Suhaan Hand') && f.status === 'error').map(f => f.family)")
                check('%s: the fonts load' % path, not faces, faces)
                links |= set(pg.evaluate("[...document.querySelectorAll('a[href^=\"/\"]')].map(a => a.getAttribute('href'))"))
                broken = pg.evaluate("[...document.images].filter(i => !i.complete || !i.naturalWidth).map(i => i.src)")
                if broken:   # lazy images: bring them in and look again
                    pg.evaluate("[...document.images].forEach(i => i.loading = 'eager')"); pg.wait_for_timeout(800)
                    broken = pg.evaluate("[...document.images].filter(i => !i.complete || !i.naturalWidth).map(i => i.src)")
                check('%s: every image loads' % path, not broken, broken)
                check('%s: no console errors' % path, not errs, errs[:3])
                ctx.close()
                for w in (1100, 820, 390, 320):
                    ctx, pg, _ = page_at(w, 800)
                    pg.goto(base + path, wait_until='networkidle'); pg.evaluate('document.fonts.ready')
                    o = pg.evaluate('[document.documentElement.scrollWidth, document.documentElement.clientWidth]')
                    check('%s: no sideways overflow at %dpx' % (path, w), o[0] <= o[1], o)
                    ctx.close()

            bad = []
            for href in sorted(links):
                try:
                    code = urllib.request.urlopen(base + href).status
                except Exception as e:
                    code = getattr(e, 'code', str(e))
                if code != 200:
                    bad.append((href, code))
            check('every internal link works (%d)' % len(links), not bad, bad)

            # the specimen page has one of everything
            ctx, pg, _ = page_at(1440); pg.goto(base + SPECIMEN, wait_until='networkidle'); pg.evaluate('document.fonts.ready')
            res = pg.evaluate(MARGIN_JS)
            check('the project card, notes and sticky notes sit in the margin, clear of the text (1440px)',
                  res['items'] and all(all(x[1:]) for x in res['items']) and any(x[0] == 'slip' for x in res['items']), res['items'])
            check('and clear of each other', not res['overlaps'], res['overlaps'])
            shots = pg.evaluate("""async () => { const s = [...document.querySelectorAll('.fig.shot img')]; s.forEach(i => i.loading = 'eager');
              await Promise.all(s.map(i => i.decode().catch(() => null))); return s.map(i => [i.naturalWidth, i.width, !!i.getAttribute('width')]); }""")
            check('screenshots load, and know their size before they do', shots and all(n and w and has for n, w, has in shots), shots)
            check('the project card links to the code and the live site', pg.locator('.slip a[href^="https://github.com/"]').count() == 1 and pg.locator('.slip a[href^="https://suhaanmobhani.com"]').count() == 1)
            card = pg.locator('.prose .try a')
            card.scroll_into_view_if_needed()
            check('the card has a button that opens the game', card.count() == 1 and card.bounding_box()['height'] >= 40)
            card.click(); pg.wait_for_load_state('networkidle')
            check('and pressing it gets there', pg.url.endswith('/play/monopoly-bot'), pg.url)
            pg.go_back(wait_until='networkidle'); pg.evaluate('document.fonts.ready')
            toc = pg.evaluate("[...document.querySelectorAll('.toc a')].map(a => a.getAttribute('href'))")
            check('the specimen has contents (3+ sections)', len(toc) >= 3, toc)
            if toc:
                missing = [h for h in toc if not pg.evaluate('h => !!document.getElementById(h.slice(1))', h)]
                check('the contents link to real headings', not missing, missing)
                pg.evaluate("h => document.getElementById(h.slice(1)).scrollIntoView({block: 'start', behavior: 'instant'})", toc[-1]); pg.wait_for_timeout(500)
                on = pg.evaluate("(document.querySelector('.toc a.on') || {}).hash || null")
                check('the contents tick the section being read', on == toc[-1], on)
            marks = pg.evaluate("document.querySelectorAll('.prose mark').length")
            check('the specimen has a highlight', marks)
            if marks:
                pg.evaluate("scrollTo({top: 0, behavior: 'instant'})"); pg.wait_for_timeout(200)
                pg.evaluate("document.querySelector('.prose mark').scrollIntoView({block: 'center', behavior: 'instant'})"); pg.wait_for_timeout(500)
                check('the highlighter draws as it scrolls into view', pg.evaluate("document.querySelector('.prose mark').classList.contains('in')"))
            ctx.close()
            ctx, pg, _ = page_at(1440, reduced=True); pg.goto(base + SPECIMEN, wait_until='networkidle')
            check('with reduced motion, every highlight is already drawn', pg.evaluate("[...document.querySelectorAll('.prose mark')].every(m => m.classList.contains('in'))"))
            ctx.close()
            ctx, pg, _ = page_at(390, 844); pg.goto(base + SPECIMEN, wait_until='networkidle'); pg.evaluate('document.fonts.ready')
            slip = pg.evaluate("(() => { const s = document.querySelector('.prose .slip').getBoundingClientRect(), p = document.querySelector('.prose').getBoundingClientRect(); return [s.left >= p.left - 6, s.right <= p.right + 6, s.width > 200]; })()")
            check('on a phone, the project card sits in the text column', all(slip), slip)
            ref = pg.locator('.sn-ref').first; note = pg.locator('.sn').first
            hidden = not note.is_visible()
            ref.scroll_into_view_if_needed(); ref.click(); pg.wait_for_timeout(300)
            check('on a phone, a note opens under its line when you tap its number', hidden and note.is_visible() and ref.get_attribute('aria-expanded') == 'true')
            ref.click(); pg.wait_for_timeout(200)
            check('and closes again', not note.is_visible() and ref.get_attribute('aria-expanded') == 'false')
            ctx.close()

            ctx, pg, _ = page_at(1440); pg.goto(base + '/', wait_until='domcontentloaded')
            check('the landing page links to the writing', pg.locator('.nav a[href="/article"]').count() == 1 and pg.locator('#index a[href="/article"]').count() == 1)
            ctx.close()
            browser.close()

        feed = ET.fromstring(urllib.request.urlopen(base + '/article/feed.xml').read())
        in_feed = {i.findtext('link').rsplit('/', 1)[-1] for i in feed.iter('item')}
        sm = urllib.request.urlopen(base + '/sitemap.xml').read().decode()
        drafts = {s for s in slugs if 'name="robots" content="noindex"' in (copy / 'article' / (s + '.html')).read_text()}
        check('the feed lists every article', in_feed == set(slugs) - drafts, in_feed ^ (set(slugs) - drafts))
        check('the sitemap lists the list and every article', '/article</loc>' in sm and all(('/article/%s</loc>' % s) in sm for s in set(slugs) - drafts))
    finally:
        httpd.shutdown()
        shutil.rmtree(tmp, ignore_errors=True)
    failed = [n for n, ok in RESULTS if not ok]
    print('%d checks, %d failed' % (len(RESULTS), len(failed)))
    sys.exit(1 if failed else 0)


if __name__ == '__main__':
    main()
