// The leaderboard for /play/monopoly-bot. Everything else on the site is a static file.
//   POST /api/game     deals the dice for a new game: a seed, signed, so a score can be traced to it
//   POST /api/scores   {token, bots, moves, name}: replays the game with the real rules; a genuine win is saved
//   GET  /api/scores   the best win of each name
// The replay proves the dice and every move were legal and that the player won. It does not run the bot's network
// (too slow for a free Worker), so tools/leaderboard.py checks the bots' own moves afterwards.
import engine from '../site/assets/play/engine.wasm';
import { nameProblem } from './names.js';

const DAY = 864e5, BOARD = 20;
const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
});
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');

let signer;
async function sign(env, text) {
  signer ||= (async () => {
    const row = await env.DB.prepare("SELECT value FROM settings WHERE name = 'key'").first();
    return crypto.subtle.importKey('raw', new TextEncoder().encode(row.value), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  })().catch(e => { signer = null; throw e; });
  return hex(await crypto.subtle.sign('HMAC', await signer, new TextEncoder().encode(text)));
}
const seedOf = game => [parseInt(game.slice(0, 8), 16), parseInt(game.slice(8, 16), 16)];

async function newGame(env) {
  const game = hex(crypto.getRandomValues(new Uint8Array(16))), body = game + '.' + Date.now();
  return json({ token: body + '.' + await sign(env, body), seed: seedOf(game) });
}

let E;
function replay(np, seed, moves) {   // the rounds a genuine win took, or 0
  if (!E) {
    const imports = {};
    for (const i of WebAssembly.Module.imports(engine)) (imports[i.module] ||= {})[i.name] = () => 0;
    E = new WebAssembly.Instance(engine, imports).exports;
    E._initialize?.();
  }
  E.new_game(np, seed[0], seed[1], 200);
  let k = 0;
  for (let guard = 0; guard < 60000; guard++) {
    const p = E.pending();
    if (p === 0) {
      const s = new Int32Array(E.memory.buffer, E.snapshot(), 8);
      return k === moves.length && s[5] === 0 ? s[3] + 1 : 0;
    }
    if (p === 4) E.chance();
    else if (p === 5) E.step();
    else {
      if (k >= moves.length || !E.apply(moves[k])) return 0;
      k++;
    }
  }
  return 0;
}

async function submit(request, env) {
  const text = await request.text();
  if (text.length > 60000) return json({ error: 'That game is too long to save.' }, 413);
  let b;
  try { b = JSON.parse(text); } catch { b = null; }
  const [game, at, mark] = String(b?.token).split('.'), age = Date.now() - at;
  const ok = b && /^[0-9a-f]{32}$/.test(game) && [1, 2, 3].includes(b.bots) && Array.isArray(b.moves) &&
    b.moves.length <= 12000 && b.moves.every(m => Number.isInteger(m) && m >= -1 && m < 5000);
  if (!ok || !(age >= 0 && age < 14 * DAY) || await sign(env, game + '.' + at) !== mark) return json({ error: 'I couldn’t match that game to its dice.' }, 400);
  const name = String(b.name ?? '').replace(/\s+/g, ' ').trim(), bad = nameProblem(name);
  if (bad) return json({ error: bad, name: true }, 400);
  const rounds = replay(b.bots + 1, seedOf(game), b.moves);
  if (!rounds) return json({ error: 'That game doesn’t replay as a win.' }, 400);
  const r = await env.DB.prepare('INSERT OR IGNORE INTO scores (game, name, bots, rounds, moves) VALUES (?, ?, ?, ?, ?)')
    .bind(game, name, b.bots, rounds, b.moves.join(',')).run();
  if (!r.meta.changes) return json({ error: 'That game is already on the board.' }, 409);
  const above = await env.DB.prepare('SELECT count(DISTINCT lower(name)) AS n FROM scores WHERE hidden = 0 AND lower(name) <> lower(?1) AND (bots > ?2 OR (bots = ?2 AND (rounds < ?3 OR (rounds = ?3 AND id < ?4))))')
    .bind(name, b.bots, rounds, r.meta.last_row_id).first();
  return json({ rank: above.n + 1, name, rounds });
}

async function board(env) {
  const { results } = await env.DB.prepare(`SELECT name, bots, rounds FROM (
      SELECT *, row_number() OVER (PARTITION BY lower(name) ORDER BY bots DESC, rounds, id) AS n FROM scores WHERE hidden = 0)
    WHERE n = 1 ORDER BY bots DESC, rounds, id LIMIT ${BOARD}`).all();
  return json(results);
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url), route = request.method + ' ' + pathname;
    if (!pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    try {
      if (route === 'GET /api/scores') return await board(env);
      if (route !== 'POST /api/game' && route !== 'POST /api/scores') return json({ error: 'Nothing here.' }, 404);
      const { success } = await env.LIMIT.limit({ key: pathname + ' ' + (request.headers.get('CF-Connecting-IP') || '') });
      if (!success) return json({ error: 'Too many tries. Give it a minute.' }, 429);
      return await (pathname === '/api/game' ? newGame(env) : submit(request, env));
    } catch (e) {
      console.error(e);
      return json({ error: 'The leaderboard isn’t answering. Try again in a minute.' }, 500);
    }
  },
};
