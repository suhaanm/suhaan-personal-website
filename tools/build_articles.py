#!/usr/bin/env python3
"""Builds the writing pages from the Markdown files in articles/.

  articles/<slug>.md   ->  site/article/<slug>.html   served at /article/<slug>
                           site/article.html          the list, served at /article
                           site/article/feed.xml      RSS
                           site/sitemap.xml           home, the list and every article

The site has no build step on deploy, so run this after editing an article and commit what it writes.
It uses only the standard library, and it stops if a page has a character the typeface cannot draw, or if an
article's prose has a dash in it (see tools/article-style.md, which sets how every article reads).

An article starts with front matter:

  ---
  title: Teaching a website to write
  date: 2026-12-08
  dek: One sentence that sells it. Shown under the title, in the list, in search results and on share cards.
  doodle: pencil            # optional: a landing-page doodle from site/assets/ink/doodle-<name>.svg
  tags: [this site]         # optional
  updated: 2026-12-10       # optional
  draft: true               # optional: only built with --drafts, and never listed in the feed or sitemap
  ---

An article about a project can add these, which are drawn into the margin beside the opening ("the project"):

  project: Tutix                    # the project's name
  built: 2026                       # when
  stack: [Python, Twilio]           # what it is built with (each one circled by hand)
  repo: suhaanm/tutix               # GitHub owner/name, or any URL to the code
  site: https://tutix.ai            # where to try it
  doodle: /assets/writing/tutix/doodle.svg   # a doodle can also be a path, e.g. one drawn with tools/make_figure.py

Then Markdown, plus a few notebook extras:
  ^[a side note]              a note in the margin (tap to open on phones)
  ==highlighted==             a highlighter swash, drawn as it scrolls into view
  ~~word~~                    a crossed-out word (a playful correction, hidden from screen readers)
  ![alt](src "caption")       a figure; add {.wide} at the end to let it run into the margin
  ![alt](src "caption"){.shot}   a screenshot, taped in like a photo ({.shot .wide}, or {.shot .phone} for a phone screen)
  :::sticky ... :::           a sticky note in the margin (a pull quote)
  :::wide ... :::             anything that should run into the margin
  :::pair ... :::             two figures or screenshots side by side (one above the other on a phone)
  :::numbers ... :::          a list whose **bold** part is a number worth showing big (facts only, with a source)
  :::steps ... :::            an ordered list drawn as numbered steps
  :::try ... :::              a card inviting the reader to try the thing: a **bold** line, a sentence, and a link on its own line (the button)
  ```js title="board.js"      code on squared paper, with an optional label

Usage:
  python tools/build_articles.py            # build the pages
  python tools/build_articles.py --drafts   # also build drafts (to preview them locally)
  python tools/build_articles.py --og       # also draw each article's share image (needs Playwright)
  python tools/build_articles.py --out /tmp/preview --with articles/_reference
      # build a throwaway copy of site/ that also has the articles in another folder (its site/ folder is copied
      # over the copy, for their images). Serve it with: python tools/serve.py --root /tmp/preview
"""
import argparse, datetime, html, json, math, pathlib, re, shutil, struct, sys
from email.utils import format_datetime

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / 'articles'
SITE = ROOT / 'site'
OUT = SITE / 'article'
BASE = 'https://suhaanmobhani.com'
AUTHOR = 'Suhaan Mobhani'
CHARS = set((ROOT / 'tools' / 'suhaan-hand-chars.txt').read_text().rstrip('\n')) | set('\n\t')
FONT_VERSION = '2'          # bump with the ?v= in writing.css whenever tools/make_font.py rebuilds the fonts
CSS_VERSION = '3'           # bump when writing.css changes in a way the pages depend on, so no page meets an old stylesheet
MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']


def esc(s):
    return html.escape(s, quote=True)


def long_date(d):
    return '%d %s %d' % (d.day, MONTHS[d.month - 1], d.year)


def slugify(s):
    s = re.sub(r'<[^>]+>', '', s)
    s = html.unescape(s).lower().replace('\u2019', '').replace("'", '')
    return re.sub(r'[^a-z0-9]+', '-', s).strip('-') or 'section'


# ---------------------------------------------------------------- front matter

def front_matter(text, path):
    if not text.startswith('---\n'):
        sys.exit('%s: no front matter' % path)
    end = text.index('\n---\n', 4)
    meta = {}
    for line in text[4:end].splitlines():
        line = re.sub(r'\s+#.*$', '', line)
        if not line.strip():
            continue
        k, _, v = line.partition(':')
        v = v.strip()
        if v.startswith('[') and v.endswith(']'):
            v = [x.strip().strip('"\'') for x in v[1:-1].split(',') if x.strip()]
        elif v.lower() in ('true', 'false'):
            v = v.lower() == 'true'
        elif len(v) > 1 and v[0] == v[-1] and v[0] in '"\'':
            v = v[1:-1]
        meta[k.strip()] = v
    for k in ('title', 'date', 'dek'):
        if k not in meta:
            sys.exit('%s: front matter needs %s' % (path, k))
    return meta, text[end + 5:]


# ---------------------------------------------------------------- images

