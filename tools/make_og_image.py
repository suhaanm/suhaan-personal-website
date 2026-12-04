#!/usr/bin/env python3
"""Render the share image (Open Graph / Twitter card) from the live page.

Opens site/index.html at 1200x630 with reduced motion (so everything is drawn, still), hides the
top bar and the phone menu button, and saves site/assets/brand/og-image.jpg.
Usage: python tools/make_og_image.py
"""
import functools, http.server, pathlib, socketserver, threading
from playwright.sync_api import sync_playwright
ROOT = pathlib.Path(__file__).resolve().parent.parent / 'site'
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
httpd = socketserver.TCPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=str(ROOT)))
threading.Thread(target=httpd.serve_forever, daemon=True).start()
with sync_playwright() as p:
    b = p.chromium.launch(args=['--no-sandbox'])
    page = b.new_context(viewport={'width': 1200, 'height': 630}, device_scale_factor=1, reduced_motion='reduce').new_page()
    page.goto('http://127.0.0.1:%d/index.html' % httpd.server_address[1]); page.wait_for_timeout(1500)
    page.add_style_tag(content='.bar, .pages-btn { display: none !important; } .board { padding-top: 40px !important; }')
    page.wait_for_timeout(800)
    out = ROOT / 'assets' / 'brand' / 'og-image.jpg'
    page.screenshot(path=str(out), type='jpeg', quality=88)
    b.close()
httpd.shutdown()
print('wrote', out)
