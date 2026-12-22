// Replay leaderboard entries (JSON on stdin, from tools/leaderboard.py check) with the real network, and report any
// game where the bots did not play the bot's moves, which means the page was tampered with.
import fs from 'node:fs';
import { load, botChoice, seedOf, head } from './node_engine.mjs';
const e = load();
let odd = 0;
const rows = JSON.parse(fs.readFileSync(0, 'utf8'));
for (const r of rows) {
  e.new_game(r.bots + 1, ...seedOf(r.game), 200);
  let k = 0, bots = 0, wrong = 0;
  const moves = r.moves.split(',').map(Number);
  for (;;) {
    const p = e.pending();
    if (!p) break;
    if (p === 4) e.chance(); else if (p === 5) e.step();
    else {
      if (head(e)[20] !== 0) { bots++; if (botChoice(e, p) !== moves[k]) wrong++; }
      if (k >= moves.length || !e.apply(moves[k++])) break;
    }
  }
  if (wrong) { odd++; console.log(`#${r.id} ${r.name}: ${wrong} of the bots' ${bots} moves are not the bot's. Hide it with: python3 tools/leaderboard.py hide ${r.id}`); }
}
console.log(`${rows.length} entries checked, ${odd} suspicious`);
