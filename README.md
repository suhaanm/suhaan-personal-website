# Suhaan Mobhani · notebook

Personal site of Suhaan Mobhani, AI engineer and founder of Tutix: an endless, hand-drawn notebook on warm cream paper. Every letter is drawn as pen strokes by a custom handwriting model, and each region sketches itself, quickly, as you scroll to it.

- **Deploy:** the `site/` folder is the whole site, with no build step. It is served by a Cloudflare Worker (`wrangler.jsonc`); pushing to `main` deploys it, and other branches get preview URLs.
- **Preview locally:** `python3 -m http.server 8000 --directory site`, then open http://localhost:8000.
- **Test:** `pip install playwright && python -m playwright install chromium && python tools/test_site.py` (31 checks).
- **Working on it with Claude Code:** start with [CLAUDE.md](CLAUDE.md). It has the decisions, fact sources, architecture, deployment steps and open tasks.

Third-party code and fonts: Rough.js, Rough Notation and perfect-freehand (MIT); Shantell Sans and Caveat (SIL OFL). Licence texts are in `licenses/`. The handwriting model, drawings and paper texture are original to this project.
