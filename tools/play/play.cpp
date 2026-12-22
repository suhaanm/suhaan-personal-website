// The /play page's engine: one game of the bot's board game, and the bot itself, compiled to WebAssembly.
//
// engine/*.h are unchanged copies of the rules, features and trade generator from github.com/suhaanm/freehold.
// This file adds what that project does in Python and MLX: the network's forward pass, how the bot picks a
// move or a deal (agent.py), and a one-event-at-a-time version of the engine's advance() so the page can show
// every roll. tools/play/check_parity.py checks all of it against the original.
#include <cmath>
#include <cstdint>
#include <cstring>
#include <vector>

#include "engine/game.h"
#include "engine/features.h"
#include "engine/trades.h"

#define API extern "C" __attribute__((used, visibility("default")))

// ---------------------------------------------------------------------------------------------- network
constexpr int D = 96, H = 4, L = 4, MLP = 192, T = 1 + MAXP + N_SPACES, FS = 30, DH = D / H;
constexpr int NG = A_BUILD;  // game-level actions: end, jail, buy, decline, bids

// A linear layer keeps its weights input-first, so the inner loop runs over outputs and vectorises.
struct Lin {
  int in, out;
  std::vector<float> w, b;
  const float* load(const float* p, int i, int o) {
    in = i, out = o;
    w.resize((size_t)i * o);
    for (int r = 0; r < o; r++)
      for (int c = 0; c < i; c++) w[(size_t)c * o + r] = *p++;
    b.assign(p, p + o);
    return p + o;
  }
  void run(const float* __restrict x, float* __restrict y) const {
    const float* __restrict bb = b.data();
    for (int o = 0; o < out; o++) y[o] = bb[o];
    for (int i = 0; i < in; i++) {
      float v = x[i];
      if (v == 0.f) continue;
      const float* __restrict r = &w[(size_t)i * out];
      for (int o = 0; o < out; o++) y[o] += v * r[o];
    }
  }
};
struct Norm {
  std::vector<float> w, b;
  const float* load(const float* p) {
    w.assign(p, p + D), b.assign(p + D, p + 2 * D);
    return p + 2 * D;
  }
  void run(const float* x, float* y) const {
    double m = 0, v = 0;
    for (int i = 0; i < D; i++) m += x[i];
    m /= D;
    for (int i = 0; i < D; i++) v += (x[i] - m) * (x[i] - m);
    float s = 1.f / std::sqrt((float)(v / D) + 1e-5f), mf = (float)m;
    for (int i = 0; i < D; i++) y[i] = (x[i] - mf) * s * w[i] + b[i];
  }
};
struct Block {
  Norm ln1, ln2;
  Lin qkv, proj, fc1, fc2;
  std::vector<float> bias;  // H x T x T
};

static Lin space_in, player_in, global_in, space_head, gh1, gh2, vh1, vh2;
static Block blk[L];
static Norm ln_f;
static std::vector<float> space_pos, stat;
static bool ready = false;

inline float gelu(float x) { return x * 0.5f * (1.f + std::erf(x * 0.70710678f)); }

static float weights_in[400000];
constexpr int N_WEIGHTS = 388972 + N_SPACES * FS;

API float* weights_ptr() { return weights_in; }
API int weights_count() { return N_WEIGHTS; }
API int weights_load() {  // the order tools/play/pack_weights.py writes
  const float* p = weights_in;
  stat.assign(p, p + N_SPACES * FS), p += N_SPACES * FS;
  space_pos.assign(p, p + N_SPACES * D), p += N_SPACES * D;
  p = space_in.load(p, F_SPACE + FS, D);
  p = player_in.load(p, F_PLAYER, D);
  p = global_in.load(p, F_GLOBAL, D);
  for (Block& b : blk) {
    p = b.ln1.load(p);
    p = b.qkv.load(p, D, 3 * D);
    p = b.proj.load(p, D, D);
    p = b.ln2.load(p);
    p = b.fc1.load(p, D, MLP);
    p = b.fc2.load(p, MLP, D);
    b.bias.assign(p, p + H * T * T), p += H * T * T;
  }
  p = ln_f.load(p);
  p = space_head.load(p, D, 4);
  p = gh1.load(p, 2 * D, D);
  p = gh2.load(p, D, NG);
  p = vh1.load(p, 2 * D, D);
  p = vh2.load(p, D, 1);
  ready = p - weights_in == N_WEIGHTS;
  return ready;
}

