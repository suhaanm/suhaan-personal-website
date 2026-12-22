#!/usr/bin/env python3
"""End-to-end checks of the leaderboard: worker/index.js under `wrangler dev`, with a throwaway local database.

    .venv/bin/python tools/test_leaderboard.py [--shots DIR]

Plays real games with the bot to get real wins and losses, then checks that a genuine win gets on the board (through the
page too), that forged, edited, repeated and lost games do not, and that rude names, too many tries and hiding work.
"""
import json
import os
import pathlib
import socket
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
ENV = dict(os.environ, WRANGLER_SEND_METRICS="false", CI="1")
SHOTS = sys.argv[sys.argv.index("--shots") + 1] if "--shots" in sys.argv else ""
n = failed = 0


def check(name, ok, info=""):
    global n, failed
    n += 1
    failed += not ok
    print("PASS" if ok else "FAIL", name, "" if ok else info)


def call(base, path, body=None, ip="1.1.1.1"):
    r = urllib.request.Request(base + path, data=None if body is None else json.dumps(body).encode(), headers={"Content-Type": "application/json", "CF-Connecting-IP": ip})
    try:
        with urllib.request.urlopen(r) as f:
            return f.status, json.loads(f.read())
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read() or b"{}")


def sql(tmp, *a):
    r = subprocess.run(["npx", "wrangler", "d1", "execute", "suhaan-leaderboard", "--local", "--persist-to", tmp, "--json", *a], cwd=ROOT, env=ENV, capture_output=True, text=True)
    return r.stdout


