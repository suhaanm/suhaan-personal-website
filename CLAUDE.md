# Suhaan's notebook: handoff brief for Claude Code

This is the personal site of **Suhaan Mobhani** (AI engineer, founder of Tutix), served at **https://suhaanmobhani.com** by a **Cloudflare Worker with static assets** (`suhaan-personal-website`). It is a static site with no build step: the `site/` folder is deployed as it is.

The design is an endless, hand-drawn notebook on warm cream paper. Every piece of text is drawn as pen strokes by a custom handwriting model (no visible fonts). Every drawing is sketched stroke by stroke when its region scrolls into view.

It is live. Your job: keep it working and finish the open tasks at the bottom, without breaking the decisions below. After any change, run the tests and deploy (see "Deploying").

## Ground rules (set by Suhaan; do not change without asking him)

- **British English** everywhere.
- **Facts only.** Every claim must come from his CV (`site/cv.pdf`) or a verified source listed below. No invented numbers, quotes, testimonials, follower counts, charts, graphs or equations. Decorative doodles are fine. Fake data visualisations are not.
- **Do not mention Deskmates** anywhere on the site.
- **No dark mode.** Warm cream paper only; this was chosen over a different paper per region.
- **All visible text must look handwritten or hand-designed.** Never let a typeface show through (see "How the handwriting works").
- The handwriting is deliberately **scrappy but readable**. If you change letterforms, check legibility at body size (about 17–19px), especially r/c, a/o, n/h.
- **Keep the current amount of text.** Use graphics rather than adding paragraphs. (December 2026: Suhaan is happy for more sticky notes and graphics.)
- Describe his work as building **"AI harnesses"**, and him as an **AI engineer** (transitioning into the role).
- Do not show his phone number, his Imperial email or any follower counts.
- Motion must stay fast and adaptive (see "Motion and edge cases"). Do not regress any check in `tools/test_site.py`.

## Content and sources

| Claim on the site | Source |
|---|---|
| Co-founder and CEO of Malleo (December 2026 to now), "software that bends to each person using it", getmalleo.com | LinkedIn experience (Co-Founder & CEO, Dec 2026 to present); getmalleo.com/about (founded 2026, London; the tagline) |
| Founder of Tutix (2026 to now), "the AI tutor that's one call away", tutix.ai | CV (founder); Product Hunt launch page, producthunt.com/products/tutix-ai (launched 2026); tutix.ai |
| MEng Computing (AI & ML), Imperial College London, 2025 onwards, First Class | CV |
| Head of Technology (and committee member), Imperial Entrepreneurship Society; building Imperial Foundry | CV (December 2026 version) |
| IMC Prosperity 4 (2026): 3rd in the UK, 13th in the world, Python trading strategies | CV |
| AI Specialist intern, Jerpoint Capital, Aug–Sep 2026 (trading systems, internal tools, AI workflows with MCPs); then part-time AI Specialist Engineer, Oct 2026 to now | CV; LinkedIn experience (the part-time role) |
| Incoming Applied AI Engineer intern, Millennium, London, summer 2027 | LinkedIn experience (Incoming Applied AI Engineer Intern) and his December 2026 post ("Next summer I'll be joining Millennium in London") |
| Fund quant intern, Alchemy Capital, Aug–Sep 2025 | CV |
| Intern, Hungama (Showdown feature), Jun–Jul 2024 | CV |
| Weather forecasting patterns paper (logistic regression vs ML), Springer, presented at ICBT Oxford 2024 | CV (link still needed from Suhaan) |
| Integer linear programming, Euler Circle research course, 2024 | CV |
| 124 maths medals (97 gold), 2018–2025; USA(J)MO qualifier four times, 2022–25 | CV |
| Johns Hopkins CTY Grand Honors, 2021 | https://robinage.com/suhaan-mobhani-brightest-in-the-world/ |
| AP Scholar with Distinction + AP International Diploma, 2022 | https://robinage.com/?p=89385 |
| Mentored nearly 60 students for contests | CV |
| Co-founded IMTC, a free international maths contest for 5000+ mathletes, 2019–2025 | CV; imtcontest.org |
| Aditya Birla World Academy: 7 A Level subjects (A* in maths, computer science and physics; also further maths, chemistry, economics, AS English), on a 100% merit scholarship; nine A*s at IGCSE | CV; "7 subjects" from Suhaan (the IPQ is not counted as one) |
| 430 hours of service in Mombasa, Scouts since 2013, FIRST Robotics | CV |
| Contact: suhaan@mobhani.com, linkedin.com/in/suhaan-mobhani, instagram.com/buildwithsuhaan | Suhaan |
| Logo: an integral sign (∫), "a stretched S" | Suhaan. Do not explain it on the page: he had the "my logo: an ∫" note removed (December 2026) |