static float obs[OBS_DIM], logits[NUM_ACTIONS], win[MAXP];

// One position: a score for every action, and each relative seat's chance of winning.
static void forward(const float* o, float* lg, float* wp) {
  static float x[T][D], n[T][D], q[T][3 * D], att[T], out[T][D], hid[MLP];
  const float* pl = o + N_SPACES * F_SPACE;
  const float* gl = pl + MAXP * F_PLAYER;
  global_in.run(gl, x[0]);
  for (int p = 0; p < MAXP; p++) player_in.run(pl + p * F_PLAYER, x[1 + p]);
  for (int s = 0; s < N_SPACES; s++) {
    float in[F_SPACE + FS];
    std::memcpy(in, o + s * F_SPACE, sizeof(float) * F_SPACE);
    std::memcpy(in + F_SPACE, &stat[s * FS], sizeof(float) * FS);
    space_in.run(in, x[1 + MAXP + s]);
    for (int d = 0; d < D; d++) x[1 + MAXP + s][d] += space_pos[s * D + d];
  }
  bool on[T];
  for (int t = 0; t < T; t++) on[t] = t < 1 || t > MAXP || pl[(t - 1) * F_PLAYER] > 0;
  const float scale = 1.f / std::sqrt((float)DH);
  for (const Block& b : blk) {
    for (int t = 0; t < T; t++) b.ln1.run(x[t], n[t]), b.qkv.run(n[t], q[t]);
    std::memset(out, 0, sizeof(out));
    for (int h = 0; h < H; h++)
      for (int t = 0; t < T; t++) {
        const float* qq = q[t] + h * DH;
        const float* bi = &b.bias[((size_t)h * T + t) * T];
        float mx = -1e30f;
        for (int u = 0; u < T; u++) {
          if (!on[u]) continue;
          const float* kk = q[u] + D + h * DH;
          float s = 0;
          for (int d = 0; d < DH; d++) s += qq[d] * kk[d];
          att[u] = s * scale + bi[u];
          mx = std::max(mx, att[u]);
        }
        float z = 0;
        for (int u = 0; u < T; u++) att[u] = on[u] ? std::exp(att[u] - mx) : 0.f, z += att[u];
        float* __restrict y = out[t] + h * DH;
        for (int u = 0; u < T; u++) {
          if (!on[u]) continue;
          float a = att[u] / z;
          const float* __restrict vv = q[u] + 2 * D + h * DH;
          for (int d = 0; d < DH; d++) y[d] += a * vv[d];
        }
      }
    for (int t = 0; t < T; t++) {
      float r[D], m[D];
      b.proj.run(out[t], r);
      for (int d = 0; d < D; d++) x[t][d] += r[d];
      b.ln2.run(x[t], m);
      b.fc1.run(m, hid);
      for (int d = 0; d < MLP; d++) hid[d] = gelu(hid[d]);
      b.fc2.run(hid, r);
      for (int d = 0; d < D; d++) x[t][d] += r[d];
    }
  }
  for (int t = 0; t < T; t++) ln_f.run(x[t], n[t]);
  float two[2 * D], h1[D];
  if (lg) {
    std::memcpy(two, n[0], sizeof(float) * D);
    for (int d = 0; d < D; d++) {
      float s = 0;
      for (int k = 0; k < N_SPACES; k++) s += n[1 + MAXP + k][d];
      two[D + d] = s / N_SPACES;
    }
    gh1.run(two, h1);
    for (float& v : h1) v = gelu(v);
    gh2.run(h1, lg);
    float sh[N_SPACES][4];
    for (int s = 0; s < N_SPACES; s++) space_head.run(n[1 + MAXP + s], sh[s]);
    for (int i = 0; i < N_STREETS; i++) lg[A_BUILD + i] = sh[STREET_POS[i]][0], lg[A_SELL + i] = sh[STREET_POS[i]][1];
    for (int i = 0; i < N_PROPS; i++) lg[A_MORT + i] = sh[PROP_POS[i]][2], lg[A_UNMORT + i] = sh[PROP_POS[i]][3];
  }
  float v[MAXP], mx = -1e30f, z = 0;
  for (int p = 0; p < MAXP; p++) {
    std::memcpy(two, n[1 + p], sizeof(float) * D);
    std::memcpy(two + D, n[0], sizeof(float) * D);
    vh1.run(two, h1);
    for (float& u : h1) u = gelu(u);
    vh2.run(h1, &v[p]);
    if (pl[p * F_PLAYER + 1] <= 0) v[p] = -1e9f;
    mx = std::max(mx, v[p]);
  }
  for (int p = 0; p < MAXP; p++) wp[p] = std::exp(v[p] - mx), z += wp[p];
  for (int p = 0; p < MAXP; p++) wp[p] /= z;
}

