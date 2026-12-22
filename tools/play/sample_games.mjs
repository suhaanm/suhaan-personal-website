// For tools/test_leaderboard.py: games the bot plays against itself on dice from the server at argv[2], until seat 0
// (the visitor) has won one with argv[3] bots. Prints that win, a loss, and the win saved just before the visitor's last choice.
import { load, botChoice, head } from './node_engine.mjs';
const e = load(), base = process.argv[2], bots = +process.argv[3];
let win, loss;
for (let n = 0; n < 15 && !(win && loss); n++) {
  const g = await (await fetch(base + '/api/game', { method: 'POST', headers: { Connection: 'close', ...(base.includes('127.0.0.1') && { 'CF-Connecting-IP': '7.7.7.' + bots }) } })).json();
  e.new_game(bots + 1, ...g.seed, 200);
  const moves = []; let save;
  for (;;) {
    const p = e.pending();
    if (!p) break;
    if (p === 4) e.chance(); else if (p === 5) e.step();
    else {
      if (p === 1 && head(e)[20] === 0) save = { v: 1, n: bots + 1, bytes: Buffer.from(new Uint8Array(e.memory.buffer, e.save_ptr(), e.save_bytes())).toString('base64'), log: [], hist: [], token: g.token, moves: [...moves] };
      const a = botChoice(e, p); e.apply(a); moves.push(a);
    }
  }
  const h = head(e), out = { token: g.token, bots, moves, rounds: h[3] + 1, save };
  if (h[5] === 0) win ||= out; else loss ||= out;
}
console.log(JSON.stringify({ win, loss }));
