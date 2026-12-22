// Replay check_parity.py's games in the compiled engines: the same moves and the same winner, and how fast.
//   node tools/play/check_wasm.mjs games.json
import fs from 'node:fs';
const dir = new URL('../../site/assets/play/', import.meta.url);
const games = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
for (const file of ['engine-simd.wasm', 'engine.wasm']) {
  const mod = new WebAssembly.Module(fs.readFileSync(new URL(file, dir)));
  const imports = {};
  for (const i of WebAssembly.Module.imports(mod)) (imports[i.module] ||= {})[i.name] = () => 0;
  const e = new WebAssembly.Instance(mod, imports).exports;
  if (e._initialize) e._initialize();
  const w = fs.readFileSync(new URL('bot.bin', dir));
  new Uint8Array(e.memory.buffer, e.weights_ptr(), w.length).set(w);
  if (!e.weights_load()) throw new Error('weights');
  let n = 0, evals = 0, ms = 0, worst = 0;
  for (const g of games) {
    e.new_game(g.np, g.seed, 0, 200);
    let k = 0, last;
    for (;;) {
      let p;
      while ((p = e.pending()) >= 4) p === 4 ? e.chance() : e.step();
      if (!p) break;
      last = Array.from(new Float32Array(e.memory.buffer, e.forecast(), g.np));
      const t = performance.now();
      let a;
      if (p === 1) { a = e.bot_move(); evals++; }
      else if (p === 2) { for (let r = 0; r <= e.deal_count(); r++) { e.deal_score(r); evals++; } a = e.deal_pick(); }
      else { a = e.bot_answer(); evals += 2; }
      ms += performance.now() - t;
      if (a !== g.acts[k]) throw new Error(`${file}: game ${g.seed}, decision ${k}: ${a}, not ${g.acts[k]}`);
      e.apply(a); k++; n++;
    }
    const s = new Int32Array(e.memory.buffer, e.snapshot(), 8);
    if (k !== g.acts.length || s[5] !== g.winner) throw new Error(`${file}: game ${g.seed} ended differently`);
    g.final.forEach((v, i) => { worst = Math.max(worst, Math.abs(v - last[i])); });
  }
  console.log(`${file}: ${games.length} games, ${n} decisions all match; last forecasts within ${worst.toExponential(1)}; ${(ms / evals).toFixed(2)} ms a position`);
}
