#!/usr/bin/env python3
"""Check that the /play page's bot is the bot that was measured: same games, same moves, same forecasts.

Plays whole games in the original engine with the original network (MLX), then replays each from the same seed
in play.cpp and compares every state, move, deal and forecast. Also writes a fixture that check_wasm.mjs uses
to check the compiled .wasm the same way.

    <python with mlx and numpy> tools/play/check_parity.py --repo <freehold repo> [--games 24]
"""
import argparse
import ctypes as C
import json
import os
import subprocess
import sys
import tempfile

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
SITE = os.path.join(HERE, "..", "..", "site", "assets", "play")


def native():
    lib = os.path.join(tempfile.mkdtemp(), "play.so")
    subprocess.check_call(["c++", "-O2", "-std=c++17", "-shared", "-fPIC", "-o", lib, os.path.join(HERE, "play.cpp")])
    p = C.CDLL(lib)
    for f in ("weights_ptr", "forecast", "logits_ptr", "answer_score"):
        getattr(p, f).restype = C.POINTER(C.c_float)
    p.save_ptr.restype = C.POINTER(C.c_uint8)
    p.new_game.argtypes = [C.c_int, C.c_uint32, C.c_uint32, C.c_int]
    w = np.fromfile(os.path.join(SITE, "bot.bin"), np.float32)
    assert len(w) == p.weights_count()
    C.memmove(p.weights_ptr(), w.ctypes.data, w.nbytes)
    assert p.weights_load()
    return p


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--repo", required=True)
    ap.add_argument("--games", type=int, default=24)
    ap.add_argument("--first", type=int, default=0, help="number of the first game, to split a run")
    ap.add_argument("--fixture", default="")
    a = ap.parse_args()
    sys.path.insert(0, a.repo)
    from freehold import engine as E
    from freehold.agent import TradeConfig
    from freehold.tournament import Player, decide, load_controller

    path = os.path.join(a.repo, "weights", "freehold.safetensors")
    ctl, bot, rng, cfg = load_controller(path), {0: Player(f"net:{path}")}, np.random.default_rng(0), TradeConfig()
    p = native()
    gb = E.Game.from_bytes(E.VecEnv(1, 1).get_bytes(0)).get_bytes().size
    saved = lambda: np.ctypeslib.as_array(p.save_ptr(), (gb,)).copy()
    # bytes the compiler leaves unused inside the offer (at 280) and the eight remembered refusals (from 296)
    real = np.ones(gb, bool)
    for at in range(280, 280 + 9 * 16, 16):
        real[at + 2:at + 4] = False
    stats = dict(games=0, moves=0, deals=0, answers=0, forecasts=0)
    worst_win = worst_logit = 0.0
    fixture = []
    for k in range(a.first, a.first + a.games):
        n, seed = 2 + k % 3, 1000 + k
        v = E.VecEnv(1, 1)
        v.reset(np.array([0]), [n], np.array([[0] * 4]), np.array([seed], np.uint64), 200, True)
        p.new_game(n, seed, 0, 200)
        acts_all, live = [], np.array([0])
        while True:
            while p.pending() in (4, 5):
                p.chance() if p.pending() == 4 else p.step()
            info = v.info()
            state = v.get_bytes(0)
            bad = np.flatnonzero((state != saved()) & real)
            assert not len(bad), f"game {k}: states differ after {len(acts_all)} decisions at bytes {bad.tolist()}"
            kind = int(info[0, 0])
            assert kind == p.pending(), (k, kind, p.pending())
            if kind == 0:
                break
            act = int(decide(v, info, live, bot, rng, cfg)[0])
            if kind == 1:
                mine = p.bot_move()
                obs, mask = v.obs(live)
                lo, _ = ctl.evaluate(obs, mask)
                ours = np.ctypeslib.as_array(p.logits_ptr(), (E.NUM_ACTIONS,))
                worst_logit = max(worst_logit, float(np.abs(ours - lo[0])[mask[0].astype(bool)].max()))
                stats["moves"] += 1
            elif kind == 2:
                for r in range(p.deal_count() + 1):
                    p.deal_score(r)
                mine = p.deal_pick()
                stats["deals"] += 1
            else:
                mine = p.bot_answer()
                stats["answers"] += 1
            assert mine == act, f"game {k}: the original plays {act}, this plays {mine} (kind {kind})"
            o, d = E.Game.from_bytes(state).value_obs()
            rel = ctl.win(o[None])[0]
            want = [float(rel[(s - d) % n]) for s in range(n)]
            got = [p.forecast()[s] for s in range(n)]
            worst_win = max(worst_win, max(abs(x - y) for x, y in zip(want, got)))
            stats["forecasts"] += 1
            acts_all.append(act)
            v.step(live, np.array([act], np.int32))
            assert p.apply(act)
        stats["games"] += 1
        fixture.append(dict(np=n, seed=seed, acts=acts_all, winner=int(info[0, 4]), final=want if acts_all else []))
    print(json.dumps(stats), f"| largest difference: forecast {worst_win:.2e}, move score {worst_logit:.2e}")
    if a.fixture:
        json.dump(fixture, open(a.fixture, "w"), separators=(",", ":"))
    print("every state, move, deal and answer matched")


if __name__ == "__main__":
    main()