def image_size(path):
    """(width, height) of an SVG, PNG, JPEG, GIF or WebP file, or None"""
    try:
        b = path.read_bytes()
    except OSError:
        return None
    if path.suffix == '.svg':
        m = re.search(rb'viewBox="([-\d. ]+)"', b[:800])
        return tuple(round(float(v)) for v in m.group(1).split()[2:]) if m else None
    if b[:8] == b'\x89PNG\r\n\x1a\n':
        return struct.unpack('>II', b[16:24])
    if b[:6] in (b'GIF87a', b'GIF89a'):
        return struct.unpack('<HH', b[6:10])
    if b[:4] == b'RIFF' and b[8:12] == b'WEBP':
        kind = b[12:16]
        if kind == b'VP8 ':
            w, h = struct.unpack('<HH', b[26:30]); return w & 0x3fff, h & 0x3fff
        if kind == b'VP8L':
            v = int.from_bytes(b[21:25], 'little'); return (v & 0x3fff) + 1, ((v >> 14) & 0x3fff) + 1
        if kind == b'VP8X':
            return int.from_bytes(b[24:27], 'little') + 1, int.from_bytes(b[27:30], 'little') + 1
    if b[:2] == b'\xff\xd8':
        i = 2
        while i < len(b) - 9:
            if b[i] != 0xff:
                i += 1; continue
            marker, size = b[i + 1], struct.unpack('>H', b[i + 2:i + 4])[0]
            if marker in (0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf):
                h, w = struct.unpack('>HH', b[i + 5:i + 9]); return w, h
            i += 2 + size
    return None


# ---------------------------------------------------------------- Markdown

def match_bracket(s, i):
    """index of the ] matching the [ at s[i], or None"""
    depth = 0
    for j in range(i, len(s)):
        if s[j] == '\\':
            continue
        if s[j] == '[':
            depth += 1
        elif s[j] == ']':
            depth -= 1
            if depth == 0:
                return j
    return None


INLINE_TAG = re.compile(r'</?(?:br|kbd|span|abbr|sub|sup|small|time)\b[^<>]*>')
CODE_RX = {
    'js': re.compile(r'(?P<c>//[^\n]*|/\*.*?\*/)|(?P<s>"(?:\\.|[^"\\\n])*"|\'(?:\\.|[^\'\\\n])*\'|`(?:\\.|[^`\\])*`)', re.S),
    'python': re.compile(r'(?P<c>#[^\n]*)|(?P<s>"""(?:.|\n)*?"""|\'\'\'(?:.|\n)*?\'\'\'|"(?:\\.|[^"\\\n])*"|\'(?:\\.|[^\'\\\n])*\')'),
    'css': re.compile(r'(?P<c>/\*.*?\*/)|(?P<s>"[^"\n]*"|\'[^\'\n]*\')', re.S),
}
CODE_RX['javascript'] = CODE_RX['js']
CODE_RX['py'] = CODE_RX['python']
CODE_RX['bash'] = CODE_RX['sh'] = re.compile(r'(?P<c>(?<![\w$])#[^\n]*)|(?P<s>"(?:\\.|[^"\\\n])*"|\'[^\'\n]*\')')