// ---------------------------------------------------------------------------------------------- one game
struct Save {
  Game g;
  uint64_t rng;
};
static Save S;
static std::vector<Trade> cands;
static bool window_open = false;
static uint8_t mask[NUM_ACTIONS];
static int32_t snap[32 + MAXP * 8 + N_SPACES * 3], desc[MAX_CANDS * 4];
static float seat_win[MAXP], trade_win[MAX_CANDS + 1][MAXP];

API uint8_t* save_ptr() { return (uint8_t*)&S; }
API int save_bytes() { return sizeof(Save); }
API void save_loaded() {  // after the page writes a saved game back; games are only saved at a decision
  cands.clear();
  window_open = S.g.phase == PH_TRADE;
  if (window_open) gen_trades(S.g, cands);
}
API void new_game(int np, uint32_t lo, uint32_t hi, int round_cap) {
  reset_game(S.g, np, round_cap, true);
  S.rng = ((uint64_t)hi << 32) | lo;
  S.g.cur = (int8_t)(next_u64(S.rng) % (uint64_t)np);
  cands.clear();
  window_open = false;
}

// What the game is waiting for: 0 over, 1 a move, 2 a deal to propose, 3 an answer to a deal, 4 dice or a card,
// 5 a forced step (step() makes it: a trade window with nothing to offer, or a single legal move).
API int pending() {
  Game& g = S.g;
  if (g.phase == PH_OVER) return 0;
  if (is_chance(g)) return 4;
  if (g.phase == PH_RESPOND) return 3;
  if (g.phase == PH_TRADE) return window_open ? 2 : 5;
  return legal_mask(g, mask) <= 1 ? 5 : 1;
}

// The forced step. Returns the action taken, -1 for a trade window that closed, -2 for one that opened.
API int step() {
  Game& g = S.g;
  if (g.phase == PH_TRADE) {
    gen_trades(g, cands);
    uint64_t sig = trade_signature(cands);
    if (cands.empty() || (g.trade_sig[g.cur] == sig && g.turn - g.trade_sig_turn[g.cur] < 2 * count_alive(g))) {
      apply_proposal(g, nullptr);
      return -1;
    }
    g.trade_sig[g.cur] = sig;
    g.trade_sig_turn[g.cur] = g.turn;
    window_open = true;
    return -2;
  }
  legal_mask(g, mask);
  for (int a = 0; a < NUM_ACTIONS; a++)
    if (mask[a]) {
      apply_action(g, a);
      return a;
    }
  end_by_cap(g);  // never expected
  return -3;
}

API int chance() {  // roll the dice or draw the card; returns the outcome's code
  int o = sample_outcome(S.g, S.rng);
  apply_outcome(S.g, o);
  return o;
}

// A choice: an action, a candidate deal (or -1), or 1/0 for an answer. Returns 0 if it is not legal.
API int apply(int a) {
  Game& g = S.g;
  if (g.phase == PH_TRADE) {
    if (a >= (int)cands.size()) return 0;
    apply_proposal(g, a >= 0 ? &cands[a] : nullptr);
    window_open = false;
    return 1;
  }
  if (g.phase == PH_RESPOND) {
    apply_response(g, a != 0);
    return 1;
  }
  legal_mask(g, mask);
  if (a < 0 || a >= NUM_ACTIONS || !mask[a]) return 0;
  apply_action(g, a);
  return 1;
}

API uint8_t* legal() {
  legal_mask(S.g, mask);
  return mask;
}

API int bot_move() {  // the bot's most likely legal move
  write_obs(S.g, decider(S.g), obs);
  legal_mask(S.g, mask);
  forward(obs, logits, win);
  int best = -1;
  for (int a = 0; a < NUM_ACTIONS; a++)
    if (mask[a] && (best < 0 || logits[a] > logits[best])) best = a;
  return best;
}
API float* logits_ptr() { return logits; }

