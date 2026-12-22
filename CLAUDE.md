# Suhaan's notebook: handoff brief for Claude Code

This is the personal site of **Suhaan Mobhani** (AI engineer, founder of Tutix), served at **https://suhaanmobhani.com** by a **Cloudflare Worker with static assets** (`suhaan-personal-website`). Apart from the game's leaderboard (`worker/`), it is a static site with no build step: the `site/` folder is deployed as it is.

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
| Articles in `articles/`: one per project, from a record in the project inbox and the project's repository (see "Project articles") | the inbox record (Suhaan's own words), the repository, the live product; each one approved by Suhaan before it is published |
| Logo: an integral sign (∫), "a stretched S" | Suhaan. Do not explain it on the page: he had the "my logo: an ∫" note removed (December 2026) |

The crossed-out words ("things I've ~~done~~ made", "where I've ~~been~~ worked", "maths, ~~only~~ mostly contests", "let's ~~talk~~ build something") are playful corrections. They are hidden from screen readers (`aria-hidden`) and from copy-paste (`user-select: none`).

## Repository layout

```
articles/                   the writing, as Markdown (not deployed; tools/build_articles.py turns it into site/article/)
  figures/<slug>/*.json     figure descriptions for tools/make_figure.py
  _reference/               LOCAL ONLY (gitignored): the three first drafts, kept as the model for voice and design. Never deploy them
site/                       deploy this folder
  index.html                all content; regions are <section class="zone">
  article.html              the list of writing, served at /article (generated)
  article/<slug>.html       one article, served at /article/<slug> (generated); article/feed.xml is the RSS feed
  play/monopoly-bot.html    /play/monopoly-bot: a game against the Monopoly bot, all in the visitor's browser (see "The game")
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
  assets/css/writing.css    the writing pages' styles;  assets/js/writing.js  their small enhancements
  assets/fonts/suhaan-hand-*.woff2   Suhaan Hand, the writing pages' typeface (generated)
  assets/css/play.css, assets/js/play.js   the game's layout, board, prompts;  assets/js/play-board.js  its board data (generated)
  assets/play/              the game's engine (WebAssembly, with and without SIMD) and the bot's weights (generated, cached for a year)
  assets/ink/               static hand-drawn SVGs for the writing pages: logo, doodles, underlines, highlighter (generated)
  assets/writing/           share images (og-<slug>.jpg) and each article's figures and screenshots in <slug>/ (generated)
tools/
  test_site.py              end-to-end checks of the landing page (run before every deploy)
  test_writing.py           end-to-end checks of the writing pages, on a copy built with the specimen fixture (run before every deploy)
  test_play.py              whole games against the bot at seven screen sizes, played through the page (run before every deploy)
  test_leaderboard.py       the leaderboard, forged games included, against `wrangler dev` with a throwaway database (run before every deploy)
  leaderboard.py            look after the live leaderboard: list, hide, show, check
  play/                     the game's engine source, build script, weight packer and the checks against the original bot
  fixtures/                 specimen.md, a test page with every piece an article can use (never deployed), and its figure
  project-article-playbook.md   how a session turns a project inbox record into a published article
  article-style.md          how every article reads: shape, voice, what to cut (modelled on an article Suhaan chose)
  inbox/index.html          the source of the project inbox artifact (see "Project articles")
  build_articles.py         articles/*.md -> site/article*.html, feed, sitemap (stdlib only; --og draws share images;
                            --out DIR --with DIR builds a throwaway copy that also has other articles, for previews and tests)
  make_font.py              builds Suhaan Hand from handscript.js (needs fonttools, skia-pathops, brotli, Playwright)
  make_ink.py               draws assets/ink/ with the landing page's own pens; its HELPERS_JS are those pens (needs Playwright)
  make_figure.py            draws an article figure (boxes, notes, arrows, labels, doodles) from a JSON description
  serve.py                  local server that behaves like Cloudflare: clean URLs, _headers (CSP), _redirects (--root DIR for a copy)
  suhaan-hand-chars.txt     the characters the typeface can draw (written by make_font.py, read by the build and tests)
  make_og_image.py          re-renders the share image from the page
  bundle_single_file.py     optional single-file HTML bundle for previews
licenses/                   third-party licence texts
worker/                     the leaderboard's server: index.js (/api/*), names.js (nickname filter), schema.sql (its D1 database)
wrangler.jsonc              Cloudflare Worker config: serves ./site as static assets on suhaanmobhani.com, and worker/ for /api/*
package.json                only so the Cloudflare build's `npm run build` succeeds (it is a no-op); no dependencies
```