class Renderer:
    def __init__(self):
        self.notes = 0
        self.toc = []
        self.prev = ' '
        self.paras = 0
        self.has_code = False

    # ---- inline
    def text(self, t):
        """plain text: typographer's quotes and dashes, then escaped"""
        t = t.replace('---', '\u2014').replace('--', '\u2013').replace('...', '\u2026')
        out = []
        for ch in t:
            if ch == '"':
                ch = '\u201c' if self.prev in ' \n\t([{\u2014\u2013/' or self.prev == '\u2018' else '\u201d'
            elif ch == "'":
                ch = '\u2018' if self.prev in ' \n\t([{\u2014\u2013/\u201c' else '\u2019'
            out.append(ch)
            self.prev = ch
        return esc(''.join(out))

    def inline(self, s):
        out, buf, i, n = [], [], 0, len(s)

        def flush():
            if buf:
                out.append(self.text(''.join(buf)))
                buf.clear()

        while i < n:
            c = s[i]
            if c == '\\' and i + 1 < n:
                buf.append(s[i + 1]); i += 2; continue
            if c == '`':
                j = s.find('`', i + 1)
                if j > i:
                    flush(); out.append('<code>%s</code>' % esc(s[i + 1:j])); self.prev = 'x'; i = j + 1; continue
            if s.startswith('^[', i):
                j = match_bracket(s, i + 1)
                if j:
                    # the note's number stays on the line with the word before it
                    pending = ''.join(buf)
                    head, sp, tail = pending.rpartition(' ')
                    if tail and not tail.isspace():
                        buf[:] = list(head + sp); flush()
                        out.append('<span class="nw">%s%s</span>' % (self.text(tail), self.note(s[i + 2:j])))
                    else:
                        flush(); out.append(self.note(s[i + 2:j]))
                    i = j + 1; continue
            if c == '[':
                j = match_bracket(s, i)
                if j and j + 1 < n and s[j + 1] == '(':
                    k = s.find(')', j + 2)
                    if k > j:
                        flush()
                        url = s[j + 2:k].strip()
                        ext = re.match(r'https?://', url) and not url.startswith(BASE)
                        attrs = ' target="_blank" rel="noopener"' if ext else ''
                        out.append('<a href="%s"%s>%s</a>' % (esc(url), attrs, self.inline(s[i + 1:j])))
                        i = k + 1; continue
            done = False
            for mark, tag in (('**', 'strong'), ('==', 'mark'), ('~~', 'xo')):
                if s.startswith(mark, i):
                    k = s.find(mark, i + 2)
                    if k > i + 2:
                        flush()
                        inner = self.inline(s[i + 2:k])
                        out.append('<s class="xo" aria-hidden="true">%s</s>' % inner if tag == 'xo' else '<%s>%s</%s>' % (tag, inner, tag))
                        i = k + 2; done = True
                    break
            if done:
                continue
            if c in '*_' and i + 1 < n and s[i + 1] not in ' *_' and (c == '*' or self.prev in ' \n([\u2014\u2013"\u201c\u2018'):
                k = i + 1
                while True:
                    k = s.find(c, k)
                    if k < 0 or s[k - 1] != ' ':
                        break
                    k += 1
                if k > i + 1 and (c == '*' or k + 1 >= n or not s[k + 1].isalnum()):
                    flush(); out.append('<em>%s</em>' % self.inline(s[i + 1:k])); i = k + 1; continue
            if c == '<':
                m = INLINE_TAG.match(s, i)
                if m:
                    flush(); out.append(m.group(0)); i = m.end(); continue
            buf.append(c); i += 1
        flush()
        return ''.join(out)

    def note(self, src):
        self.notes += 1
        k, prev = self.notes, self.prev
        nid = 'note-%d' % k
        body = self.inline(src.strip())
        self.prev = prev
        return ('<button class="sn-ref" type="button" aria-expanded="false" aria-controls="%s" aria-label="Note %d">%d</button>'
                '<span class="sn" id="%s" role="note"><span class="sn-n" aria-hidden="true">%d</span> %s</span>') % (nid, k, k, nid, k, body)

    # ---- blocks
    def para(self, src):
        self.prev = ' '
        self.paras += 1
        cls = ' class="lede"' if self.paras == 1 and not self.toc else ''
        return '<p%s>%s</p>' % (cls, self.inline(' '.join(l.strip() for l in src)))

    def code(self, lines, lang, title):
        self.has_code = True
        src = '\n'.join(lines)
        rx = CODE_RX.get((lang or '').lower())
        if rx:
            parts, last = [], 0
            for m in rx.finditer(src):
                parts.append(esc(src[last:m.start()]))
                parts.append('<span class="%s">%s</span>' % ('c' if m.group('c') else 's', esc(m.group(0))))
                last = m.end()
            parts.append(esc(src[last:]))
            body = ''.join(parts)
        else:
            body = esc(src)
        label = '<figcaption class="code-label">%s</figcaption>' % self.inline(title) if title else ''
        return '<figure class="code">%s<pre tabindex="0"><code>%s</code></pre></figure>' % (label, body)

    def figure(self, alt, src, cap, cls):
        size = ''
        wh = image_size(SITE / src.lstrip('/')) if src.startswith('/') else None
        if wh:
            size = ' width="%d" height="%d"' % wh
        self.prev = ' '
        capt = '<figcaption>%s</figcaption>' % self.inline(cap) if cap else ''
        tape = '<span class="tape" aria-hidden="true"></span>' if 'shot' in cls else ''
        return '<figure class="fig%s">%s<img src="%s" alt="%s"%s loading="lazy" decoding="async">%s</figure>' % (
            ''.join(' ' + c for c in cls), tape, esc(src), esc(alt), size, capt)

    def heading(self, level, src):
        self.prev = ' '
        inner = self.inline(src)
        hid = slugify(inner)
        if level == 2:
            self.toc.append((hid, inner))
        return '<h%d id="%s">%s</h%d>' % (level, hid, inner, level)

    def items(self, lines, ordered):
        items, cur = [], []
        rx = re.compile(r'^\s*(\d+[.)]|[-*])\s+')
        for l in lines:
            if rx.match(l):
                if cur:
                    items.append(cur)
                cur = [rx.sub('', l, count=1)]
            else:
                cur.append(l.strip())
        if cur:
            items.append(cur)
        lis = []
        for it in items:
            self.prev = ' '
            lis.append('<li>%s</li>' % self.inline(' '.join(it)))
        tag = 'ol' if ordered else 'ul'
        return '<%s>%s</%s>' % (tag, ''.join(lis), tag)

    def blocks(self, md):
        lines, out, i = md.split('\n'), [], 0
        start = re.compile(r'^(```|:::|#{2,4}\s|>|\s*[-*]\s+|\s*\d+[.)]\s+|!\[|<(?:div|figure|aside|section|svg|table|details|p)\b|(-{3,}|\*{3,})\s*$)')
        while i < len(lines):
            ln = lines[i]
            if not ln.strip():
                i += 1; continue
            m = re.match(r'^```([\w-]+)?(?:\s+title="([^"]*)")?\s*$', ln)
            if m:
                j = i + 1
                while j < len(lines) and not lines[j].startswith('```'):
                    j += 1
                out.append(self.code(lines[i + 1:j], m.group(1), m.group(2)))
                i = j + 1; continue
            m = re.match(r'^:::\s*([\w-]+)\s*$', ln)
            if m:
                j = i + 1
                while j < len(lines) and lines[j].strip() != ':::':
                    j += 1
                inner = self.blocks('\n'.join(lines[i + 1:j]))
                name = m.group(1)
                out.append('<aside class="%s">%s</aside>' % (name, inner) if name in ('sticky', 'try') else '<div class="%s">%s</div>' % (name, inner))
                i = j + 1; continue
            m = re.match(r'^(#{2,4})\s+(.*?)\s*#*$', ln)
            if m:
                out.append(self.heading(len(m.group(1)), m.group(2))); i += 1; continue
            if re.match(r'^(-{3,}|\*{3,})\s*$', ln):
                out.append('<hr>'); i += 1; continue
            if ln.startswith('>'):
                j = i
                while j < len(lines) and lines[j].startswith('>'):
                    j += 1
                out.append('<blockquote>%s</blockquote>' % self.blocks('\n'.join(re.sub(r'^> ?', '', l) for l in lines[i:j])))
                i = j; continue
            m = re.match(r'^\s*(\d+[.)]|[-*])\s+', ln)
            if m:
                j = i + 1
                while j < len(lines) and lines[j].strip() and (re.match(r'^\s*(\d+[.)]|[-*])\s+', lines[j]) or lines[j].startswith('  ')):
                    j += 1
                out.append(self.items(lines[i:j], m.group(1)[0].isdigit()))
                i = j; continue
            m = re.match(r'^!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)(?:\{([.\w\s-]+)\})?\s*$', ln)
            if m:
                cls = re.findall(r'\.([\w-]+)', m.group(4) or '')
                out.append(self.figure(m.group(1), m.group(2), m.group(3), cls)); i += 1; continue
            if re.match(r'^<(?:div|figure|aside|section|svg|table|details|p)\b', ln):
                j = i
                while j < len(lines) and lines[j].strip():
                    j += 1
                out.append('\n'.join(lines[i:j]))
                i = j; continue
            j = i + 1
            while j < len(lines) and lines[j].strip() and not start.match(lines[j]):
                j += 1
            out.append(self.para(lines[i:j]))
            i = j
        return '\n'.join(out)


