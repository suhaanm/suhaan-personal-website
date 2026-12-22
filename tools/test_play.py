#!/usr/bin/env python3
"""End-to-end checks of /play: whole games against the bot, played by pressing the page's own buttons.

    .venv/bin/python tools/test_play.py                     # Chromium; also --browser firefox / webkit
    .venv/bin/python tools/test_play.py --shots DIR         # save screenshots along the way
    .venv/bin/python tools/test_play.py --url http://127.0.0.1:8787   # against `wrangler dev`

Timers run 40 times faster so a game takes seconds; the rules and the bot are the real ones. That the bot is the
measured one is checked separately, by tools/play/check_parity.py and tools/play/check_wasm.mjs.
"""
import argparse
import concurrent.futures as cf
import os
import pathlib
import random
import socket
import subprocess
import sys
import time

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
CHARS = set((ROOT / "tools" / "suhaan-hand-chars.txt").read_text()) | set("\n\t\u200b")
FAST = "const T=window.setTimeout;window.setTimeout=(f,ms,...a)=>T(f,(ms||0)/40,...a);"
SIZES = {"desktop": (1440, 900), "laptop": (1100, 760), "tablet": (820, 1100), "phone": (390, 844), "small phone": (320, 640),
         "short laptop": (1280, 640), "phone on its side": (844, 390)}

STATE = """() => { const a = document.getElementById('ask'), d = document.documentElement, q = (r, n) => [...r.querySelectorAll('[data-' + n + ']')].map(x => x.dataset[n]);
  const cut = [...document.querySelectorAll('#board, #ask, #ask .btn, #players, #chart, .game-bar, .game-bar > *, #mine > h2')].filter(e => { const r = e.getBoundingClientRect();
    return r.width && (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1); }).map(e => e.id || e.textContent.trim());
  const c = document.getElementById('centre').getBoundingClientRect(), k = a.getBoundingClientRect();
  if (a.parentNode.id === 'centre' && (k.top < c.top - 1 || k.bottom > c.bottom + 1)) cut.push('the prompt spills over the board');
  if (a.scrollHeight > a.clientHeight + 2) cut.push('the prompt needs scrolling');
  const lo = document.getElementById('log').getBoundingClientRect(); if (lo.height < 18 && document.querySelector('#log li')) cut.push('no room for the latest event');
  return {head: a.querySelector('h2')?.textContent || '', btns: q(a, 'a').map(Number), opens: q(a, 'open'), cut, round: document.getElementById('round').textContent,
          over: Math.max(d.scrollWidth - innerWidth, document.body.classList.contains('playing') ? d.scrollHeight - innerHeight : 0)}; }"""


def visible_text(page):
    return page.evaluate("() => document.body.innerText + [...document.querySelectorAll('svg text')].map(t => t.textContent).join('')")