Run it locally with `python3 tools/serve.py`, then open http://127.0.0.1:8000 (it serves `/article` and `/article/<slug>` the way Cloudflare does, and applies the CSP). The `notebook-preview` launch configuration (port 8001) serves a throwaway copy in `.preview/` that also has the specimen page and the local reference articles.

Python tools that need Playwright, Pillow or fontTools run from the repository's own virtualenv: `.venv/bin/python` (gitignored; recreate with `python3 -m venv .venv && .venv/bin/pip install playwright fonttools skia-pathops brotli pillow && .venv/bin/python -m playwright install chromium`).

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

## The writing pages (/article)

The list is at `/article` and each article at `/article/<slug>` (the Markdown file's name). They are the same notebook opened flat for reading: the same cream paper, inks and doodles as the landing page, but the text is a real font, so it appears instantly and reads like text.

**Writing an article.** Add `articles/<slug>.md` with front matter (`title`, `date`, `dek`, and optionally `doodle`, `tags`, `updated`, `draft`, and for a project `project`, `built`, `stack`, `repo`, `site`), then run `python3 tools/build_articles.py` (add `--og` to draw its share image, which needs Playwright) and commit what it writes. The full syntax is in the script's docstring. Beyond Markdown: `^[note]` (a note in the margin; tap-to-open on phones), `==highlight==` (drawn in as it scrolls into view), `~~word~~` (a crossed-out correction), `![alt](src "caption"){.wide}`, `:::sticky` (a pull quote on a sticky note in the margin), code fences with `title="file.js"`, `{.shot}` screenshots (taped in; `.wide`, `.phone`), `:::pair`, `:::numbers`, `:::steps` and `:::try` (a card with a button that opens the thing itself, such as the game). The project fields are drawn straight onto the page beside the opening (in the right margin on wide screens): a sketched frame, the name underlined in red, the year, each tool circled by hand, and the links as hand-drawn buttons. A title of the form "Name: what it is" is set as the name, highlighted, over the rest in a smaller hand, with the article's doodle beside it. `doodle:` names any `site/assets/ink/doodle-<name>.svg`, or is a path to an SVG of the article's own. Every piece is on the specimen page, `tools/fixtures/specimen.md`. Drafts are only built with `--drafts` and are never in the feed or sitemap. The build stops if any page has a character Suhaan Hand cannot draw.

**Design rule: printed versus written.** What a notebook comes printed with is crisp CSS: the red margin line, an index card's red and blue rules, the squared paper under code. What a person adds is hand-drawn SVG: underlines, the highlighter, loops round note numbers, ticks, the squiggle divider. Keep new elements on the right side of that line. Colours: black ink for text, blue for links, italics and notes, red for the margin, dates and corrections, yellow for highlighter and sticky notes. No uppercase labels, no gradients, no glows.

**Layout.** One text column (about 680px) beside the margin line. From 1060px, notes, sticky notes, code and `.wide` figures use a right-hand margin column; from 1320px, articles with three or more sections get a contents list in the left margin that ticks the section being read. Below 720px, the margin line sits 17px from the edge. The column maths lives in the `--pl`, `--pr`, `--nw`, `--ng` and `--tw` variables on `.sheet`.

**Suhaan Hand** (`tools/make_font.py`) is built from `handscript.js` itself: each character's strokes are inked with perfect-freehand (whose outline points are already TrueType's quadratic curves), merged with fontTools `removeOverlaps`, spaced optically (equal white per side, measured in slices; j's hook hangs under the letter before), kerned by collision (To, AV, LT, r.), and saved as four WOFF2 files: regular (ballpoint), italic (gel), bold (felt-tip) and mono (code, with slabs on i/l/r/1 and a dotted zero). Every letter and digit has three versions, and a `calt` feature cycles them so the same letter never appears twice in a row. Scrappiness is turned down to between a quarter and a third of the landing page's. If you change `handscript.js` (or add a character), rebuild the fonts, then bump `?v=` in `writing.css` and `FONT_VERSION` in `build_articles.py`: fonts are cached for a year. `font-display: block` keeps any fallback typeface from showing while the fonts load. (December 2026, fonts v2: `removeOverlaps` used to redraw every glyph at a left side bearing of 0, which put all of a letter's spacing on its right and split "project" into "pro ject"; `make_font.py` now sets the true side bearing first.)

**Ink** (`tools/make_ink.py`) opens the landing page with reduced motion and lifts the logo and doodles exactly as drawn there, then draws the rules, underlines, highlighter, loops (round note numbers, and round words such as tags and a project's tools), ticks, curl and the sketched frame of the project box. The frame and word loops are border-images with an explicit size, so their corners and ends keep their shape at any size. Rerunning it also redraws the logo and doodles slightly differently (the landing page draws them live), so keep only the files you meant to change. Masks (`rule.svg`, `under-1..3.svg`) take their colour from CSS; the rest carry their own colour.

**Figures** (`tools/make_figure.py`) are drawn with the same pens from a small JSON description: boxes, circles, sticky notes, arrows (curved, labelled), lines, handwritten labels in ballpoint, gel or felt-tip, underlines and the landing page's doodles. Write `articles/figures/<slug>/<name>.json` and run the script; it writes `site/assets/writing/<slug>/<name>.svg`, cropped to the drawing. The syntax is in its docstring.

**The three first articles** (December 2026, technical write-ups of this site) are **not for the live site**: Suhaan keeps them only as the model for design. How an article reads (its shape, its voice, and which sections to cut) is set by `tools/article-style.md`, modelled on https://www.sahilmahendrakar.com/writings/opendive, which Suhaan chose in December 2026. The build stops on any dash in an article's prose, which reads as machine-written. They live in `articles/_reference/` (gitignored, with their figures and share images), outside the build. See them with the `notebook-preview` configuration, or `python3 tools/build_articles.py --out .preview --with articles/_reference`.

## The game (/play/monopoly-bot)

There is no `/play` page and no redirect from it, at Suhaan's request.

Visitors play the bot from the Monopoly article. Call it "my bot" or "my Monopoly-style bot": never name the playable game "Monopoly" (trademark) or "Freehold" (Suhaan's wish).

- **Everything runs on the visitor's device.** `tools/play/play.cpp` holds the rules (unchanged copies from github.com/suhaanm/freehold in `tools/play/engine/`) and the network's forward pass, compiled to WebAssembly. A game is sent only when its winner puts a nickname on the leaderboard; an unfinished one is kept in `localStorage`.
- **It is the same bot.** `tools/play/check_parity.py` compares the native build with the original MLX bot, and `check_wasm.mjs` replays those games through both compiled engines. Rerun both after any change to `play.cpp` or the weights, then bump `?v=` in `play.js` (the files are cached for a year).
- **One screen, no scrolling.** `sized()` in `play.js` finds the biggest square board that leaves room for the rest, and sets `.wide`/`.tall` and `.compact`. On big screens the prompt sits in the middle of the board under the dice, with recent events fading below it; on small ones it is a sticky note under or beside the board. Deals, deeds and the menu are windows. The layout follows richup.io, at Suhaan's request.
- **One prompt per decision.** The engine asks for a deal and then for building as two steps; `askTurn()` shows them as one.
- Deals need three players still in the game, so one-on-one games have none.
- `_headers` allows WebAssembly (`'wasm-unsafe-eval'`) on `/play/monopoly-bot` only. If the site-wide CSP changes, change that copy too.
- Rebuild: `EMXX=<em++> tools/play/build.sh`; board data: `python3 tools/play/export_board.py <freehold repo>`.

### The leaderboard

`worker/index.js` answers `/api/*`; everything else is still a static file. The database is Cloudflare D1, `suhaan-leaderboard` (binding `DB`).

- **Dice from the server.** `POST /api/game` gives each new game a signed seed. If it does not answer, the game plays on with its own dice and offers no leaderboard place.
- **Wins are replayed.** `POST /api/scores` replays every move with the same compiled engine, and saves only a real win on its own dice, once. It cannot afford to run the bot's network, so it does not prove the *bots* played their own moves: `python3 tools/leaderboard.py check` does that afterwards, on this Mac, and names any entry to hide.
- **Ranking:** more bots beaten, then fewer rounds; the best win of each nickname; the top 20 show.
- **What is stored:** nickname, score, date and the game's moves. No address, email or cookie. The note by the name box says so; keep the two in step.
- **Moderation:** `tools/leaderboard.py hide <id>` (needs `npx wrangler login`). `names.js` is only a blunt filter.
- A changed engine would make saved games replay differently, so bump `SAVE_VERSION` in `play.js` with it.
- After changing `schema.sql`: `npx wrangler d1 execute suhaan-leaderboard --remote --file worker/schema.sql`.
- `tools/serve.py` answers `/api/*` with an empty board. Use `npx wrangler dev` for the real thing (`--local --file worker/schema.sql` first).

## Project articles

Each article is about one of Suhaan's projects. The pipeline:

1. **The project inbox** is a private claude.ai artifact (its source is `tools/inbox/index.html`; its link and slug are in Claude's memory, not in this public repository). Suhaan's Claude session on another laptop posts a record to its database (`projects/<id>`: name, repo, blurb, details, links, built, role, stack, angle, screenshots, `status: "new"`), using the copyable prompt on the page; or he adds one with the page's form.
2. **When he says a project was added**, the main session lists the records with `status` `new`, and starts one session per record (in its own worktree) with the artifact's slug and the record's id, to follow `tools/project-article-playbook.md`.
3. **That session** marks the record `drafting`, studies the repository and the live product, writes `articles/<slug>.md` in Suhaan's voice with facts only (every claim traceable to the record, the code or the live site), shaped and written as `tools/article-style.md` says, draws its figures, builds, tests and previews it, marks the record `review` and asks Suhaan **"Publish it?"**.
4. **On his yes** it rebases onto `origin/main`, tests again, pushes to `main` (which deploys), checks the live page and marks the record `published` with its URL.

The first published article also ships the writing pages themselves: until then `/article` is not live.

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
python tools/test_play.py          # the game: 17 checks, eight whole games, under a minute (also --browser firefox / webkit)
python tools/test_leaderboard.py   # the leaderboard: 32 checks, well under a minute
python tools/test_writing.py       # the writing pages: 43 checks on a copy with the specimen page, about 30 seconds (also --browser firefox / webkit)
```

`test_writing.py` builds a throwaway copy of `site/` with the specimen page (`tools/fixtures/`), so every piece is tested even before an article exists. It checks that every page loads without console errors (CSP included), that every piece of text is set in Suhaan Hand and every character is one it can draw, no sideways overflow from 320 to 1440px, working links and images (screenshots included), the project card, notes and sticky notes in the margin and clear of each other (and tap-to-open on phones), the contents tick, the highlighter, the feed and the sitemap. Without a browser, it also checks that `site/` holds exactly the real articles: no fixture, nothing from `articles/_reference/`.

As handed over, all 31 landing checks pass: coverage, stroke integrity (live and instant), completion and overflow at 1440/820/390 and with reduced motion, fling/nav/deep link/focus/resize/print/scroll-back, and no console errors.

## Deploying (Cloudflare Workers, Git-connected)

The live site is the Cloudflare Worker **`suhaan-personal-website`** (static files are free; `/api/*` runs the Worker, within the free plan's daily limits). It is connected to GitHub **suhaanm/suhaan-personal-website** with Workers Builds:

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

0. **The first project article.** The writing pages go live with the first article Suhaan approves (see "Project articles"). The three first drafts stay local, in `articles/_reference/`.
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

After any change: run `python tools/test_site.py`, `python tools/test_writing.py`, `python tools/test_play.py` and `python tools/test_leaderboard.py`, `python tools/make_og_image.py` if the hero changed, and `python tools/build_articles.py` if an article or the page templates changed (`.venv/bin/python` for the ones that need Playwright).
