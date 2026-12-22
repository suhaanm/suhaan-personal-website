#!/usr/bin/env python3
"""Write site/assets/js/play-board.js (names, prices, rents and cards) from the game's own board.py.

    python3 tools/play/export_board.py <freehold repo>
"""
import importlib.util
import json
import os
import sys

spec = importlib.util.spec_from_file_location("board", os.path.join(sys.argv[1], "freehold", "board.py"))
B = importlib.util.module_from_spec(spec)
sys.modules["board"] = B
spec.loader.exec_module(B)
data = {
    "spaces": [dict(name=s.name, kind=s.kind, group=s.group, price=s.price, build=s.house_cost, rents=s.rents, tax=s.tax)
               for s in B.SPACES],
    "groups": [dict(name=g.name, color=g.color) for g in B.GROUPS] +
              [dict(name="Lines", color="#6b6f78"), dict(name="Utilities", color="#6b6f78")],
    "members": [B.GROUP_MEMBERS[g] for g in range(B.N_GROUPS + 2)],
    "deeds": B.PROPERTIES, "streets": B.STREETS, "lineRent": B.LINE_RENT, "utilMult": B.UTIL_MULT,
    "cards": [[dict(kind=c.kind, text=c.text.replace("'", "’")) for c in d] for d in B.DECKS],
}
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "site", "assets", "js", "play-board.js")
text = json.dumps(data, ensure_ascii=False, separators=(",", ":")).replace("Rigger's", "Rigger’s")
open(out, "w").write("/* The /play page's board, written by tools/play/export_board.py. */\nwindow.PLAY_BOARD = " + text + ";\n")