The crossed-out words ("things I've ~~done~~ made", "where I've ~~been~~ worked", "maths, ~~only~~ mostly contests", "let's ~~talk~~ build something") are playful corrections. They are hidden from screen readers (`aria-hidden`) and from copy-paste (`user-select: none`).

## Repository layout

```
site/                       deploy this folder
  index.html                all content; regions are <section class="zone">
  cv.pdf                    the live CV link target
  _headers                  Cloudflare headers (security incl. CSP, and caching)
  _redirects                /resume.pdf, /resume, /cv -> /cv.pdf
  robots.txt, sitemap.xml
  assets/css/board.css      layout, paper, pens, motion states, responsive rules
  assets/js/handscript.js   the handwriting model (letters as pen strokes, varied every time)
  assets/js/board.js        drawing engine, hand-lettering renderer, choreography, edge cases, navigation
  assets/js/vendor/         Rough.js 4.6.6, Rough Notation 0.5.1, perfect-freehand 1.2.3 (MIT; wrapped as browser globals)
  assets/fonts/             Shantell Sans, Caveat (OFL): used only for the invisible layout text and as a no-JS fallback
  assets/paper/fibres.png   seamless paper-fibre texture (generated)
  assets/brand/             favicon, apple touch icon, og-image.jpg (1200x630 share image)
tools/
  test_site.py              end-to-end checks (run before every deploy)
  make_og_image.py          re-renders the share image from the page
  bundle_single_file.py     optional single-file HTML bundle for previews
licenses/                   third-party licence texts
wrangler.jsonc              Cloudflare Worker config: serves ./site as static assets on suhaanmobhani.com
package.json                only so the Cloudflare build's `npm run build` succeeds (it is a no-op); no dependencies
```

Run it locally with `python3 -m http.server 8000 --directory site`, then open http://localhost:8000.

## How the handwriting works

- **Real text, made invisible.** Each element with `data-write` (animated) or `data-hand` (static: nav, header, menu, footer) keeps its real text in the DOM. The script wraps each word in `span.w`, and CSS makes that text transparent (`-webkit-text-fill-color: transparent`, under `html.hw-on`). Layout, wrapping, selection, copy-paste, find-in-page, SEO and screen readers therefore all work normally.
- **Ink drawn on top.** For each word, `wordStrokes()` in `board.js` asks `HandScript.glyph(ch, R, mess)` for each letter's pen strokes. It places them in the word's box, using offsets so rotated sticky notes work, and draws them with perfect-freehand into an `svg.hw` overlay inside the element.
- **Seeded variation.** Each letter is seeded per word, so the handwriting is stable between visits. No two letters are identical.
- **Pens come from computed style:**
  - **Felt-tip** for `.title, .title2, .huge, .h, .hub, .big`: blunt ends, retraced strokes, messiest.
  - **Gel pen** for anything whose computed font family is Caveat: slanted, quick.
  - **Ballpoint** for everything else: thin, slightly translucent.
  - Weight follows font-weight; size follows font-size.
