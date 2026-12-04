#!/usr/bin/env python3
"""Bundle the site into one self-contained HTML file (fonts, paper texture, icons and scripts inlined).

Not needed for deployment (deploy the site/ folder as it is). Useful for sharing a single-file preview.
Usage: python tools/bundle_single_file.py [out.html] [--demo]
  --demo  makes the CV links show a note instead of opening cv.pdf (for previews without the PDF)
"""
import base64, pathlib, re, sys
root = pathlib.Path(__file__).resolve().parent.parent / 'site'
out = pathlib.Path(next((a for a in sys.argv[1:] if not a.startswith('--')), 'dist/suhaan-notebook-single.html'))
def uri(path, mime): return 'data:%s;base64,%s' % (mime, base64.b64encode(path.read_bytes()).decode())
html = (root / 'index.html').read_text()
css = (root / 'assets/css/board.css').read_text()
for f in ['shantell', 'caveat']:
    css = css.replace('url("../fonts/%s.woff2")' % f, 'url("%s")' % uri(root / 'assets/fonts' / (f + '.woff2'), 'font/woff2'))
css = css.replace('url("../paper/fibres.png")', 'url("%s")' % uri(root / 'assets/paper/fibres.png', 'image/png'))
html = html.replace('<link rel="stylesheet" href="assets/css/board.css">', '<style>\n' + css + '\n</style>')
html = re.sub(r'<link rel="preload"[^>]*>\n', '', html)
for src in ['assets/js/vendor/rough.js', 'assets/js/vendor/rough-notation.js', 'assets/js/vendor/perfect-freehand.js', 'assets/js/handscript.js', 'assets/js/board.js']:
    tag = '<script src="%s"></script>' % src
    assert tag in html, tag
    html = html.replace(tag, '<script>\n' + (root / src).read_text().replace('</script', '<\\/script') + '\n</script>')
for name in ['favicon-32.png', 'apple-touch-icon.png']:
    html = html.replace('href="assets/brand/%s"' % name, 'href="%s"' % uri(root / 'assets/brand' / name, 'image/png'))
if '--demo' in sys.argv:
    html = html.replace("<script>document.documentElement.classList.add('js');</script>", "<script>document.documentElement.classList.add('js');window.__DEMO__=true;</script>")
out.parent.mkdir(parents=True, exist_ok=True); out.write_text(html)
print(out, round(len(html) / 1024), 'KB')