def play(browser_name, base, size, bots, seed, shots):
    """One whole game. Returns (label, problems, facts)."""
    label = f"{size}, {bots} bot{'s' if bots > 1 else ''}"
    rng, bad, facts = random.Random(seed), [], dict(prompts={}, moves=0)
    with sync_playwright() as pw:
        br = getattr(pw, browser_name).launch()
        w, h = SIZES[size]
        page = br.new_page(viewport=dict(width=w, height=h), reduced_motion="reduce" if bots == 1 else "no-preference")
        errs = []
        page.on("pageerror", lambda e: errs.append(str(e)))
        page.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
        page.add_init_script(FAST)
        page.set_default_timeout(6000)
        page.goto(base + "/play/monopoly-bot")
        page.wait_for_selector("#start:not([disabled])", timeout=20000)

        def shot(name):
            if shots:
                page.screenshot(path=os.path.join(shots, f"{size.replace(' ', '-')}-{name}.png"))
        shot("start")
        if page.evaluate(STATE)["over"] > 0:
            bad.append("the start screen scrolls sideways")
        page.evaluate("() => document.getElementById('setup')")
        page.check(f"input[name=bots][value='{bots}']", force=True)
        page.click("#start")
        page.evaluate("() => { const m = document.getElementById('mind'); if (!m.checked) m.click(); }")
        t0, resumed, chars, last = time.time(), False, set(), None
        while time.time() - t0 < 150:
            s = page.evaluate(STATE)
            if s["over"] > 0:
                bad.append(f"scrolls by {s['over']}px at “{s['head']}”")
                break
            if s["cut"] and s["btns"] + s["opens"]:
                bad.append(f"does not fit at “{s['head']}”: {', '.join(s['cut'])}")
                shot("cut")
                break
            if not s["btns"] + s["opens"]:
                page.wait_for_timeout(8)
                continue
            head = s["head"]
            kind = head.split(":")[0] if head.startswith("Auction") else "owe" if head.startswith("You owe") else \
                "sale" if "for sale" in head else "offer" if "offers you" in head else "out" if head.startswith("You’re out") else head
            if kind not in facts["prompts"]:
                chars |= set(visible_text(page)) - CHARS
                shot("prompt-" + kind.split(",")[0].lower().replace(" ", "-").replace("’", "").replace("!", "").replace("?", ""))
            facts["prompts"][kind] = facts["prompts"].get(kind, 0) + 1
            if head.startswith("You beat") or head.endswith(" wins"):
                facts["end"], facts["round"] = head, s["round"]
                shot("end")
                break
            facts["moves"] += 1
            if not resumed and facts["moves"] == 25:   # reload in the middle: the game must come back as it was
                before = page.inner_text("#players")
                page.reload()
                page.wait_for_selector("#resume:not([hidden])", timeout=20000)
                page.click("#resume")
                page.wait_for_selector("#ask [data-a]")
                resumed = True
                if page.inner_text("#players") != before or page.evaluate(STATE)["head"] != head:
                    bad.append("a reloaded game came back different")
                continue
            b, where = s["btns"], "#ask"
            if s["opens"] and (not b or rng.random() < .55):   # build, raise cash or make a deal, in their windows
                what = rng.choice(s["opens"])
                if not page.evaluate("() => document.getElementById('sheet').open"):   # it stays open while you raise cash
                    page.click(f"#ask [data-open={what}]", timeout=4000)
                w = page.evaluate("""() => { const d = document.getElementById('sheet'), r = d.getBoundingClientRect(); return {fits: r.top >= 0 && r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight && d.querySelector('.in').scrollWidth <= d.querySelector('.in').clientWidth + 1,
                    btns: [...d.querySelectorAll('[data-a]')].map(x => +x.dataset.a)}; }""")
                if what not in facts["prompts"]:
                    chars |= set(visible_text(page)) - CHARS
                    shot("window-" + what)
                    facts["prompts"][what] = 1
                if not w["fits"]:
                    bad.append(f"the {what} window does not fit")
                b2 = [x for x in w["btns"] if 23 <= x < 45] or (w["btns"] if what == "deals" or not b else [])
                if not b2:
                    page.click("#sheet .close")
                    a = b[0]
                else:
                    a, where = rng.choice(b2), "#sheet"
            elif kind == "out":
                a = 0
            elif kind == "Auction":
                if len(b) > 1:
                    page.evaluate("v => { const r = document.getElementById('bid'); r.value = Math.floor(v * (+r.max + 1)); r.dispatchEvent(new Event('input')); }", rng.random() * .8)
                    b = page.evaluate(STATE)["btns"]
                a = b[0] if rng.random() < .8 else b[-1]
            elif kind in ("offer", "sale"):
                a = rng.choice([b[0], b[0], b[1]])
            else:
                a = b[0]
            page.evaluate("([w, a]) => document.querySelector(`${w} [data-a=\"${a}\"]`).click()", [where, a])
        else:
            bad.append(f"the game did not finish in time ({s['round']}, “{s['head']}”)")
        if chars:
            bad.append("characters the typeface cannot draw: " + " ".join(sorted(chars)))
        bad += ["console: " + e for e in errs[:3]]
        br.close()
    return label, bad, facts