- **Scrappiness** is built into `handscript.js` via `scrappy()`: overshoots, landing hooks, wobble, loose loops, dash-like dots, angled t-crosses. Word-level jitter and hairline joins are in `wordStrokes()`. `HandScript.scrap` (0 to 1) scales the letter-level part.
- **Adding characters:** add a `case` in `handscript.js`, then run the tests. The first check fails if any character on the page cannot be drawn.
- **Legibility fixes (December 2026), keep them:**
  - hairline joins run only from a letter that leaves on its right into a letter that starts on its left (`prevExit` and the `g.s[0][0][0] <= g.w * .36` test in `wordStrokes()`). Joining from the foot of r, b, p, s or x ran under the letter and made r read as c; joining into o, a, d, g, q, c or s cut through the bowl;
  - perfect-freehand collapses a short *tapered* stroke to a line with no width, so `strokeOpt()` gives strokes shorter than `3.5 + 2 × pen size` px round ends (this was why t-crosses vanished and t read as l);
  - o always closes (its sweep is measured from its start), c's mouth stays open, G has a bar and spur, t's cross is always long enough, and the middle dot is big enough to see.
  To check letterforms, render a test line in each pen (gel `.note` at 21–25px, ballpoint `.t` at 17–19px) at device scale 2–3 and read it, rather than trusting one seed.

## How the drawings work (data attributes in index.html)

