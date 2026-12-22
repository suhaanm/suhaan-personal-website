#!/usr/bin/env python3
"""Pack the bot's trained network for the /play page: float32, in the order play.cpp reads them.

    python3 tools/play/pack_weights.py <freehold repo>/weights/freehold.safetensors site/assets/play/bot.bin
"""
import json
import struct
import sys

LAYERS = 4


def linear(name):
    return [name + ".weight", name + ".bias"]


def order():
    keys = ["static", "space_pos", *linear("space_in"), *linear("player_in"), *linear("global_in")]
    for k in range(LAYERS):
        for part in ("ln1", "qkv", "proj", "ln2", "fc1", "fc2"):
            keys += linear(f"blocks.{k}.{part}")
        keys.append(f"blocks.{k}.bias")
    for part in ("ln_f", "space_head", "global_head1", "global_head2", "value_head1", "value_head2"):
        keys += linear(part)
    return keys


def main(src, dst):
    raw = open(src, "rb").read()
    n = struct.unpack("<Q", raw[:8])[0]
    head, body = json.loads(raw[8:8 + n]), raw[8 + n:]
    out = b""
    for k in order():
        t = head.pop(k)
        assert t["dtype"] == "F32", (k, t)
        out += body[t["data_offsets"][0]:t["data_offsets"][1]]
    left = set(head) - {"__metadata__", "street_pos", "prop_pos"}
    assert not left, f"not packed: {left}"
    open(dst, "wb").write(out)
    print(f"{dst}: {len(out) // 4:,} numbers, {len(out):,} bytes")


if __name__ == "__main__":
    main(*sys.argv[1:3])