# ---------------------------------------------------------------- pages

def head(title, desc, url, image, image_alt, kind, extra=''):
    return '''<!doctype html>
<html lang="en-GB" data-theme="cream">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>{t}</title>
<meta name="description" content="{d}">
<link rel="canonical" href="{u}">
<meta property="og:type" content="{k}">
<meta property="og:site_name" content="Suhaan Mobhani">
<meta property="og:url" content="{u}">
<meta property="og:title" content="{t}">
<meta property="og:description" content="{d}">
<meta property="og:image" content="{i}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="{ia}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:image" content="{i}">
<meta name="theme-color" content="#f6eedc">
<link rel="icon" href="/assets/brand/favicon-32.png" sizes="32x32">
<link rel="apple-touch-icon" href="/assets/brand/apple-touch-icon.png">
<link rel="alternate" type="application/rss+xml" title="Suhaan Mobhani: writing" href="/article/feed.xml">
<link rel="preload" href="/assets/fonts/suhaan-hand-regular.woff2?v=%s" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/assets/fonts/suhaan-hand-bold.woff2?v=%s" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/assets/fonts/suhaan-hand-italic.woff2?v=%s" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/assets/css/writing.css?c={cv}">
<script>document.documentElement.classList.add('js');</script>
{x}</head>
'''.replace('?v=%s', '?v=' + FONT_VERSION).format(t=esc(title), d=esc(desc), u=esc(url), k=kind, i=esc(image), ia=esc(image_alt), x=extra, cv=CSS_VERSION)


def bar(current):
    cur = ' aria-current="page"' if current == 'list' else ' class="on"'
    return '''<a class="skip" href="#main">Skip to content</a>
<header class="bar">
  <a class="brand" href="/" aria-label="Suhaan Mobhani, home"><img class="brand-mark" src="/assets/ink/logo.svg" alt="" width="21" height="30"><span>suhaan\u2019s notebook</span></a>
  <nav class="nav" aria-label="Site"><a href="/">home</a><a href="/article"%s>writing</a><a class="cv-tag" href="/cv.pdf" target="_blank" rel="noopener">my CV \u2197</a></nav>
</header>
''' % cur


FOOT = '''<footer class="foot">
  <img class="foot-mark" src="/assets/ink/logo.svg" alt="" width="18" height="26">
  <p><a href="/">home</a> \u00b7 <a href="/article">writing</a> \u00b7 <a href="/article/feed.xml">RSS feed</a> \u00b7 <a href="mailto:suhaan@mobhani.com">suhaan@mobhani.com</a></p>
  <p class="legal">\u00a9 2026 Suhaan Mobhani</p>
</footer>
<script src="/assets/js/writing.js" defer></script>
</body>
</html>
'''


def jsonld(obj):
    return '<script type="application/ld+json">\n%s\n</script>\n' % json.dumps(obj, ensure_ascii=False).replace('</', '<\\/')


def doodle_src(a):
    name = a.get('doodle')
    if not name:
        return None
    src = name if name.startswith('/') else '/assets/ink/doodle-%s.svg' % name
    return src if (SITE / src.lstrip('/')).exists() else None


def doodle(a, cls):
    src = doodle_src(a)
    return '<img class="%s" src="%s" alt="" width="100" height="100" loading="lazy">' % (cls, esc(src)) if src else ''