// Deals. Row 0 is the window closing without one, row k the position after candidate k - 1. The page scores
// one row at a time, so a slow phone keeps drawing.
API int deal_count() { return (int)cands.size(); }
API int32_t* deals() {  // partner, cash, deeds given, deeds got
  for (size_t k = 0; k < cands.size(); k++) {
    desc[k * 4] = cands[k].partner, desc[k * 4 + 1] = cands[k].cash;
    desc[k * 4 + 2] = (int32_t)cands[k].give, desc[k * 4 + 3] = (int32_t)cands[k].get;
  }
  return desc;
}
static void after(bool made, const Trade& t, Game& h) {
  h = S.g;
  if (made) apply_trade(h, t);
  h.traded = 1;
  h.phase = PH_MANAGE;
}
API void deal_score(int row) {
  Game h;
  after(row > 0, row > 0 ? cands[row - 1] : Trade{}, h);
  write_obs(h, S.g.cur, obs);
  forward(obs, nullptr, trade_win[row]);
}
API int deal_pick() {  // agent.py choose_trades with the default margins; the bot treats everyone as a stranger
  int best = -1;
  float score = 0;
  for (size_t k = 0; k < cands.size(); k++) {
    int rel = (cands[k].partner - S.g.cur + S.g.np) % S.g.np;
    float me = trade_win[k + 1][0] - trade_win[0][0], them = trade_win[k + 1][rel] - trade_win[0][rel];
    if (them < -0.05f || me < 0.01f) continue;
    if (best < 0 || me > score) best = (int)k, score = me;
  }
  return best;
}
static float answer_win[2];
API float* answer_score() {  // the partner's chance of winning if it declines, then if it accepts
  Game h;
  for (int k = 0; k < 2; k++) {
    after(k == 1, S.g.offer, h);
    write_obs(h, S.g.offer.partner, obs);
    forward(obs, nullptr, win);
    answer_win[k] = win[0];
  }
  return answer_win;
}
API int bot_answer() {
  answer_score();
  return answer_win[1] - answer_win[0] >= 0.002f;
}

API float* forecast() {  // every seat's chance of winning, as the bot sees it
  Game& g = S.g;
  std::memset(seat_win, 0, sizeof(seat_win));
  if (g.phase == PH_OVER) {
    if (g.winner >= 0) seat_win[g.winner] = 1;
    return seat_win;
  }
  Game h = g;
  if (g.phase == PH_TRADE || g.phase == PH_RESPOND) after(false, Trade{}, h);
  int d = decider(g);
  write_obs(h, d, obs);
  forward(obs, nullptr, win);
  for (int r = 0; r < g.np; r++) seat_win[(d + r) % g.np] = win[r];
  return seat_win;
}

API int32_t* snapshot() {
  const Game& g = S.g;
  int32_t* o = snap;
  std::memset(o, 0, sizeof(snap));
  const int32_t head[] = {g.np, g.cur, g.phase, g.round, g.turn, g.winner, g.by_cap, g.last_roll, g.doubles,
                          g.bank_houses, g.bank_hotels, g.auc_prop, g.n_debts ? g.debts[0].debtor : -1,
                          g.n_debts ? g.debts[0].amount : 0, g.offer.proposer, g.offer.partner, g.offer.cash,
                          (int32_t)g.offer.give, (int32_t)g.offer.get, g.card_deck, decider(g), g.reroll,
                          g.n_debts ? g.debts[0].creditor : -1, g.manage_steps};
  std::memcpy(o, head, sizeof(head));
  for (int s = 0; s < g.np; s++) {
    const Player& P = g.P[s];
    int32_t* p = o + 32 + s * 8;
    p[0] = P.cash, p[1] = P.pos, p[2] = P.alive, p[3] = P.in_jail, p[4] = P.jail_turns, p[5] = P.passes;
    p[6] = P.alive ? net_worth(g, s) : 0;
  }
  for (int x = 0; x < N_SPACES; x++) {
    int32_t* p = o + 32 + MAXP * 8 + x * 3;
    p[0] = g.owner[x], p[1] = g.houses[x], p[2] = g.mortgaged[x];
  }
  return snap;
}
API int bid_at(int pos, int level) { return bid_amount(pos, level); }
API int rent_of(int pos) { return is_prop(pos) ? rent_now(S.g, pos) : 0; }
