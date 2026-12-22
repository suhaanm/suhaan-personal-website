// The game's compiled engine and the bot's weights, loaded in Node for the checks.
import fs from 'node:fs';
export function load() {
  const dir = new URL('../../site/assets/play/', import.meta.url), mod = new WebAssembly.Module(fs.readFileSync(new URL('engine-simd.wasm', dir))), imports = {};
  for (const i of WebAssembly.Module.imports(mod)) (imports[i.module] ||= {})[i.name] = () => 0;
  const e = new WebAssembly.Instance(mod, imports).exports;
  e._initialize?.();
  const w = fs.readFileSync(new URL('bot.bin', dir));
  new Uint8Array(e.memory.buffer, e.weights_ptr(), w.length).set(w);
  if (!e.weights_load()) throw new Error('weights');
  return e;
}
export function botChoice(e, p) {
  if (p === 1) return e.bot_move();
  if (p === 3) return e.bot_answer();
  for (let r = 0; r <= e.deal_count(); r++) e.deal_score(r);
  return e.deal_pick();
}
export const seedOf = game => [parseInt(game.slice(0, 8), 16), parseInt(game.slice(8, 16), 16)];
export const head = e => new Int32Array(e.memory.buffer, e.snapshot(), 32);