def host(url):
    return re.sub(r'^https?://(www\.)?', '', url).rstrip('/')


def project_links(a):
    """(label, url, shown) for the project's code and its live site"""
    out = []
    if a.get('repo'):
        url = a['repo'] if re.match(r'https?://', a['repo']) else 'https://github.com/' + a['repo'].strip('/')
        out.append(('code', url, host(url)))
    if a.get('site'):
        out.append(('try it', a['site'], 'play against it' if a['site'] == BASE + '/play/monopoly-bot' else host(a['site'])))
    return out


def title_html(t):
    """A title of the form "Name: what it is" is set as the name, big and highlighted, over the rest in a smaller
    hand. The colon stays in the text (hidden from the eye), so it reads and copies as the full title."""
    name, sep, rest = t.partition(': ')
    if sep and name and rest and len(name) <= 30:
        return '<span class="t-name">%s<span class="vh">:</span></span> <span class="t-rest">%s</span>' % (esc(name), esc(rest))
    return '<span class="t-solo">%s</span>' % esc(t)


def head_doodle(a):
    src = doodle_src(a)
    return '<img class="head-doodle" src="%s" alt="" width="100" height="100">\n    ' % esc(src) if src else ''


def slip(a):
    """the project's facts, drawn straight onto the page beside the opening (in the margin on a wide screen): its name,
    when it was built, what it is built with (each one circled by hand) and its links, drawn as buttons"""
    stack = a.get('stack') or []
    if isinstance(stack, str):
        stack = [x.strip() for x in stack.split(',') if x.strip()]
    links = project_links(a)
    if not (a.get('built') or stack or links):
        return ''
    out = ['<p class="slip-h">%s</p>' % (esc(a['project']) if a.get('project') else 'the project')]
    if a.get('built'):
        out.append('<p class="slip-built"><span>built</span> %s</p>' % esc(str(a['built'])))
    if stack:
        out.append('<p class="slip-k">made with</p><ul class="slip-stack" aria-label="Made with">%s</ul>' % ''.join('<li>%s</li>' % esc(x) for x in stack))
    if links:
        go = []
        for label, url, shown in links:
            text = ('code on GitHub' if host(url).startswith('github.com/') else 'the code') if label == 'code' else shown.split('/')[0]
            go.append('<a href="%s" target="_blank" rel="noopener">%s<span aria-hidden="true">\u00a0\u2197</span></a>' % (esc(url), esc(text)))
        out.append('<p class="slip-go">%s</p>' % ''.join(go))
    return '<aside class="slip" aria-label="About the project">%s</aside>' % ''.join(out)


def share_image(a):
    p = SITE / 'assets' / 'writing' / ('og-%s.jpg' % a['slug'])
    return BASE + '/assets/writing/' + p.name if p.exists() else BASE + '/assets/brand/og-image.jpg'


def article_page(a, newer, older):
    r = a['r']
    url = '%s/article/%s' % (BASE, a['slug'])
    meta = '<time datetime="%s">%s</time><span class="mins">%d min read</span>' % (a['date'].isoformat(), long_date(a['date']), a['minutes'])
    if a.get('tags'):
        meta += '<span class="tags" aria-label="Tags">%s</span>' % ''.join('<span class="tag">%s</span>' % esc(t) for t in a['tags'])
    toc = ''
    if len(r.toc) >= 3:
        toc = '<nav class="toc" aria-label="Contents"><p class="toc-h">contents</p><ol>%s</ol></nav>' % ''.join(
            '<li><a href="#%s">%s</a></li>' % (hid, re.sub(r'<(?!/?(em|code)\b)[^>]+>', '', inner)) for hid, inner in r.toc)
    more = []
    for label, b in (('older', older), ('newer', newer)):
        if b:
            more.append('''<article class="mini-card"><p class="mini-label">%s</p><h2 class="mini-title"><a href="/article/%s">%s</a></h2><p class="mini-dek">%s</p>%s</article>''' % (
                label, b['slug'], esc(b['title']), esc(b['dek']), doodle(b, 'mini-doodle')))
    more_html = '<nav class="more" aria-label="More writing"><p class="more-h">keep reading</p><div class="more-cards">%s</div></nav>' % ''.join(more) if more else ''
    post = {'@context': 'https://schema.org', '@type': 'BlogPosting', 'headline': a['title'], 'description': a['dek'],
            'datePublished': a['date'].isoformat(), 'dateModified': (a.get('updated') or a['date']).isoformat(),
            'author': {'@type': 'Person', 'name': AUTHOR, 'url': BASE + '/'}, 'image': share_image(a), 'url': url,
            'mainEntityOfPage': url, 'inLanguage': 'en-GB'}
    links = project_links(a)
    if a.get('project') or links:
        about = {'@type': 'CreativeWork', 'name': a.get('project') or a['title'], 'creator': {'@type': 'Person', 'name': AUTHOR}}
        for label, link, _ in links:
            about['codeRepository' if label == 'code' else 'url'] = link
        if links and links[0][0] == 'code':
            about['@type'] = 'SoftwareSourceCode'
        post['about'] = about
    ld = jsonld(post)
    extra = ld + ('<meta property="article:published_time" content="%s">\n<meta property="article:author" content="%s">\n' % (a['date'].isoformat(), BASE + '/'))
    if r.has_code:
        extra += '<link rel="preload" href="/assets/fonts/suhaan-hand-mono.woff2?v=%s" as="font" type="font/woff2" crossorigin>\n' % FONT_VERSION
    if a.get('draft'):
        extra += '<meta name="robots" content="noindex">\n'
    ends = ''
    if links:
        ends = '<p class="ends">%s</p>\n    ' % ''.join('<span>%s: <a href="%s" target="_blank" rel="noopener">%s</a></span>' % (
            'the code' if label == 'code' else label, esc(link), esc(shown)) for label, link, shown in links)
    page = head('%s \u00b7 Suhaan Mobhani' % a['title'], a['dek'], url, share_image(a), '%s, handwritten on cream paper' % a['title'], 'article', extra)
    page += '<body class="post-page%s">\n' % (' has-toc' if toc else '') + bar('post')
    page += '<div class="progress" aria-hidden="true"><span></span></div>\n'
    page += '''<main id="main" class="sheet">
<article class="post">
  <header class="post-head">
    <a class="back" href="/article"><span aria-hidden="true">\u2190</span> all writing</a>
    %s<p class="meta">%s%s</p>
    <h1 class="post-title">%s</h1>
    <p class="dek">%s</p>
    <span class="rule" aria-hidden="true"></span>
  </header>
  %s
  <div class="prose">
%s%s
  </div>
  <footer class="post-end">
    <div class="sign"><img src="/assets/ink/logo.svg" alt="" width="34" height="48"><p>Suhaan</p></div>
    %s<p class="thanks">Thanks for reading. Questions, corrections or ideas: <a href="mailto:suhaan@mobhani.com">suhaan@mobhani.com</a></p>
  </footer>
</article>
%s
</main>
''' % (head_doodle(a), meta, '<b class="draft">draft</b>' if a.get('draft') else '', title_html(a['title']), esc(a['dek']), toc, slip(a), a['html'], ends, more_html)
    return page + FOOT


