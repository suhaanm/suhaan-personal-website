#!/usr/bin/env python3
"""Look after the game's leaderboard (Cloudflare D1). Needs `npx wrangler login` once.

    python3 tools/leaderboard.py                 # the newest entries, hidden ones included
    python3 tools/leaderboard.py hide 12 15      # take entries off the board (show 12 puts one back)
    python3 tools/leaderboard.py check           # replay every entry with the real bot: did the bots play as they should?
    add --local to use `wrangler dev`'s database instead of the live one
"""
import json
import pathlib
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent


def sql(q, where, extra=()):
    r = subprocess.run(["npx", "wrangler", "d1", "execute", "suhaan-leaderboard", where, "--json", "--command", q, *extra], cwd=ROOT, capture_output=True, text=True)
    if r.returncode:
        sys.exit(r.stderr or r.stdout)
    return json.loads(r.stdout[r.stdout.index("["):])[0]["results"]


def main():
    args = sys.argv[1:]
    where = "--local" if "--local" in args else "--remote"
    args = [a for a in args if a != "--local"]
    cmd = args[0] if args else "list"
    if cmd in ("hide", "show"):
        ids = ",".join(str(int(a)) for a in args[1:])
        sql(f"UPDATE scores SET hidden = {int(cmd == 'hide')} WHERE id IN ({ids})", where)
    elif cmd == "check":
        rows = sql("SELECT id, game, name, bots, rounds, moves FROM scores WHERE hidden = 0", where)
        subprocess.run(["node", str(ROOT / "tools" / "play" / "check_scores.mjs")], input=json.dumps(rows), text=True, check=True)
        return
    elif cmd != "list":
        sys.exit(__doc__)
    for r in sql("SELECT id, name, bots, rounds, created, hidden FROM scores ORDER BY id DESC LIMIT 50", where):
        print(f"{r['id']:>5}  {r['name']:<16}  {r['bots']} bots  {r['rounds']:>3} rounds  {r['created']}{'  hidden' if r['hidden'] else ''}")


if __name__ == "__main__":
    main()
