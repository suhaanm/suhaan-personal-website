#!/usr/bin/env python3
"""Serves site/ locally the way Cloudflare serves it in production.

  - clean URLs: /article serves article.html, /article/<slug> serves article/<slug>.html,
    and /article.html or /article/ redirect to /article (Cloudflare's "auto-trailing-slash" handling)
  - the rules in site/_redirects
  - the headers in site/_headers, including the Content-Security-Policy, so a CSP mistake shows up locally

Usage: python3 tools/serve.py [--port 8000]   then open http://127.0.0.1:8000/
       python3 tools/serve.py --root /tmp/preview --port 8001   serves another copy of the site
                                                                (e.g. one built by build_articles.py --out)
"""
import argparse, fnmatch, functools, http.server, pathlib, posixpath, urllib.parse

SITE = (pathlib.Path(__file__).resolve().parent.parent / 'site').resolve()


def load_headers():
    rules, cur = [], None
    for line in (SITE / '_headers').read_text().splitlines():
        if not line.strip() or line.lstrip().startswith('#'):
            continue
        if not line[0].isspace():
            cur = (line.strip(), []); rules.append(cur)
        elif cur and line.strip().startswith('! '):   # "! Name" removes a header an earlier rule set
            cur[1].append(('!', line.strip()[2:].strip()))
        elif cur and ':' in line:
            k, _, v = line.strip().partition(':'); cur[1].append((k.strip(), v.strip()))
    return rules


def load_redirects():
    out = {}
    path = SITE / '_redirects'
    for line in path.read_text().splitlines() if path.exists() else []:
        parts = line.split()
        if len(parts) >= 2 and not line.startswith('#'):
            out[parts[0]] = (parts[1], int(parts[2]) if len(parts) > 2 else 302)
    return out


class Handler(http.server.SimpleHTTPRequestHandler):
    headers_rules = load_headers()
    redirects = load_redirects()

    def log_message(self, fmt, *args):
        if args and str(args[1])[0] in '45':
            super().log_message(fmt, *args)

    def redirect(self, to, code=301):
        self.send_response(code); self.send_header('Location', to); self.send_header('Content-Length', '0'); self.end_headers()

    def route(self):
        url = urllib.parse.urlsplit(self.path)
        path = posixpath.normpath(urllib.parse.unquote(url.path)) + ('/' if url.path.endswith('/') and url.path != '/' else '')
        q = ('?' + url.query) if url.query else ''
        self.asked = path   # headers match the address asked for (/play/monopoly-bot), not the file served
        if path in self.redirects:
            to, code = self.redirects[path]; return self.redirect(to, code)
        rel = path.lstrip('/')
        if path.endswith('.html'):
            clean = '/' + rel[:-5]
            clean = '/' if clean == '/index' else clean[:-6] if clean.endswith('/index') else clean
            return self.redirect(clean + q)
        if path != '/' and path.endswith('/') and (SITE / (rel.rstrip('/') + '.html')).is_file():
            return self.redirect('/' + rel.rstrip('/') + q)
        for cand in (rel, rel + '.html', posixpath.join(rel, 'index.html')):
            f = (SITE / cand).resolve()
            if f.is_file() and SITE in f.parents:
                self.path = '/' + cand + q
                return True
        self.path = '/__missing__'
        return True

    def end_headers(self):
        p, out = getattr(self, 'asked', urllib.parse.urlsplit(self.path).path), []
        for pattern, hs in self.headers_rules:
            if fnmatch.fnmatch(p, pattern):
                for k, v in hs:
                    if k == '!':
                        out = [h for h in out if h[0].lower() != v.lower()]
                    elif k.lower() != 'cache-control':   # locally, never cache: every reload shows the latest build
                        out.append((k, v))
        for k, v in out:
            self.send_header(k, v)
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

    def do_POST(self):
        self.api()

    def api(self):   # the leaderboard lives in worker/index.js (try it with `npx wrangler dev`); here it is just empty
        body = b'[]' if self.path == '/api/scores' else b'{}'
        self.asked = self.path
        self.rfile.read(int(self.headers.get('Content-Length') or 0))
        self.send_response(200)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path.startswith('/api/'):
            return self.api()
        if self.route() is True:
            super().do_GET()

    def do_HEAD(self):
        if self.route() is True:
            super().do_HEAD()


class Server(http.server.ThreadingHTTPServer):
    request_queue_size = 128   # the default of 5 drops connections when several test browsers load at once
    daemon_threads = True


def use_root(path):
    """serve another copy of the site (its own _headers and _redirects apply)"""
    global SITE
    SITE = pathlib.Path(path).resolve()
    Handler.headers_rules = load_headers()
    Handler.redirects = load_redirects()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--port', type=int, default=8000)
    ap.add_argument('--bind', default='127.0.0.1')
    ap.add_argument('--root', help='serve this folder instead of site/')
    a = ap.parse_args()
    if a.root:
        use_root(a.root)
    Handler.extensions_map['.woff2'] = 'font/woff2'
    httpd = Server((a.bind, a.port), functools.partial(Handler, directory=str(SITE)))
    print('Serving %s at http://%s:%d/ (clean URLs, _headers and _redirects applied)' % (a.root or 'site/', a.bind, a.port), flush=True)
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == '__main__':
    main()