def list_page(arts):
    url = BASE + '/article'
    desc = 'Writing by Suhaan Mobhani: notes on the things he builds, written out properly.'
    ld = jsonld({'@context': 'https://schema.org', '@type': 'Blog', 'name': 'Suhaan Mobhani: writing', 'url': url, 'inLanguage': 'en-GB',
                 'author': {'@type': 'Person', 'name': AUTHOR, 'url': BASE + '/'},
                 'blogPost': [{'@type': 'BlogPosting', 'headline': a['title'], 'url': '%s/article/%s' % (BASE, a['slug']), 'datePublished': a['date'].isoformat()} for a in arts]})
    page = head('Writing \u00b7 Suhaan Mobhani', desc, url, BASE + '/assets/brand/og-image.jpg', 'Suhaan Mobhani, handwritten on cream paper', 'website', ld)
    page += '<body class="list-page">\n' + bar('list')
    body = []
    if arts:
        a = arts[0]
        body.append('''<section class="latest" aria-label="Newest">
  <p class="newest" aria-hidden="true">newest <img src="/assets/ink/curl.svg" alt="" width="64" height="50"></p>
  <article class="card">
    <span class="tape" aria-hidden="true"></span>
    <div class="card-head">
      <p class="card-meta"><time datetime="%s">%s</time> \u00b7 %d min read%s</p>
      <h2 class="card-title"><a href="/article/%s">%s</a></h2>
    </div>
    <div class="card-body">
      <p class="card-dek">%s</p>
      <p class="card-go" aria-hidden="true">read it <span>\u2192</span></p>
    </div>
    %s
  </article>
</section>''' % (a['date'].isoformat(), long_date(a['date']), a['minutes'], ' \u00b7 <b class="draft">draft</b>' if a.get('draft') else '',
                 a['slug'], esc(a['title']), esc(a['dek']), doodle(a, 'card-doodle')))
        rest = arts[1:]
        if rest:
            years = {}
            for b in rest:
                years.setdefault(b['date'].year, []).append(b)
            for y, items in sorted(years.items(), reverse=True):
                lis = ''.join('''
    <li class="entry">
      <time class="entry-date" datetime="%s">%d %s</time>
      <div class="entry-main">
        <h3 class="entry-title"><a href="/article/%s">%s</a></h3>
        <p class="entry-dek">%s</p>
        <p class="entry-meta">%d min read%s</p>
      </div>
      %s
    </li>''' % (b['date'].isoformat(), b['date'].day, MONTHS[b['date'].month - 1][:3], b['slug'], esc(b['title']), esc(b['dek']), b['minutes'],
                ' \u00b7 <b class="draft">draft</b>' if b.get('draft') else '', doodle(b, 'entry-doodle')) for b in items)
                body.append('<section class="year" aria-labelledby="y%d"><h2 class="year-h" id="y%d">%d</h2><ol class="entries">%s\n</ol></section>' % (y, y, y, lis))
    else:
        body.append('<p class="empty">Nothing here yet: the first one is on its way.</p>')
    page += '''<main id="main" class="sheet">
<header class="list-head">
  <h1 class="list-title">writing</h1>
  <p class="list-lede">notes on things I build, <s class="xo" aria-hidden="true">eventually</s> written out properly.</p>
  <span class="rule" aria-hidden="true"></span>
</header>
%s
</main>
''' % '\n'.join(body)
    return page + FOOT