| Attribute | What it does |
|---|---|
| `data-write` | text written stroke by stroke behind a pen nib when its region plays |
| `data-hand` | text hand-lettered immediately (no animation) |
| `data-rough="box\|circle\|loop\|note"` | a Rough.js shape behind the element. Box, circle and loop are drawn after the element's contents; note is a sticky-note background |
| `data-icon="name"` (+ `data-stroke`, `data-fill`, `data-pencil`, `data-speed`) | doodle or scene from `ICONS` in `board.js`. `data-pencil` adds a pencil underdrawing first |
| `data-ink="logo\|arrow\|trail"`, `svg.flow` | perfect-freehand ink: the ∫ logo, arrows, the plane's dashed trail, arrows between regions |
| `data-mark="underline\|circle\|box\|highlight"` | Rough Notation annotation, drawn after the words it marks |
| `data-drop` | sticky note drops in |
| `data-track` (+ `data-stagger`) | children run in parallel, staggered; the parent waits for all of them before continuing |
| `data-branch`, `data-tl`, `data-tally`, `data-swash`, `data-smudge`, `data-blot` | mind-map branch, timeline stop, tally marks, highlighter swash, smudge, ink blot |
| `.xo` | crossed-out word (scribbled through after it is written) |
| `.margin-note` | absolutely positioned gel-pen note (hidden on small screens where noted in CSS) |
| `.now` | **state class only**: the script adds it to every sticky it finishes at once. Never style a layout class called `.now` (the hero's sticky is `.now-note`) |

## Motion and edge cases (keep these working)

- **The clock.** Each `.zone` builds a timeline (`build()` in `board.js`) the first time it enters the viewport. All steps run on that zone's clock, at `BASE = 3.2`× a natural hand, and faster while the user scrolls quickly. Regions finish in about 0.5–3.7s at rest.
- **Scrolling past.** A region the user scrolls away from is finished at once. Its remaining text is drawn in 8ms slices off-screen (`enqueue`/`pump`), and is flushed instantly if the user comes back, focuses inside it, prints or resizes.
- **Jumps.** On entering a region, any region above it that was jumped over is finished instantly. This covers nav links, deep links like `#maths`, restored scroll positions and fast flings.
- **Smooth scrolling** is switched on only after start-up (`html.smooth`), so deep links land instantly.
- **Resize** finishes a playing region, then refits all drawings.
- **Reduced motion:** everything is drawn statically.
- **Failures:** if a drawing step throws, its region is revealed in full. If the libraries fail to load, `hw-on` is removed so the fallback fonts show.

## Testing

```
pip install playwright && python -m playwright install chromium
python tools/test_site.py          # 31 checks, about 3-4 minutes; must end "0 failed"
python tools/test_site.py --quick  # skips the phone-size edge cases
python tools/test_site.py --browser webkit   # Safari's engine (also firefox); `python -m playwright install webkit` first
python tools/test_site.py --url http://127.0.0.1:8787/   # against `npx wrangler dev`, which applies _headers (tests the CSP)
```

As handed over, all 31 checks pass: coverage, stroke integrity (live and instant), completion and overflow at 1440/820/390 and with reduced motion, fling/nav/deep link/focus/resize/print/scroll-back, and no console errors.

## Deploying (Cloudflare Workers, Git-connected)

The live site is the Cloudflare Worker **`suhaan-personal-website`** (static assets only, so requests are free). It is connected to GitHub **suhaanm/suhaan-personal-website** with Workers Builds:

- **Production:** a push to `main` runs `npm run build` (a no-op from `package.json`), then `npx wrangler deploy`, which reads `wrangler.jsonc` and uploads `./site`. The custom domain `suhaanmobhani.com` is attached to the Worker (and listed in `wrangler.jsonc`).
- **Previews:** a push to any other branch runs `npx wrangler versions upload` and gets a preview URL, `<branch>-suhaan-personal-website.suhaan.workers.dev`. Check it before merging to `main`.
- Keep `"name": "suhaan-personal-website"` in `wrangler.jsonc`: Workers Builds fails if it does not match the Worker.
- `_headers` and `_redirects` in `site/` are applied by Cloudflare and are not served as files.

**Deploying by hand** (only if the Git build is unavailable): `npx wrangler login` (Suhaan approves in the browser), then `npx wrangler deploy`. Then push the same commit to `main`, or the next Git build will overwrite it.

**Local check with Cloudflare's own asset server:** `npx wrangler dev`, then open http://127.0.0.1:8787 (applies `_headers`, `_redirects` and the CSP).

**After deploying:**
- check the headers with `curl -I https://suhaanmobhani.com/`;
- open the site on a phone;
- check the share card with LinkedIn's Post Inspector and a generic Open Graph checker;
- confirm `cv.pdf` opens.

**The CSP** in `_headers` allows the one inline script in `<head>` by its hash. If you change that script, recompute the hash (sha256 of the exact text between the tags, base64) or the page loses its `js` class.

## Open tasks, in order

Done: deployed to suhaanmobhani.com (December 2026); `cv.pdf` is the latest CV (December 2026: First Class, 5000+ IMTC mathletes, Imperial Entrepreneurship Society); a Content-Security-Policy and HSTS in `_headers`; Person structured data (JSON-LD) in `<head>`; the floating jump button really floats on phones (a later `[data-rough]` rule had made it `position: relative`); the boxed "harness" no longer cuts into the line above; legibility fixes to the handwriting (see "How the handwriting works").

Browser results: all 31 checks pass in Chromium and Firefox, and in Chromium through `wrangler dev` (real headers and CSP). In headless WebKit the two "fast fling: everything flown past is complete" checks fail, as they did in the site as handed over: headless WebKit runs `requestAnimationFrame` at about 14 frames a second (no display), so the off-screen queue finishes about 0.2–0.4s after the fling instead of during it. Real Safari runs at 60–120Hz; confirm on a device (task 2). The queue now takes about half of each frame (4–24ms) instead of a fixed 8ms, which also helps Low Power Mode (30Hz) and 120Hz screens.

1. **`www.suhaanmobhani.com`** has no DNS record. If wanted: add a proxied `www` record and a Redirect Rule on the zone to the apex.
2. **Real-device check.** Test on a real iPhone (Safari) and Android phone. Watch for:
   - SVG filter cost (`#ink-h`, `#ink-s`, `#ink-d` in index.html) on Safari;
   - `-webkit-text-fill-color` transparency;
   - `overflow-x: clip` (Safari 16+);
   - IntersectionObserver timing.

   If Safari is slow, the first lever is removing the ink filters from body text (`.note, .t, ...` in board.css), keeping them on headings.
3. **Links Suhaan still owes:** the Springer paper link (DOI or URL) and the IMC Prosperity results page. Add them as `data-write` links with `data-mark="underline"`, like the existing "source" links.
4. **Optional clean-up:** `board.css` still has rules for an unused "wash" theme (`html[data-theme="wash"]`, `.papers`, `.pp`, `.pat-*`, `.band`). They are harmless, but can be removed. Keep `data-theme="cream"` on `<html>`: the paper background depends on it, and keep `.board { position: relative; z-index: 1; }`, which sits in that block but applies everywhere.
5. **Optional:** hashed asset filenames, if you want long cache lifetimes on JS and CSS.
6. **Optional, from Suhaan:** his own handwriting. If he sends a photo of the alphabet, digits and punctuation, its letterforms can replace the cases in `handscript.js`. Keep the stroke order natural, and keep the variation and scrappiness layers.

After any change: run `python tools/test_site.py`, and `python tools/make_og_image.py` if the hero changed.