def basics(browser_name, base, shots):
    """The first screen, the deed card, keyboard play, touch targets and the real speed."""
    out = []
    with sync_playwright() as pw:
        br = getattr(pw, browser_name).launch()
        r = br.new_context().request.get(base + "/play/monopoly-bot").headers.get("content-security-policy", "")
        home = br.new_context().request.get(base + "/").headers.get("content-security-policy", "")
        out.append(("only the game's page may run WebAssembly", r.count("wasm-unsafe-eval") == 1 and "wasm-unsafe-eval" not in home, r[:80]))
        for size, (w, h) in SIZES.items():
            page = br.new_page(viewport=dict(width=w, height=h))
            page.add_init_script(FAST)
            page.goto(base + "/play/monopoly-bot")
            page.wait_for_selector("#start:not([disabled])")
            fonts = page.evaluate("async () => { await document.fonts.ready; return [...document.querySelectorAll('main *')].filter(e => e.innerText && !getComputedStyle(e).fontFamily.replace(/[\"']/g, '').startsWith('Suhaan Hand')).length; }")
            page.focus("#start")
            page.keyboard.press("Enter")
            page.wait_for_selector("#ask .btn", timeout=15000)
            for _ in range(400):   # play by keyboard alone until you own something
                if page.query_selector("#mine .deed-row"):
                    break
                page.keyboard.press("Enter")
                page.wait_for_timeout(15)
            page.wait_for_selector("#ask .btn", timeout=15000)
            page.evaluate("document.querySelectorAll('dialog').forEach(d => d.close())")
            tiny = page.evaluate("() => [...document.querySelectorAll('#ask .btn')].filter(b => b.getBoundingClientRect().height < 44).length")
            fits = page.evaluate("() => { const b = document.getElementById('board').getBoundingClientRect(); return b.left >= 0 && b.right <= innerWidth && b.bottom <= innerHeight && b.width / b.height > .99; }")
            prompt_seen = page.evaluate("() => { scrollTo(0, 0); return document.getElementById('ask').getBoundingClientRect().top < innerHeight - 90; }")
            page.evaluate("document.querySelector('#mine .deed-row').click()")
            card = page.is_visible("#deed table")
            if shots:
                page.screenshot(path=os.path.join(shots, f"{size.replace(' ', '-')}-deed.png"))
            page.keyboard.press("Escape")
            out.append((f"{size}: keyboard play, deed card, big buttons, board fits, prompt in view",
                        not fonts and not tiny and fits and card and prompt_seen and not page.is_visible("#deed"),
                        dict(wrong_fonts=fonts, tiny=tiny, fits=fits, card=card, prompt=prompt_seen)))
            page.close()
        br.close()
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--browser", default="chromium")
    ap.add_argument("--url", default="")
    ap.add_argument("--shots", default="")
    a = ap.parse_args()
    if a.shots:
        os.makedirs(a.shots, exist_ok=True)
    srv, base = None, a.url.rstrip("/")
    if not base:
        with socket.socket() as s:
            s.bind(("127.0.0.1", 0))
            port = s.getsockname()[1]
        srv = subprocess.Popen([sys.executable, str(ROOT / "tools" / "serve.py"), "--port", str(port)], stdout=subprocess.DEVNULL)
        base = f"http://127.0.0.1:{port}"
        time.sleep(1)
    failed = n = 0
    try:
        games = [("desktop", 2, 1), ("phone", 2, 2), ("laptop", 3, 3), ("tablet", 1, 4), ("small phone", 3, 5), ("phone", 1, 6), ("short laptop", 3, 7), ("phone on its side", 2, 8)]
        prompts = set()
        with cf.ProcessPoolExecutor(5) as ex:
            first = ex.submit(basics, a.browser, base, a.shots)
            for f in [ex.submit(play, a.browser, base, *g, a.shots) for g in games]:
                label, bad, facts = f.result()
                prompts |= set(facts["prompts"])
                n += 1
                failed += bool(bad)
                print(("FAIL" if bad else "PASS"), f"a whole game: {label} ({facts.get('end', 'unfinished')}, {facts.get('round', '?')}, {facts['moves']} moves)", *bad, sep="\n     " if bad else " ")
            for name, ok, info in first.result():
                n += 1
                failed += not ok
                print("PASS" if ok else "FAIL", name, "" if ok else info)
        need = {"Your turn", "sale", "Auction", "Your move", "deals", "deeds", "offer"}
        n += 1
        failed += not need <= prompts
        print("PASS" if need <= prompts else "FAIL", "the games met every common prompt", "" if need <= prompts else need - prompts)
    finally:
        if srv:
            srv.terminate()
    print(f"{n} checks, {failed} failed")
    sys.exit(bool(failed))


if __name__ == "__main__":
    main()