def feed(arts):
    now = format_datetime(datetime.datetime.now(datetime.timezone.utc))
    items = ''.join('''
  <item>
    <title>%s</title>
    <link>%s/article/%s</link>
    <guid isPermaLink="true">%s/article/%s</guid>
    <pubDate>%s</pubDate>
    <description>%s</description>
  </item>''' % (esc(a['title']), BASE, a['slug'], BASE, a['slug'],
                format_datetime(datetime.datetime.combine(a['date'], datetime.time(9), datetime.timezone.utc)), esc(a['dek'])) for a in arts)
    return '''<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
<channel>
  <title>Suhaan Mobhani: writing</title>
  <link>%s/article</link>
  <description>Notes on the things Suhaan Mobhani builds, written out properly.</description>
  <language>en-GB</language>
  <lastBuildDate>%s</lastBuildDate>
  <atom:link href="%s/article/feed.xml" rel="self" type="application/rss+xml"/>%s
</channel>
</rss>
''' % (BASE, now, BASE, items)


def sitemap(arts):
    today = datetime.date.today().isoformat()
    urls = [(BASE + '/', today), (BASE + '/article', (arts[0]['date'].isoformat() if arts else today)), (BASE + '/play/monopoly-bot', today)]
    urls += [('%s/article/%s' % (BASE, a['slug']), (a.get('updated') or a['date']).isoformat()) for a in arts]
    return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n%s</urlset>\n' % ''.join(
        '  <url><loc>%s</loc><lastmod>%s</lastmod></url>\n' % u for u in urls)


HYPE = re.compile(r"\b(revolutionar\w*|seamless\w*|cutting[- ]edge|leverag\w*|delv\w*|robust|game[- ]changer\w*|landscape|"
                  r"testament|crucial\w*|ultimately|in short|it turns out|here'?s the thing|not just|not only)\b", re.I)


def voice(meta, body, where):
    """the house style (tools/article-style.md): stop on dashes used as punctuation, which read as machine-written,
    and warn about hype and other set phrases. Code, link targets and image alt text (which may quote someone else's
    words) are left out; titles, deks, text, notes and captions are checked."""
    text = re.sub(r'```.*?```', ' ', body, flags=re.S)
    text = re.sub(r'`[^`\n]*`', ' ', text)
    text = re.sub(r'!\[[^\]]*\]', '![]', text)
    text = re.sub(r'\]\([^)\s]*', '](', text)
    text = re.sub(r'^\s*-{3,}\s*$', ' ', text, flags=re.M)              # a horizontal rule
    text = '%s\n%s\n%s' % (meta.get('title', ''), meta.get('dek', ''), text)
    bad = [m.group(0) for m in re.finditer(r'.{0,30}(?:\u2014|\u2013|--).{0,30}', text)]
    if bad:
        sys.exit('%s: no dashes in an article (tools/article-style.md). Use a full stop, a comma or brackets:\n  %s'
                 % (where, '\n  '.join(x.strip() for x in bad[:6])))
    for m in HYPE.finditer(text):
        print('style warning: %s: "%s" in "...%s..." (tools/article-style.md)' % (where, m.group(0), text[max(0, m.start() - 30):m.end() + 30].replace('\n', ' ')))
    if ';' in text:
        print('style warning: %s: %d semicolon(s); the house style has none' % (where, text.count(';')))


def coverage(page, where):
    """every character a reader will see must be one the typeface can draw"""
    text = re.sub(r'<script\b.*?</script>|<style\b.*?</style>|<head\b.*?</head>', '', page, flags=re.S)
    text = html.unescape(re.sub(r'<[^>]+>', '', text))
    bad = sorted({c for c in text if c not in CHARS})
    if bad:
        sys.exit('%s: the typeface cannot draw %s. Add them to handscript.js, then run tools/make_font.py.' % (where, ' '.join(repr(c) for c in bad)))


# ---------------------------------------------------------------- share images

OG_HTML = '''<!doctype html><html><head><meta charset="utf-8"><style>
@font-face { font-family: SH; src: url(/assets/fonts/suhaan-hand-regular.woff2); }
@font-face { font-family: SH; src: url(/assets/fonts/suhaan-hand-italic.woff2); font-style: italic; }
@font-face { font-family: SH; src: url(/assets/fonts/suhaan-hand-bold.woff2); font-weight: 700; }
html, body { margin: 0; width: 1200px; height: 630px; overflow: hidden; }
body { font-family: SH; color: #1b1d22; background: #f6eedc url(/assets/paper/fibres.png) 0 0 / 512px; position: relative; }
body::before { content: ""; position: absolute; left: 86px; top: 0; bottom: 0; width: 2px; background: rgba(211, 48, 43, .4); }
.top { position: absolute; left: 118px; top: 52px; display: flex; align-items: center; gap: 12px; font-size: 30px; }
.top img { width: 24px; height: 34px; } .top i { color: #d3302b; }
h1 { position: absolute; left: 116px; right: 300px; top: 150px; margin: 0; font-weight: 700; font-size: 74px; line-height: 1.04; text-wrap: balance; }
p { position: absolute; left: 118px; right: 330px; bottom: 74px; margin: 0; font-style: italic; color: #2347b5; font-size: 32px; line-height: 1.3; }
.rule { position: absolute; left: 112px; width: 640px; height: 16px; background: #d3302b; -webkit-mask: url(/assets/ink/rule.svg) 0 0 / 100% 100% no-repeat; }
.d { position: absolute; right: 70px; top: 190px; width: 230px; height: 230px; transform: rotate(-6deg); }
</style></head><body>
<div class="top"><img src="/assets/ink/logo.svg" alt=""><span>suhaan\u2019s notebook \u00b7 <i>writing</i></span></div>
<h1 id="t"></h1><span class="rule" id="r"></span><p id="d"></p><img class="d" id="g" alt="">
</body></html>'''