def main():
    with tempfile.TemporaryDirectory() as tmp, socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        port = s.getsockname()[1]
        s.close()
        sql(tmp, "--file", "worker/schema.sql")
        base = f"http://127.0.0.1:{port}"
        srv = subprocess.Popen(["npx", "wrangler", "dev", "--port", str(port), "--ip", "127.0.0.1", "--persist-to", tmp], cwd=ROOT, env=ENV, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
        try:
            for _ in range(60):
                try:
                    urllib.request.urlopen(base + "/api/scores")
                    break
                except (urllib.error.URLError, ConnectionError):
                    time.sleep(.5)
            check("the board starts empty", call(base, "/api/scores") == (200, []))
            def games(b):
                out = json.loads(subprocess.run(["node", "tools/play/sample_games.mjs", base, str(b)], cwd=ROOT, capture_output=True, text=True, check=True).stdout)
                return out
            one = games(1)
            two = games(2)
            win, loss, big = one["win"], one["loss"], two["win"]
            send = lambda g, name, ip="2.2.2.2", **k: call(base, "/api/scores", dict(token=g["token"], bots=g["bots"], moves=g["moves"], name=name, **k), ip)

            for bad, why in (("x", "short"), ("fuck you", "rude"), ("Sh1t", "rude in digits"), ("<b>hi</b>", "markup"), ("José", "not drawable"), ("a" * 17, "long")):
                c, r = send(win, bad, "3.3.3.3")
                check(f"a name is turned down: {why}", c == 400 and r.get("name"), (c, r))
            c, r = send(loss, "Loser")
            check("a lost game is turned down", c == 400 and "win" in r["error"], (c, r))
            for what, moves in (("cut short", win["moves"][:-1]), ("one move changed", [win["moves"][0] ^ 1] + win["moves"][1:]), ("extra moves", win["moves"] + [0]), ("no moves", [])):
                c, r = call(base, "/api/scores", dict(token=win["token"], bots=1, moves=moves, name="Cheat"), "4.4.4.4")
                check(f"an edited game is turned down: {what}", c == 400, (c, r))
            c, r = call(base, "/api/scores", dict(token=win["token"], bots=3, moves=win["moves"], name="Cheat"), "4.4.4.4")
            check("claiming more bots is turned down", c == 400, (c, r))
            game, at, mark = win["token"].split(".")
            for what, t in (("made-up dice", "0" * 32 + "." + at + "." + mark), ("a forged signature", f"{game}.{at}.{'0' * 64}"), ("a changed date", f"{game}.{int(at) + 1}.{mark}"), ("nonsense", "x")):
                c, r = call(base, "/api/scores", dict(token=t, bots=1, moves=win["moves"], name="Cheat"), "5.5.5.5")
                check(f"{what} is turned down", c == 400, (c, r))
            c, _ = call(base, "/api/scores", "hello", "5.5.5.5")
            check("a request that is not a game is turned down", c == 400)
            check("still nothing on the board", call(base, "/api/scores")[1] == [])
            c, r = send(big, "Scunthorpe")
            check("a real win gets on, and the name filter lets an innocent name through", c == 200 and r["rank"] == 1 and r["rounds"] == big["rounds"], (c, r))
            c, r = send(big, "Again")
            check("the same game cannot be used twice", c == 409, (c, r))

            # the page: come back to a game one choice from winning, win it, and sign the board
            with sync_playwright() as pw:
                br = pw.chromium.launch()
                for size, (w, h) in dict(desktop=(1440, 900), phone=(390, 844), small=(320, 640), side=(844, 390)).items():
                    page = br.new_page(viewport=dict(width=w, height=h))
                    errs = []
                    page.on("console", lambda m: errs.append(m.text) if m.type == "error" and "400" not in m.text and "409" not in m.text else None)
                    page.on("pageerror", lambda e: errs.append(str(e)))
                    page.add_init_script("const T=setTimeout;window.setTimeout=(f,ms,...a)=>T(f,(ms||0)/(ms>2000?1:40),...a);if(!localStorage.getItem('play.game'))localStorage.setItem('play.game',%s)" % json.dumps(json.dumps(win["save"])))
                    page.goto(base + "/play/monopoly-bot")
                    page.wait_for_selector("#winners li")
                    if SHOTS:
                        page.screenshot(path=f"{SHOTS}/{size}-board.png", full_page=True)
                    side = page.evaluate("document.documentElement.scrollWidth - innerWidth")
                    page.wait_for_selector("#resume:not([hidden])")
                    page.click("#resume")
                    k = len(win["save"]["moves"])
                    for _ in range(400):
                        if page.query_selector("#claim"):
                            break
                        page.evaluate("""a => { if (document.getElementById('claim')) return; const q = document.querySelector(`#ask [data-a="${a}"]`) || document.querySelector('#ask [data-a]'); if (q) q.click(); }""", win["moves"][k])
                        page.wait_for_timeout(10)
                    page.wait_for_selector("#claim")
                    fits = page.evaluate("() => { const a = document.getElementById('ask'), r = a.getBoundingClientRect(), b = [...a.querySelectorAll('input,.btn')].every(e => { const q = e.getBoundingClientRect(); return q.height >= 44 && q.right <= innerWidth && q.bottom <= innerHeight; }); return b && a.scrollHeight <= a.clientHeight + 2 && r.bottom <= innerHeight + 1; }")
                    if SHOTS:
                        page.screenshot(path=f"{SHOTS}/{size}-claim.png")
                    if size == "desktop":
                        page.fill("#name", "arsehole")
                        page.press("#name", "Enter")
                        page.wait_for_selector("#fine.bad")
                        check("the page says why a name was turned down", "another name" in page.inner_text("#fine"))
                        page.fill("#name", "Maths Fan")
                        page.click("#claim button")
                        page.wait_for_selector("#claim", state="detached")
                        said = page.inner_text("#fine")
                        check("winning in the page and signing the board", "number 2" in said, said)
                        if SHOTS:
                            page.screenshot(path=f"{SHOTS}/{size}-claimed.png")
                        page.click("#ask [data-a]")
                        page.wait_for_selector("#winners li.you")
                        rows = page.inner_text("#winners-list")
                        check("the board shows it, highlighted, in order", rows.index("Scunthorpe") < rows.index("Maths Fan"), rows)
                        if SHOTS:
                            page.screenshot(path=f"{SHOTS}/{size}-listed.png", full_page=True)
                    check(f"{size}: the board and the form fit, with no errors", side <= 0 and fits and not errs, (side, fits, errs))
                    page.close()
                br.close()

            rows = json.loads(sql(tmp, "--command", "SELECT id, game, name, bots, rounds, moves FROM scores"))[0]["results"]
            out = lambda r: subprocess.run(["node", "tools/play/check_scores.mjs"], cwd=ROOT, input=json.dumps(r), capture_output=True, text=True).stdout
            check("the full check clears both real wins", "2 entries checked, 0 suspicious" in out(rows), out(rows))
            sql(tmp, "--command", "UPDATE scores SET hidden = 1 WHERE name = 'Scunthorpe'")
            check("a hidden entry leaves the board", [r["name"] for r in call(base, "/api/scores")[1]] == ["Maths Fan"])
            codes = [call(base, "/api/game", {}, "9.9.9.9")[0] for _ in range(30)]
            check("too many tries are slowed down", codes[0] == 200 and codes[-1] == 429, codes)
            check("no other address is answered", call(base, "/api/secret")[0] == 404)
        finally:
            os.killpg(srv.pid, 15)
            srv.wait()
    print(f"{n} checks, {failed} failed")
    sys.exit(bool(failed))


if __name__ == "__main__":
    main()