def share_images(arts):
    import functools, http.server, socketserver, threading
    from playwright.sync_api import sync_playwright

    class Quiet(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a): pass
    (SITE / '_og.html').write_text(OG_HTML)
    httpd = socketserver.TCPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=str(SITE)))
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    try:
        with sync_playwright() as p:
            b = p.chromium.launch()
            pg = b.new_page(viewport={'width': 1200, 'height': 630})
            pg.goto('http://127.0.0.1:%d/_og.html' % httpd.server_address[1], wait_until='networkidle')
            for a in arts:
                pg.evaluate('''a => { t.textContent = a.title; d.textContent = a.dek; if (a.doodle) { g.src = a.doodle; g.style.display = ''; } else g.style.display = 'none';
                  return document.fonts.ready.then(() => { const b = t.getBoundingClientRect(); r.style.top = (b.bottom + 18) + 'px'; }); }''',
                            {'title': a['title'], 'dek': a['dek'], 'doodle': doodle_src(a)})
                pg.wait_for_timeout(300)
                out = SITE / 'assets' / 'writing' / ('og-%s.jpg' % a['slug'])
                pg.screenshot(path=str(out), type='jpeg', quality=88)
                print('wrote %s' % out.relative_to(ROOT))
            b.close()
    finally:
        httpd.shutdown()
        (SITE / '_og.html').unlink()


# ---------------------------------------------------------------- main

def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('--drafts', action='store_true', help='also build drafts')
    ap.add_argument('--og', action='store_true', help='also draw share images (needs Playwright)')
    ap.add_argument('--out', help='build into a copy of site/ in this folder instead of site/ itself')
    ap.add_argument('--with', dest='extra', action='append', default=[], metavar='DIR', help='also build the Markdown in DIR (needs --out)')
    a = ap.parse_args()
    global SITE, OUT
    if a.extra and not a.out:
        ap.error('--with builds articles that are not for the live site: give --out too')
    if a.out:
        dest = pathlib.Path(a.out).resolve()
        if dest == SITE.resolve() or SITE.resolve() in dest.parents:
            ap.error('--out must be outside site/')
        shutil.copytree(SITE, dest, dirs_exist_ok=True)
        for d in a.extra:
            if (pathlib.Path(d) / 'site').is_dir():
                shutil.copytree(pathlib.Path(d) / 'site', dest, dirs_exist_ok=True)
        SITE, OUT = dest, dest / 'article'
    sources = sorted(SRC.glob('*.md')) + [p for d in a.extra for p in sorted(pathlib.Path(d).glob('*.md'))]
    arts = []
    for path in sources:
        meta, body = front_matter(path.read_text(), path)
        voice(meta, body, path)
        if meta.get('draft') and not a.drafts:
            continue
        meta['slug'] = path.stem
        meta['date'] = datetime.date.fromisoformat(meta['date'])
        if meta.get('updated'):
            meta['updated'] = datetime.date.fromisoformat(meta['updated'])
        r = Renderer()
        meta['html'] = r.blocks(body)
        meta['r'] = r
        words = len(re.findall(r"[\w\u2019']+", re.sub(r'```.*?```', '', body, flags=re.S)))
        meta['minutes'] = max(1, math.ceil(words / 230))
        arts.append(meta)
    arts.sort(key=lambda x: x['date'], reverse=True)

    OUT.mkdir(exist_ok=True)
    keep = set()
    if a.og:
        share_images(arts)
    for i, art in enumerate(arts):
        page = article_page(art, arts[i - 1] if i > 0 else None, arts[i + 1] if i + 1 < len(arts) else None)
        coverage(page, 'articles/%s.md' % art['slug'])
        (OUT / ('%s.html' % art['slug'])).write_text(page)
        keep.add('%s.html' % art['slug'])
        print('wrote %s/article/%s.html (%d min read, %d notes)' % (SITE.name if a.out else 'site', art['slug'], art['minutes'], art['r'].notes))
    for old in OUT.glob('*.html'):          # an article that was deleted or turned back into a draft
        if old.name not in keep:
            old.unlink(); print('removed site/article/%s' % old.name)
    page = list_page(arts)
    coverage(page, 'the list page')
    (SITE / 'article.html').write_text(page)
    public = [x for x in arts if not x.get('draft')]
    (OUT / 'feed.xml').write_text(feed(public))
    (SITE / 'sitemap.xml').write_text(sitemap(public))
    print('wrote %s/article.html, article/feed.xml and sitemap.xml' % (SITE.name if a.out else 'site'))


if __name__ == '__main__':
    main()
