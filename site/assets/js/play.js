/* Suhaan's notebook: /play. A game of the bot's board game against the bot, all in this page.
   The rules and the network run in WebAssembly (tools/play/play.cpp); this file draws the board, shows each event
   and asks you for your moves. The leaderboard (worker/index.js) deals the dice for a new game, and a win you put
   your name on is sent there with its moves, to be replayed and checked. Without it, the game plays just the same. */
(function () {
  'use strict';
  var D = document, B = window.PLAY_BOARD, S = B.spaces;
  function $(id) { return D.getElementById(id); }
  var reduce = matchMedia('(prefers-reduced-motion: reduce)');
  var store = {
    get: function (k) { try { return JSON.parse(localStorage.getItem('play.' + k)); } catch (e) { return null; } },
    set: function (k, v) { try { v === null ? localStorage.removeItem('play.' + k) : localStorage.setItem('play.' + k, JSON.stringify(v)); } catch (e) { /* private mode: no saved game */ } }
  };
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function money(n) { return Math.abs(n).toLocaleString('en-GB'); }

  // ---------------------------------------------------------------- the engine
  var E = null, SAVE_VERSION = 1;
  var BUILD = 23, SELL = 45, MORT = 67, UNMORT = 95, NACT = 123, BID = 6, NBID = 17;
  var PHASE = { ROLL: 0, JAIL: 1, JAIL_ROLL: 2, BUY: 3, AUCTION: 4, CARD: 5, RAISE: 6, TRADE: 7, RESPOND: 8, MANAGE: 9, OVER: 10 };
  var ROLL_SUM = [2, 3, 4, 4, 5, 6, 6, 7, 8, 8, 9, 10, 10, 11, 12], ROLL_DBL = [1, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1];
  var SIMD = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]);

  function wake() {
    function once(u) { return fetch(u).then(function (r) { if (!r.ok) throw new Error(u + ' ' + r.status); return r.arrayBuffer(); }); }
    function get(u) { return once(u).catch(function () { return new Promise(function (ok) { setTimeout(ok, 1200); }).then(function () { return once(u); }); }); }
    var file = WebAssembly.validate(SIMD) ? 'engine-simd' : 'engine';
    return Promise.all([get('/assets/play/' + file + '.wasm?v=1'), get('/assets/play/bot.bin?v=1')]).then(function (a) {
      return WebAssembly.compile(a[0]).then(function (mod) {
        var imp = {};
        WebAssembly.Module.imports(mod).forEach(function (i) { (imp[i.module] = imp[i.module] || {})[i.name] = function () { return 0; }; });
        return WebAssembly.instantiate(mod, imp);
      }).then(function (inst) {
        E = inst.exports;
        if (E._initialize) E._initialize();
        new Uint8Array(E.memory.buffer, E.weights_ptr(), a[1].byteLength).set(new Uint8Array(a[1]));
        if (!E.weights_load()) throw new Error('the bot’s weights do not fit');
      });
    });
  }
  function floats(p, n) { return Array.prototype.slice.call(new Float32Array(E.memory.buffer, p, n)); }
  function legal() { var m = new Uint8Array(E.memory.buffer, E.legal(), NACT), out = []; for (var a = 0; a < NACT; a++) if (m[a]) out.push(a); return out; }
  function look() {   // the whole position, as the page uses it
    var a = new Int32Array(E.memory.buffer, E.snapshot(), 32 + 32 + 120), s = {
      np: a[0], cur: a[1], phase: a[2], round: a[3], turn: a[4], winner: a[5], byCap: a[6], doubles: a[8], houses: a[9], hotels: a[10],
      auc: a[11], debtor: a[12], debt: a[13], offer: { from: a[14], to: a[15], cash: a[16], give: a[17], get: a[18] },
      deck: a[19], who: a[20], reroll: a[21], creditor: a[22], P: [], owner: [], built: [], mort: []
    };
    for (var p = 0; p < s.np; p++) { var k = 32 + p * 8; s.P.push({ cash: a[k], pos: a[k + 1], alive: !!a[k + 2], jail: !!a[k + 3], tries: a[k + 4], passes: a[k + 5], worth: a[k + 6] }); }
    for (var x = 0; x < 40; x++) { var q = 64 + x * 3; s.owner.push(a[q]); s.built.push(a[q + 1]); s.mort.push(!!a[q + 2]); }
    return s;
  }
  function deeds(mask) { return B.deeds.filter(function (_, i) { return (mask >>> i) & 1; }); }
  function whole(s, x) { var o = s.owner[x]; return o >= 0 && B.members[S[x].group].every(function (y) { return s.owner[y] === o; }); }

  // ---------------------------------------------------------------- who is playing
  var ME = 0;
  var SEATS = [{ name: 'you', mark: 'Y', ink: '#2347b5' }, { name: 'Rose', mark: 'R', ink: '#d3302b' }, { name: 'Mint', mark: 'M', ink: '#1f7a4a' }, { name: 'Sun', mark: 'S', ink: '#a86400' }];
  function You(p) { return p === ME ? 'You' : SEATS[p].name; }
  function verb(p, you, they) { return You(p) + ' ' + (p === ME ? you : they); }

  // ---------------------------------------------------------------- drawing the board
  var SVG = 'http://www.w3.org/2000/svg', gen = window.rough.generator(), CORNER = 130, W = 740 / 9;
  function cell(i) {
    var side = Math.floor(i / 10), k = i % 10;
    if (k === 0) return { x: side === 0 || side === 3 ? 870 : 0, y: side < 2 ? 870 : 0, w: CORNER, h: CORNER, side: side, corner: true };
    if (side === 0) return { x: 870 - W * k, y: 870, w: W, h: CORNER, side: 0 };
    if (side === 1) return { x: 0, y: 870 - W * k, w: CORNER, h: W, side: 1 };
    if (side === 2) return { x: CORNER + W * (k - 1), y: 0, w: W, h: CORNER, side: 2 };
    return { x: 870, y: CORNER + W * (k - 1), w: CORNER, h: W, side: 3 };
  }
  function band(c) {   // the district's colour, along the inside edge
    var t = 24;
    return c.side === 0 ? [c.x, c.y, c.w, t] : c.side === 1 ? [c.x + c.w - t, c.y, t, c.h] : c.side === 2 ? [c.x, c.y + c.h - t, c.w, t] : [c.x, c.y, t, c.h];
  }
  function draw(shape) {
    return gen.toPaths(shape).map(function (p) {
      return '<path d="' + p.d.replace(/(\.\d)\d+/g, '$1') + '" fill="' + (p.fill || 'none') + '" stroke="' + p.stroke + '" stroke-width="' + p.strokeWidth + '" stroke-linecap="round"/>';
    }).join('');
  }
  function rect(b, o) { return draw(gen.rectangle(b[0], b[1], b[2], b[3], o)); }
  function line(a, b, c, d, o) { return draw(gen.line(a, b, c, d, o)); }
  var INK = '#1b1d22';
  var ICON = {
    line: 'M-20 9H20M-20 -5H20M-13 -10V14M0 -10V14M13 -10V14', gas: 'M0 -18C13 -3 11 15 0 15C-11 15 -13 -3 0 -18Z', wire: 'M5 -18L-10 3H1L-5 18L12 -4H1Z',
    fortune: 'M0 -17L5 -5L18 -4L8 4L11 17L0 10L-11 17L-8 4L-18 -4L-5 -5Z', civic: 'M-18 -4L0 -16L18 -4ZM-12 -3V11M0 -3V11M12 -3V11M-18 13H18', tax: 'M-15 0A15 15 0 1 0 15 0A15 15 0 1 0 -15 0M0 -8V8M-6 -3H6M-6 4H6'
  };
  function iconOf(x) { var k = S[x].kind; return k === 1 ? 'line' : k === 2 ? (x === 13 ? 'gas' : 'wire') : k === 8 ? 'fortune' : k === 9 ? 'civic' : k === 7 ? 'tax' : null; }
  var ICON_INK = { line: '#4a4d55', gas: '#c98a00', wire: '#c98a00', fortune: '#d3302b', civic: '#2347b5', tax: '#4a4d55' };
  function words(name) { var w = name.split(' '); return w.length < 2 ? [name] : [w[0], w.slice(1).join(' ')]; }

  var board = $('board'), layers = {}, small = false;
  function drawBoard() {
    var out = '', i;
    for (i = 0; i < 40; i++) {
      var c = cell(i), sp = S[i], seed = i * 7 + 3, cx = c.x + c.w / 2, cy = c.y + c.h / 2, g = '';
      if (sp.kind === 0) g += rect(band(c), { seed: seed, stroke: 'none', fill: B.groups[sp.group].color, fillStyle: 'zigzag', fillWeight: 2.3, hachureGap: 3.4, roughness: .8 });
      g += '<g class="wash" data-x="' + i + '"></g>';
      if (c.corner) {
        g += '<text class="corner" x="' + cx + '" y="' + (c.y + (i === 10 ? 116 : 38)) + '">' + sp.name + '</text>';
        if (i === 0) g += draw(gen.path('M-38 8H34M-38 8L-20 -8M-38 8L-20 24', { seed: 5, stroke: '#d3302b', strokeWidth: 4, roughness: 1.2 })).replace(/^|(?=<path)/, '<g transform="translate(' + cx + ' ' + (cy + 14) + ')">') + '</g>';
        if (i === 10) for (var b = 0; b < 5; b++) g += line(34 + b * 16, 884, 34 + b * 16, 956, { seed: b + 1, stroke: INK, strokeWidth: 3, roughness: 1.1 });
        if (i === 20) g += draw(gen.circle(cx, cy + 18, 54, { seed: 3, stroke: '#2347b5', strokeWidth: 2.6 })) + draw(gen.circle(cx, cy + 18, 22, { seed: 9, stroke: '#2347b5', strokeWidth: 2.6, fill: 'rgba(35,71,181,.3)', fillStyle: 'solid' }));
        if (i === 30) g += '<g transform="translate(' + cx + ' ' + (cy + 18) + ')">' + draw(gen.path('M24 -24L-20 22M-20 22L-19 -2M-20 22L4 21', { seed: 8, stroke: '#d3302b', strokeWidth: 4, roughness: 1.1 })) + '</g>';
      } else {
        var lines = words(sp.name), ic = iconOf(i), vertical = c.side % 2 === 0;
        var top = c.side === 0 ? c.y + 46 : vertical ? c.y + 29 : cy - (lines.length > 1 ? 14 : 5);
        var nx = c.side === 1 ? cx - 12 : c.side === 3 ? cx + 12 : cx;
        if (sp.kind !== 0) nx = cx;
        var price = sp.price ? money(sp.price) : sp.tax ? 'pay ' + sp.tax : '';
        if (ic) {
          var iy = vertical ? c.y + (c.side === 0 ? 72 : 62) : cy + 13, ix = vertical ? cx : cx - (price ? 28 : 0);
          if (small) { ix = cx; iy = cy; }
          g += '<g transform="translate(' + ix.toFixed(1) + ' ' + iy.toFixed(1) + ') scale(' + (small ? 1.25 : .8) + ')">' + draw(gen.path(ICON[ic], { seed: seed, stroke: ICON_INK[ic], strokeWidth: 2.8, roughness: .7, bowing: .6 })) + '</g>';
          if (sp.kind > 7) lines = [sp.name];
          if (vertical) { top = c.side === 0 ? c.y + 26 : c.y + 29; } else top = cy - 14;
          if (!vertical) lines = [sp.name];
        }
        lines.forEach(function (t, n) { g += '<text class="nm' + (t.length > 8 ? ' long-word' : '') + '" x="' + nx.toFixed(1) + '" y="' + (top + n * 18).toFixed(1) + '">' + esc(t) + '</text>'; });
        if (price) {
          var py = vertical ? (c.side === 0 ? 988 : ic ? 104 : 92) : (ic ? cy + 19 : top + lines.length * 18 + 2), px = !vertical && ic ? cx + 20 : nx;
          g += '<text class="pr" x="' + px.toFixed(1) + '" y="' + py.toFixed(1) + '">' + price + '</text>';
        }
      }
      out += '<g class="cell" data-x="' + i + '">' + g + '<rect class="hit" x="' + c.x + '" y="' + c.y + '" width="' + c.w + '" height="' + c.h + '"/></g>';
    }
    var frame = rect([2, 2, 996, 996], { seed: 2, stroke: INK, strokeWidth: 3.4, roughness: 1.5 }) + rect([CORNER, CORNER, 740, 740], { seed: 4, stroke: INK, strokeWidth: 2.6, roughness: 1.4 });
    for (i = 0; i <= 9; i++) {
      var t = CORNER + W * i, o = { stroke: INK, strokeWidth: 1.7, roughness: 1 };
      o.seed = 20 + i; frame += line(t, 0, t, CORNER, o) + line(t, 870, t, 1000, o) + line(0, t, CORNER, t, o) + line(870, t, 1000, t, o);
    }
    var old = board.querySelector('svg'); if (old) old.remove();
    var svg = D.createElementNS(SVG, 'svg');
    svg.setAttribute('viewBox', '0 0 1000 1000'); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', 'The board. Each player’s deeds are listed under Players.');
    svg.innerHTML = '<g>' + out + '</g><g pointer-events="none">' + frame + '</g><g class="built" pointer-events="none"></g><g class="ring" pointer-events="none"></g><g class="tokens" pointer-events="none"></g>';
    board.insertBefore(svg, board.firstChild);
    layers = { built: svg.querySelector('.built'), ring: svg.querySelector('.ring'), tokens: svg.querySelector('.tokens') };
    washed = {}; builtKey = ''; tokenAt = [];
  }
  var washed = {}, builtKey = '', tokenAt = [];
  function drawState(s) {
    var b = '', key = s.built.join() + small;
    B.deeds.forEach(function (x) {   // who owns it: a wash of their ink, and a thick line on the outside edge
      var k = s.owner[x] + '/' + s.mort[x];
      if (washed[x] === k) return;
      washed[x] = k;
      var g = board.querySelector('.wash[data-x="' + x + '"]'), c = cell(x), t = band(c), o = s.owner[x], h = '';
      if (o >= 0) {
        var area = S[x].kind ? [c.x, c.y, c.w, c.h] : c.side === 0 ? [c.x, c.y + 24, c.w, c.h - 24] : c.side === 1 ? [c.x, c.y, c.w - 24, c.h] : c.side === 2 ? [c.x, c.y, c.w, c.h - 24] : [c.x + 24, c.y, c.w - 24, c.h];
        h += '<rect x="' + area[0] + '" y="' + area[1] + '" width="' + area[2] + '" height="' + area[3] + '" fill="' + SEATS[o].ink + '" opacity="' + (s.mort[x] ? .07 : small ? .3 : .17) + '"/>';
        var e = c.side === 0 ? [c.x + 5, 993, c.x + c.w - 5, 993] : c.side === 1 ? [7, c.y + 5, 7, c.y + c.h - 5] : c.side === 2 ? [c.x + 5, 7, c.x + c.w - 5, 7] : [993, c.y + 5, 993, c.y + c.h - 5];
        h += line(e[0], e[1], e[2], e[3], { seed: x + 1, stroke: SEATS[o].ink, strokeWidth: small ? 11 : 7, roughness: .8 });
        if (s.mort[x]) h += line(area[0] + 10, area[1] + area[3] - 10, area[0] + area[2] - 10, area[1] + 10, { seed: x + 60, stroke: '#d3302b', strokeWidth: 2.4, roughness: 1.4 });
      }
      g.innerHTML = h; g.parentNode.classList.toggle('owned', o >= 0);
    });
    if (key !== builtKey) {
      builtKey = key;
      B.streets.forEach(function (x) {
        var n = s.built[x]; if (!n) return;
        var c = cell(x), t = band(c), v = c.side % 2 === 1, hotel = n === 5, count = hotel ? 1 : n;
        for (var k = 0; k < count; k++) {
          var at = hotel ? .5 : (k + .5) / 4 * .92 + .04, w = hotel ? 34 : 15, h = 17;
          var x0 = v ? t[0] + 12 - h / 2 : t[0] + t[2] * at - w / 2, y0 = v ? t[1] + t[3] * at - w / 2 : t[1] + 12 - h / 2;
          b += rect(v ? [x0, y0, h, w] : [x0, y0, w, h], { seed: x + k, stroke: INK, strokeWidth: 1.8, fill: hotel ? '#d3302b' : '#fffdf8', fillStyle: 'solid', roughness: .7 });
        }
      });
      layers.built.innerHTML = b;
    }
    if (!layers.tokens.childNodes.length) {
      var r = small ? 27 : 19;
      layers.tokens.innerHTML = s.P.map(function (_, p) { return '<g class="token">' + draw(gen.circle(0, 0, r * 2, { seed: p + 11, stroke: '#fffdf8', strokeWidth: 3, fill: SEATS[p].ink, fillStyle: 'solid', roughness: .9 })) + '<text y="7" font-size="20">' + SEATS[p].mark + '</text></g>'; }).join('');
      tokenAt = [];
    }
    s.P.forEach(function (P, p) { layers.tokens.childNodes[p].style.display = P.alive ? '' : 'none'; if (tokenAt[p] !== P.pos) place(p, P.pos); });
  }
  function place(p, x) {
    tokenAt[p] = x;
    var c = cell(x), d = small ? 22 : 19, ox = p % 2 ? d : -d, oy = p > 1 ? d : -d;
    var cx = c.x + c.w / 2, cy = c.y + c.h / 2;
    if (!small && !c.corner) {   // keep the name readable: counters sit on the lower half of the space
      if (c.side % 2) { ox = (p - 1.5) * 25 + (c.side === 1 ? -12 : 12); oy = 21; } else { ox = p % 2 ? 19 : -19; oy = (c.side ? 6 : 26) + (p > 1 ? 15 : -15); }
    }
    if (c.corner) { cy += x === 10 ? -14 : 16; ox *= 1.4; }
    layers.tokens.childNodes[p].setAttribute('transform', 'translate(' + (cx + ox).toFixed(1) + ' ' + (cy + oy).toFixed(1) + ')');
  }
  function ring(x) {
    if (x < 0) { layers.ring.innerHTML = ''; return; }
    var c = cell(x);
    layers.ring.innerHTML = rect([c.x - 3, c.y - 3, c.w + 6, c.h + 6], { seed: 70 + x, stroke: '#d3302b', strokeWidth: 5, roughness: 1.6 });
  }
  var PIPS = { 1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, -1], [-1, 1], [1, 1]], 5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], 6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]] };
  function dice(pair) {
    var el = $('dice');
    el.classList.remove('roll');
    el.innerHTML = pair ? pair.map(function (n, i) {
      return '<svg viewBox="0 0 64 64">' + rect([5, 5, 54, 54], { seed: n + i * 9, stroke: INK, strokeWidth: 2.6, fill: '#fffdf8', fillStyle: 'solid', roughness: 1.3 }) +
        PIPS[n].map(function (q) { return '<circle cx="' + (32 + q[0] * 14) + '" cy="' + (32 + q[1] * 14) + '" r="4.8" fill="' + INK + '"/>'; }).join('') + '</svg>';
    }).join('') : '';
    if (pair) { void el.offsetWidth; el.classList.add('roll'); }
  }

  // ---------------------------------------------------------------- the side of the table
  var log = [], hist = [], odds = null;
  function say(t) {
    log.unshift(t); log.length = Math.min(log.length, 80);
    var li = D.createElement('li'); li.textContent = t; $('log').insertBefore(li, $('log').firstChild);
    while ($('log').childNodes.length > 80) $('log').lastChild.remove();
  }
  function swatch(s, x) {
    var n = s.built[x];
    return '<span class="chip' + (whole(s, x) ? ' whole' : '') + (s.mort[x] ? ' mort' : '') + '" style="--g:' + B.groups[S[x].group].color + '">' + (n ? n === 5 ? 'H' : n : '') + '</span>';
  }
  function owned(s, p) { return B.members.reduce(function (a, m) { return a.concat(m.filter(function (x) { return s.owner[x] === p; })); }, []); }
  function state(s, x) { return s.mort[x] ? 'mortgaged' : s.built[x] ? built(s.built[x]) : ''; }
  function row(s, x) { return '<li><button type="button" class="deed-row" data-deed="' + x + '">' + swatch(s, x) + '<span>' + esc(S[x].name) + '</span><b>' + state(s, x) + '</b></button></li>'; }
  function players(s) {
    $('players').innerHTML = s.P.map(function (P, p) {
      var chips = owned(s, p).map(function (x) { return swatch(s, x); }).join('');
      var note = !P.alive ? 'bankrupt' : P.jail ? 'in the Lockup' : p === ME ? '' : 'bot';
      return '<button type="button" data-player="' + p + '" class="player' + (s.cur === p && P.alive && s.phase !== PHASE.OVER ? ' turn' : '') + (P.alive ? '' : ' out') + '" style="--c:' + SEATS[p].ink + '"><span class="dot" aria-hidden="true">' + SEATS[p].mark + '</span><span class="who">' + SEATS[p].name + (note ? ' <small>' + note + '</small>' : '') + '</span><span class="cash">' + money(P.cash) + '</span>' +
        (chips && p !== ME ? '<span class="chips">' + chips + '</span>' : '') +
        ($('mind').checked && odds && P.alive ? '<span class="odds"><i style="--w:' + Math.max(1, odds[p] * 100).toFixed(1) + '"></i><span>' + pct(odds[p]) + '</span></span>' : '') + '</button>';
    }).join('');
    var mine = owned(s, ME);
    $('mine').innerHTML = '<h2>your deeds</h2>' + (mine.length ? '<ul>' + mine.map(function (x) { return row(s, x); }).join('') + '</ul>' : '<p>Nothing yet. Buy a street you land on.</p>');
  }
  function pct(v) { return v > 0 && v < .01 ? '<1%'.replace('<', '&lt;') : Math.round(v * 100) + '%'; }
  function built(n) { return n === 5 ? 'a hotel' : n + (n === 1 ? ' house' : ' houses'); }
  function chart() {
    var on = $('mind').checked && hist.length > 1;
    $('chart').hidden = !on;
    if (!on) return;
    var w = 340, h = 146, n = hist.length, step = Math.max(1, Math.ceil(n / 170)), out = '';
    [0, 25, 50, 75, 100].forEach(function (v) { var y = 8 + (100 - v) * 1.3; out += '<path d="M30 ' + y + 'H' + w + '" stroke="rgba(35,71,181,.19)" stroke-width="1.3"/>' + (v % 50 ? '' : '<text x="24" y="' + (y + 4) + '" text-anchor="end">' + v + '%</text>'); });
    for (var p = 0; p < hist[0].length; p++) {
      var d = '';
      for (var i = 0; i < n; i += step) { if (i + step >= n) i = n - 1; d += (d ? 'L' : 'M') + (30 + (w - 34) * i / (n - 1)).toFixed(1) + ' ' + (8 + (100 - hist[i][p]) * 1.3).toFixed(1); }
      out += '<path d="' + d + '" fill="none" stroke="' + SEATS[p].ink + '" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>';
    }
    $('chart').lastElementChild.innerHTML = '<svg viewBox="0 0 ' + w + ' ' + h + '" role="img" aria-label="Each player’s chance of winning so far">' + out + '</svg>';
  }
  function refresh(quiet) {   // redraw everything from the engine's position
    var s = look();
    odds = floats(E.forecast(), s.np);
    if (!quiet) hist.push(odds.map(function (v) { return Math.round(v * 1000) / 10; }));
    drawState(s); players(s); chart();
    $('round').textContent = 'round ' + (s.round + 1);
    return s;
  }

  function deedCard(x) {
    var sp = S[x], s = E ? look() : null, d = $('deed');
    if (!sp.price || !s) return;
    var g = B.groups[sp.group], o = s.owner[x], n = s.built[x], w = whole(s, x), rows;
    if (sp.kind === 0) rows = sp.rents.map(function (r, k) { return [k === 0 ? (w ? 'rent, whole district' : 'rent') : built(k), money(k === 0 && w ? r * 2 : r), o >= 0 && k === n]; });
    else if (sp.kind === 1) rows = [1, 2, 3, 4].map(function (k) { return [k + (k > 1 ? ' lines' : ' line') + ' owned', money(B.lineRent[k]), false]; });
    else rows = [1, 2].map(function (k) { return [k === 1 ? 'one owned' : 'both owned', 'dice × ' + B.utilMult[k], false]; });
    d.style.setProperty('--g', g.color);
    d.innerHTML = '<header><h2 id="deed-name">' + esc(sp.name) + '</h2><p>' + esc(g.name) + ' · ' + money(sp.price) + '</p></header><div class="in"><p>' +
      (o < 0 ? 'Nobody owns this yet.' : verb(o, 'own this.', 'owns this.') + (s.mort[x] ? ' It’s mortgaged, so there’s no rent.' : '')) + '</p><table><tbody>' +
      rows.map(function (r) { return '<tr' + (r[2] ? ' class="now"' : '') + '><th scope="row">' + r[0] + '</th><td>' + r[1] + '</td></tr>'; }).join('') + '</tbody></table>' +
      (sp.build ? '<p>Each house costs ' + sp.build + '.</p>' : '') + '<p>Mortgage it for ' + money(Math.floor(sp.price / 2)) + '.</p>' + acts(s, x) + '<button class="btn close" type="button">put it back</button></div>';
    if (!d.open) d.showModal();
  }

  // ---------------------------------------------------------------- waiting, asking
  var run = 0, paused = null, fast = !!store.get('fast');
  function Stop() {}
  function wait(ms) {
    var mine = run;
    ms *= fast ? .28 : 1;
    return new Promise(function (ok, no) { setTimeout(function () { mine === run ? ok() : no(new Stop()); }, ms); });
  }
  function thinking(p) {
    var a = $('ask'); a.className = 'ask wait';
    a.innerHTML = '<h2>' + SEATS[p].name + ' is playing…</h2>' + (paused ? '<p>' + paused + '</p>' : '');
  }
  // The prompt. Any button with data-a, here or in a window, answers it with its number.
  var answer = null, legalNow = [], intent = '';
  function ask(html) {
    var a = $('ask'), mine = run;
    a.className = 'ask'; a.innerHTML = html;
    room();
    var first = a.querySelector('.btn.main') || a.querySelector('.btn');
    if (first && !D.querySelector('dialog[open]') && (D.activeElement === D.body || a.contains(D.activeElement) || !D.activeElement)) first.focus({ preventScroll: true });
    return new Promise(function (ok, no) {
      answer = function (n) {
        answer = null; legalNow = [];
        Array.prototype.forEach.call(D.querySelectorAll('#ask .btn'), function (b) { b.disabled = true; b.removeAttribute('data-a'); b.removeAttribute('data-open'); });   // one answer each
        mine === run ? ok(n) : no(new Stop());
      };
    });
  }
  function btn(a, label, main, sub) { return '<button type="button" class="btn' + (main ? ' main' : '') + '" data-a="' + a + '">' + label + (sub ? '<small>' + sub + '</small>' : '') + '</button>'; }
  function opener(what, label, main) { return '<button type="button" class="btn' + (main ? ' main' : '') + '" data-open="' + what + '">' + label + '</button>'; }
  function deedLink(x) { return '<button type="button" class="plain deed-link" data-deed="' + x + '">' + esc(S[x].name) + '</button>'; }

  function acts(s, x) {   // what you can do with a deed right now
    var i = B.deeds.indexOf(x), k = B.streets.indexOf(x), m = Math.floor(S[x].price / 2);
    return [[k < 0 ? -9 : BUILD + k, (s.built[x] === 4 ? 'hotel' : 'build') + ' · ' + S[x].build, 1], [k < 0 ? -9 : SELL + k, 'sell one · get ' + S[x].build / 2], [MORT + i, 'mortgage · get ' + m], [UNMORT + i, 'pay off · ' + (m + Math.floor((m + 9) / 10))]]
      .filter(function (a) { return answer && legalNow.indexOf(a[0]) >= 0; }).map(function (a) { return btn(a[0], a[1], a[2]); }).join('');
  }
  function sheet(title, body) {
    var d = $('sheet'), was = d.open && d.querySelector('.in').scrollTop;
    d.innerHTML = '<header><h2 id="sheet-name">' + title + '</h2><button type="button" class="x close" aria-label="Close">×</button></header><div class="in">' + body + '</div>';
    if (!d.open) d.showModal(); else d.querySelector('.in').scrollTop = was;
  }
  function deedSheet(p) {
    var s = look(), list = owned(s, p);
    $('sheet').dataset.kind = p === ME ? 'deeds' : 'player';
    sheet(p === ME ? 'your deeds' : SEATS[p].name + '’s deeds', !list.length ? '<p>' + (p === ME ? 'Nothing yet. Buy a street you land on.' : 'Nothing yet.') + '</p>' :
      (p === ME && s.phase === PHASE.RAISE && s.debtor === ME ? '<p>You need ' + money(s.debt - s.P[ME].cash) + ' more.</p>' : '') + '<ul class="deeds">' + list.map(function (x) {
        var a = p === ME ? acts(s, x) : '';
        return a ? '<li class="deed-row">' + swatch(s, x) + '<span class="nm">' + esc(S[x].name) + '<small>' + state(s, x) + '</small></span>' + a + '</li>' : row(s, x);
      }).join('') + '</ul>');
  }
  function menu() {
    $('sheet').dataset.kind = 'menu';
    sheet('menu', '<div class="menu-list"><label class="switch"><input type="checkbox" id="fast"' + (fast ? ' checked' : '') + '><span class="box" aria-hidden="true"></span> play faster</label></div><ul class="rules-list">' + D.querySelector('.rules ul').innerHTML + '</ul><button class="btn" id="quit" type="button">start again</button>');
  }

  function actionName(a, s) {
    if (a >= UNMORT) return 'lift the mortgage on ' + S[B.deeds[a - UNMORT]].name;
    if (a >= MORT) return 'mortgage ' + S[B.deeds[a - MORT]].name;
    if (a >= SELL) return 'sell a building on ' + S[B.streets[a - SELL]].name;
    if (a >= BUILD) return 'build on ' + S[B.streets[a - BUILD]].name;
    if (a >= BID) return a === BID ? 'not bid' : 'bid ' + money(E.bid_at(s.auc, a - BID));
    return ['end the turn', 'roll for a double', 'pay 50 and leave', 'use the pass', 'buy it', 'send it to auction'][a];
  }
  function hint(s) {
    if (!$('mind').checked) return '';
    return '<p class="hint">The bot would ' + actionName(E.bot_move(), s) + '.</p>';
  }
  function askMove(s) {
    var P = s.P[ME], L = legal(), sp = S[P.pos];
    function has(a) { return L.indexOf(a) >= 0; }
    if (s.phase === PHASE.BUY) return ask('<h2>' + deedLink(P.pos) + ' is for sale</h2>' + hint(s) + '<div class="row">' + btn(4, 'buy for ' + money(sp.price), true) + btn(5, 'auction it') + '</div>');
    if (s.phase === PHASE.JAIL) {
      return ask('<h2>You’re in the Lockup</h2><p>' + (P.tries ? 'You’ve missed ' + P.tries + ' of 3 tries.' : 'Roll a double to get out.') + '</p>' + hint(s) +
        '<div class="row">' + btn(1, 'roll', true) + (has(2) ? btn(2, 'pay 50') : '') + (has(3) ? btn(3, 'use your pass') : '') + '</div>');
    }
    if (s.phase === PHASE.AUCTION) {
      var bids = L.filter(function (a) { return a > BID && a < BID + NBID; }), at = 0;
      bids.forEach(function (a, i) { if (E.bid_at(s.auc, a - BID) <= S[s.auc].price) at = i; });
      var amounts = bids.map(function (a) { return money(E.bid_at(s.auc, a - BID)); });
      var q = ask('<h2>Auction: ' + deedLink(s.auc) + '</h2><p>Lists at ' + money(S[s.auc].price) + '. <span class="extra">One secret bid each. </span>The winner pays the second-highest bid.</p>' + hint(s) +
        (bids.length ? '<div class="bid"><input type="range" id="bid" min="0" max="' + (bids.length - 1) + '" value="' + at + '" aria-label="Your bid" aria-valuetext="' + amounts[at] + '"></div>' : '') +
        '<div class="row">' + (bids.length ? btn(bids[at], 'bid ' + amounts[at], true) : '') + btn(BID, 'no bid') + '</div>');
      if (bids.length) $('bid').oninput = function () { var b = $('ask').querySelector('.main'); if (!answer) return; b.dataset.a = bids[this.value]; b.textContent = 'bid ' + amounts[this.value]; this.setAttribute('aria-valuetext', amounts[this.value]); };
      return q;
    }
    var out, raise = s.phase === PHASE.RAISE;
    if (raise) out = ask('<h2>You owe ' + money(s.debt) + (s.creditor >= 0 ? ' to ' + SEATS[s.creditor].name : '') + '</h2><p>You need ' + money(s.debt - P.cash) + ' more. Sell buildings or mortgage deeds.</p>' + hint(s) + '<div class="row">' + opener('deeds', 'raise cash', true) + '</div>');
    else out = askTurn(s, L.some(function (a) { return a >= BUILD && a < SELL; }), 0, false);
    legalNow = L;
    if (intent === 'deeds' || ($('sheet').open && $('sheet').dataset.kind === 'deeds')) deedSheet(ME);
    intent = '';
    return out;
  }
  // The end of your turn is one prompt, though the rules see two steps: a deal first, then your deeds.
  function askTurn(s, canBuild, end, deal) {
    return ask('<h2>' + (canBuild ? 'You can build' : 'Your move') + '</h2>' + (deal ? '' : hint(s)) + '<div class="row"><button type="button" class="btn main" data-a="' + end + '" data-intent="end">' + (s.reroll && !s.P[ME].jail ? 'roll again' : 'end turn') + '</button>' +
      (!owned(s, ME).length ? '' : deal ? '<button type="button" class="btn" data-a="-1" data-intent="deeds">' + (canBuild ? 'build' : 'my deeds') + '</button>' : opener('deeds', canBuild ? 'build' : 'my deeds')) + (deal ? opener('deals', 'make a deal') : '') + '</div>');
  }

  function names(mask) { return deeds(mask).map(function (x) { return S[x].name; }); }
  function side(mask, cash) { var a = names(mask); if (cash > 0) a.push(money(cash) + ' in cash'); return a.length ? a.join(' and ') : 'nothing'; }
  var deals = [], dealWith = 1;
  function askDeal(s) {
    var n = E.deal_count(), d = new Int32Array(E.memory.buffer, E.deals(), n * 4), by = {};
    deals = [];
    for (var k = 0; k < n; k++) {
      var key = d[k * 4] + '/' + d[k * 4 + 2] + '/' + d[k * 4 + 3];
      if (!by[key]) deals.push(by[key] = { to: d[k * 4], give: d[k * 4 + 2], get: d[k * 4 + 3], at: [] });
      by[key].at.push({ k: k, cash: d[k * 4 + 1] });
    }
    deals.forEach(function (g) { g.at.sort(function (a, b) { return a.cash - b.cash; }); });
    if (deals.length && !deals.some(function (g) { return g.to === dealWith; })) dealWith = deals[0].to;
    var canBuild = B.streets.some(function (x) { return s.owner[x] === ME && whole(s, x) && s.built[x] < 5 && S[x].build <= s.P[ME].cash && !B.members[S[x].group].some(function (y) { return s.mort[y]; }); });
    return askTurn(s, canBuild, -1, true);
  }
  function dealSheet() {
    var who = deals.map(function (g) { return g.to; }).filter(function (p, i, a) { return a.indexOf(p) === i; }).sort();
    $('sheet').dataset.kind = 'deals';
    sheet('make a deal', '<p>One offer a turn. Pick a swap, then a price.</p><div class="who-tabs">' + who.map(function (p) { return '<button type="button" data-with="' + p + '" aria-pressed="' + (p === dealWith) + '" style="--c:' + SEATS[p].ink + '"><span class="dot" aria-hidden="true">' + SEATS[p].mark + '</span>' + SEATS[p].name + '</button>'; }).join('') + '</div>' +
      deals.filter(function (g) { return g.to === dealWith; }).map(function (g, i) {
        var give = names(g.give).join(' and '), get = names(g.get).join(' and ');
        return '<details class="trade" name="trade"' + (i ? '' : ' open') + '><summary>' + (give && get ? 'swap your <b>' + esc(give) + '</b> for <b>' + esc(get) + '</b>' : give ? 'sell <b>' + esc(give) + '</b>' : 'buy <b>' + esc(get) + '</b>') + '</summary><div class="row">' + g.at.map(function (o) {
          return btn(o.k, o.cash > 0 ? 'pay ' + money(o.cash) : o.cash < 0 ? 'get ' + money(o.cash) : 'even swap');
        }).join('') + '</div></details>';
      }).join(''));
  }
  function askAnswer(s) {
    var o = s.offer, think = '';
    if ($('mind').checked) { var w = floats(E.answer_score(), 2); think = '<p class="hint">The bot puts your chance at ' + pct(w[0]) + ' without it and ' + pct(w[1]) + ' with it.</p>'; }
    return ask('<h2>' + SEATS[o.from].name + ' offers you a deal</h2><dl class="swap"><dt>you get</dt><dd>' + esc(side(o.give, o.cash)) + '</dd><dt>you give</dt><dd>' + esc(side(o.get, -o.cash)) + '</dd></dl>' + think + '<div class="row">' + btn(1, 'take it', true) + btn(0, 'no thanks') + '</div>');
  }

  // ---------------------------------------------------------------- what just happened, in words
  function pairFor(sum, dbl) {
    if (dbl) return [sum / 2, sum / 2];
    var all = []; for (var a = 1; a < 7; a++) if (sum - a > 0 && sum - a < 7 && a * 2 !== sum) all.push([a, sum - a]);
    return all[Math.floor(Math.random() * all.length)];
  }
  function landing(b, a, p) {   // from the change between two positions
    var x = a.P[p].pos, sp = S[x], o = b.owner[x], bits = [];
    if (b.P[p].alive && !a.P[p].alive) return (p === ME ? 'can’t pay, and you’re' : 'can’t pay, and is') + ' bankrupt';
    if (a.P[p].jail && !b.P[p].jail) return p === ME ? 'go to the Lockup' : 'goes to the Lockup';
    if (sp.kind <= 2) {
      if (o >= 0 && o !== p) {
        if (b.mort[x]) bits.push(p === ME ? 'owe nothing, as it’s mortgaged' : 'owes nothing, as it’s mortgaged');
        else if (a.phase === PHASE.RAISE && a.debtor === p) bits.push((p === ME ? 'owe ' : 'owes ') + (o === ME ? 'you' : SEATS[o].name) + ' ' + money(a.debt));
        else if (a.P[o].cash > b.P[o].cash) bits.push((p === ME ? 'pay ' : 'pays ') + (o === ME ? 'you' : SEATS[o].name) + ' ' + money(a.P[o].cash - b.P[o].cash) + ' rent');
      } else if (o < 0 && a.phase === PHASE.AUCTION) bits.push('can’t afford it, so it’s an auction');
    } else if (sp.kind === 7) bits.push((p === ME ? 'pay ' : 'pays ') + money(sp.tax));
    return bits.join(', ');
  }
  function sayRoll(b, a, code, pair) {
    var p = b.cur, dbl = ROLL_DBL[code], x = a.P[p].pos, n = pair[0] + ' and ' + pair[1], t;
    if (b.phase === PHASE.JAIL_ROLL) {
      if (a.P[p].jail) return verb(p, 'roll ', 'rolls ') + n + ', and ' + (p === ME ? 'stay' : 'stays') + ' in the Lockup.';
      t = dbl ? verb(p, 'roll', 'rolls') + ' a double and ' + (p === ME ? 'walk' : 'walks') + ' out to ' + S[x].name : verb(p, 'miss', 'misses') + ' a third time, ' + (p === ME ? 'pay' : 'pays') + ' 50 and ' + (p === ME ? 'move' : 'moves') + ' to ' + S[x].name;
    } else if (dbl && b.doubles === 2) return verb(p, 'roll', 'rolls') + ' a third double and ' + (p === ME ? 'go' : 'goes') + ' to the Lockup.';
    else if (a.P[p].jail) return verb(p, 'roll ', 'rolls ') + n + ', and ' + (p === ME ? 'get' : 'gets') + ' arrested. Off to the Lockup!';
    else t = verb(p, 'roll ', 'rolls ') + n + (dbl ? ' (a double)' : '') + ' and ' + (p === ME ? 'land' : 'lands') + ' on ' + S[x].name;
    var l = landing(b, a, p);
    return t + (l ? '. ' + You(p) + ' ' + l : '') + '.';
  }
  function sayAct(b, a, act, p) {
    var x;
    if (act === 0 || act === 1) return '';
    if (act === 2) return verb(p, 'pay', 'pays') + ' 50 to leave the Lockup.';
    if (act === 3) return verb(p, 'use', 'uses') + ' a pass to leave the Lockup.';
    if (act === 4) return verb(p, 'buy ', 'buys ') + S[b.P[p].pos].name + ' for ' + money(S[b.P[p].pos].price) + '.';
    if (act === 5) return verb(p, 'pass', 'passes') + ' on ' + S[b.P[p].pos].name + ', so it goes to auction.';
    if (act < BUILD) {
      if (a.phase === PHASE.AUCTION) return '';
      var w = a.owner[b.auc];
      return w >= 0 ? verb(w, 'win ', 'wins ') + S[b.auc].name + ' at auction for ' + money(b.P[w].cash - a.P[w].cash) + '.' : 'Nobody bids for ' + S[b.auc].name + '.';
    }
    if (act < SELL) { x = B.streets[act - BUILD]; return verb(p, 'build', 'builds') + ' on ' + S[x].name + '. It has ' + built(a.built[x]) + ' now.'; }
    if (act < MORT) return verb(p, 'sell', 'sells') + ' a building on ' + S[B.streets[act - SELL]].name + '.';
    if (act < UNMORT) return verb(p, 'mortgage ', 'mortgages ') + S[B.deeds[act - MORT]].name + '.';
    return verb(p, 'pay', 'pays') + ' off the mortgage on ' + S[B.deeds[act - UNMORT]].name + '.';
  }

  // ---------------------------------------------------------------- a game
  function hop(p, from, to) {   // walk the token round, one space at a time
    var n = (to - from + 40) % 40;
    if (!n || n > 12 || reduce.matches) return Promise.resolve();
    var k = 0;
    function next() { if (++k > n) return Promise.resolve(); place(p, (from + k) % 40); return wait(115).then(next); }
    return next();
  }
  function save(s) {
    var b = new Uint8Array(E.memory.buffer, E.save_ptr(), E.save_bytes()), t = '';
    for (var i = 0; i < b.length; i++) t += String.fromCharCode(b[i]);
    store.set('game', { v: SAVE_VERSION, n: s.np, bytes: btoa(t), log: log.slice(0, 30), hist: hist, token: token, moves: moves });
  }
  async function chance() {
    var b = look(), p = b.cur, a, code;
    if (b.phase === PHASE.ROLL) players(b);   // move the highlight to whoever is up
    if (b.phase === PHASE.CARD) {
      code = E.chance(); a = look();
      var c = B.cards[b.deck][code], moved = c.kind <= 4 ? landing(b, a, p) : '';
      ring(b.P[p].pos);
      say(verb(p, 'draw', 'draws') + ' a card: “' + c.text + '”' + (moved && c.kind !== 4 ? ' ' + You(p) + ' ' + moved + '.' : ''));
      await wait(p === ME ? 1500 : 1300);
      if (c.kind === 1 || c.kind === 0 || c.kind === 2 || c.kind === 3) await hop(p, b.P[p].pos, a.P[p].pos);
      refresh(); await wait(500);
      return;
    }
    if (p === ME && b.phase === PHASE.ROLL) {
      save(b); ring(-1); intent = '';
      await ask('<h2>' + (b.doubles ? 'A double! Roll again' : 'Your turn') + '</h2><div class="row">' + btn(0, 'roll the dice', true) + '</div>');
    } else if (p !== ME) { thinking(p); await wait(260); }
    code = E.chance(); a = look();
    var pair = pairFor(ROLL_SUM[code], ROLL_DBL[code]);
    dice(pair); await wait(430);
    if (b.phase === PHASE.ROLL || !a.P[p].jail) await hop(p, b.P[p].pos, a.P[p].jail ? (b.P[p].pos + ROLL_SUM[code]) % 40 : a.P[p].pos);
    ring(a.P[p].jail && b.phase === PHASE.JAIL_ROLL ? 10 : a.P[p].pos);
    say(sayRoll(b, a, code, pair));
    refresh();
    await wait(p === ME ? 500 : 900);
  }
  function apply(act, b, p) {
    if (!choose(act)) throw new Error('not a legal move: ' + act);
    var a = look(), t = sayAct(b, a, act, p);
    if (t) say(t);
    refresh();
    return t;
  }
  async function decide(kind) {
    var b = look(), p = b.who, act, t;
    if (p === ME) {
      save(b);
      if (kind === 1) { if (intent === 'end' && b.phase === PHASE.MANAGE) { intent = ''; act = 0; } else act = await askMove(b);
        apply(act, b, p);
        if (look().who !== ME || look().phase !== b.phase) $('sheet').close();
        return; }
      if (kind === 2) {
        act = await askDeal(b); if (act >= 0) { intent = ''; $('sheet').close(); }
        choose(act);
        if (act >= 0) { var o = look().offer; say('You offer ' + SEATS[o.to].name + ' ' + side(o.give, o.cash) + ' for ' + side(o.get, -o.cash) + '.'); refresh(true); await wait(700); }
        return;
      }
      act = await askAnswer(b); choose(act);
      say(act ? 'You take ' + SEATS[b.offer.from].name + '’s deal.' : 'You turn down ' + SEATS[b.offer.from].name + '’s deal.');
      refresh(); await wait(300);
      return;
    }
    if (kind === 1) {
      act = E.bot_move();
      if (b.phase !== PHASE.AUCTION) thinking(b.cur === ME ? p : b.cur);
      if (apply(act, b, p)) await wait(850);
      return;
    }
    if (kind === 2) {
      thinking(p);
      var n = E.deal_count(), t0 = performance.now();
      for (var r = 0; r <= n; r++) { E.deal_score(r); if (performance.now() - t0 > 12) { await wait(0); t0 = performance.now(); } }
      act = E.deal_pick(); choose(act);
      if (act >= 0) {
        var q = look().offer;
        say(You(p) + ' offers ' + (q.to === ME ? 'you' : SEATS[q.to].name) + ' ' + side(q.give, q.cash) + ' for ' + side(q.get, -q.cash) + '.');
        refresh(true); await wait(q.to === ME ? 200 : 1200);
      }
      return;
    }
    act = E.bot_answer(); choose(act);
    say(You(p) + (act ? ' takes ' : ' turns down ') + (b.offer.from === ME ? 'your' : SEATS[b.offer.from].name + '’s') + ' deal.');
    refresh(); await wait(950);
  }
  function tally(won) { var t = store.get('tally') || { you: 0, bots: 0 }; t[won ? 'you' : 'bots']++; store.set('tally', t); return 'So far: you ' + t.you + ', the bots ' + t.bots + '.'; }

  async function play() {
    var mine = ++run, out = false, score = '';
    try {
      for (;;) {
        if (mine !== run) return;
        var s = look();
        if (!s.P[ME].alive && !out) {
          out = true; store.set('game', null); score = tally(false);
          if (s.phase !== PHASE.OVER) {
            ring(-1);
            var go = await ask('<h2>You’re out, in round ' + (s.round + 1) + '</h2><p>The bots play on without you. ' + score + '</p><div class="row">' + btn(1, 'play again', true) + btn(0, 'watch them finish') + '</div>');
            if (go) return leave();
            paused = 'You’re watching. The menu deals you back in.';
          }
        }
        var k = E.pending();
        if (k === 0) break;
        if (k === 4) await chance();
        else if (k === 5) {
          var b = look(), act = E.step();
          if (act > 0) { var t = sayAct(b, look(), act, b.who); if (t) { say(t); refresh(); await wait(b.who === ME ? 500 : 800); } }
        } else await decide(k);
      }
      s = refresh(); ring(-1); store.set('game', null);
      var won = s.winner === ME;
      if (!out) score = tally(won);
      say(verb(s.winner, 'win', 'wins') + (s.byCap ? ' on net worth, at the round limit.' : '. Everyone else is bankrupt.'));
      await ask('<h2>' + (won ? 'You beat the bot!' : SEATS[s.winner].name + ' wins') + '</h2><p>' + (won ? '<span class="extra">I can’t usually say that. </span>' : '') + 'It took ' + (s.round + 1) + ' rounds. ' + score + '</p>' + (won && token ? claimForm() : '') + '<div class="row">' + btn(1, 'play again', !(won && token)) + '</div>');
      leave();
    } catch (e) { if (!(e instanceof Stop)) { console.error(e); $('ask').innerHTML = '<h2>Something broke</h2><p>Sorry, that’s my fault. Start again to deal a new game.</p>'; } }
  }

  function open(np) {
    D.body.classList.add('playing');
    if (D.activeElement) D.activeElement.blur();   // so the first prompt can take the keyboard
    D.querySelector('.intro').hidden = true; $('game').hidden = false;
    paused = null; intent = ''; dice(null);
    sized(); drawBoard(); ring(-1);
    $('log').innerHTML = '';
    window.scrollTo(0, 0);
  }
  // ---------------------------------------------------------------- the leaderboard
  var token = null, moves = [];   // this game's signed dice, and every choice made in it
  function choose(a) { var ok = E.apply(a); if (ok) moves.push(a); return ok; }
  function api(path, body, ms) {
    var stop = new AbortController(), t = setTimeout(function () { stop.abort(); }, ms || 8000);
    return fetch('/api/' + path, { method: body ? 'POST' : 'GET', headers: body ? { 'Content-Type': 'application/json' } : {}, body: body && JSON.stringify(body), signal: stop.signal })
      .then(function (r) { return r.json(); }).finally(function () { clearTimeout(t); });
  }
  function plural(n, w) { return n + ' ' + w + (n === 1 ? '' : 's'); }
  function winners(you) {
    return api('scores').then(function (list) {
      if (!Array.isArray(list)) throw 0;
      $('winners-list').innerHTML = list.map(function (w, i) {
        return '<li' + (you && w.name.toLowerCase() === you.toLowerCase() ? ' class="you"' : '') + '><i>' + (i + 1) + '</i><b>' + esc(w.name) + '</b><span>' + plural(w.bots, 'bot') + '</span><span>' + plural(w.rounds, 'round') + '</span></li>';
      }).join('');
      $('winners-note').textContent = list.length ? 'More bots beaten comes first, then fewer rounds.' : 'Nobody yet. You could be the first.';
      $('winners').hidden = false;
    }).catch(function () { $('winners').hidden = true; });
  }
  function claimForm() {
    return '<form class="claim" id="claim"><input id="name" type="text" maxlength="16" autocomplete="nickname" autocapitalize="words" spellcheck="false" placeholder="a nickname" aria-label="Your nickname for the leaderboard" aria-describedby="fine" value="' + esc(store.get('name') || '') + '"><button class="btn main" type="submit">add me</button></form>' +
      '<p class="fine" id="fine" role="status">This sends me the game. Your nickname and score will be public.</p>';
  }
  $('ask').addEventListener('submit', function (e) {
    e.preventDefault();
    var f = e.target, b = f.querySelector('button'), name = $('name').value.trim(), note = $('fine'), mine = run;
    if (b.disabled) return;
    b.disabled = true; b.textContent = 'checking…'; note.className = 'fine';
    api('scores', { token: token, bots: look().np - 1, moves: moves, name: name }).catch(function () { return { error: 'The leaderboard isn’t answering. Try again in a minute.' }; }).then(function (r) {
      if (r.rank) { store.set('name', r.name); winners(r.name); }
      if (mine !== run) return;
      if (r.rank) { f.remove(); note.textContent = 'You’re on the board, ' + r.name + ': number ' + r.rank + '.'; note.className = ''; $('ask').querySelector('[data-a]').focus(); }
      else { b.disabled = false; b.textContent = 'add me'; note.textContent = r.error; note.className = 'fine bad'; $('name').focus(); }
    });
  });

  var dealing = false;
  async function start(bots) {
    if (dealing) return;
    dealing = true;
    var r = crypto.getRandomValues(new Uint32Array(2)), g = await api('game', {}, 2500).catch(function () { return null; });
    dealing = false; moves = []; token = g && g.token && g.seed ? g.token : null;   // no server: your own dice, and no leaderboard
    if (token) r = g.seed;
    E.new_game(bots + 1, r[0], r[1], 200);
    log = []; hist = []; open();
    var s = refresh(); say(verb(s.cur, 'go', 'goes') + ' first. Everyone has 1,500.');
    play();
  }
  function resume(g) {
    var raw = atob(g.bytes), b = new Uint8Array(E.memory.buffer, E.save_ptr(), E.save_bytes());
    for (var i = 0; i < b.length; i++) b[i] = raw.charCodeAt(i);
    E.save_loaded(); token = g.token || null; moves = (g.moves || []).slice();
    log = []; hist = g.hist || []; open();
    (g.log || []).slice().reverse().forEach(say);
    refresh(true); play();
  }
  function saved() { var g = store.get('game'); return g && g.v === SAVE_VERSION && E && atob(g.bytes).length === E.save_bytes() ? g : null; }
  function leave() {
    run++; answer = null; $('sheet').close(); $('deed').close(); D.body.classList.remove('playing');
    D.querySelector('.intro').hidden = false; $('game').hidden = true;
    $('resume').hidden = !saved(); window.scrollTo(0, 0); $('start').focus({ preventScroll: true });
  }

  // A long prompt on a small phone: the board shrinks a little, so the prompt never has to scroll.
  function room() {
    var g = $('game'), a = $('ask');
    if (!g.classList.contains('compact') || !g.classList.contains('tall')) return;
    sized();
    var over = a.scrollHeight - a.clientHeight;
    if (over > 0) g.style.setProperty('--b', Math.max(180, parseInt(g.style.getPropertyValue('--b'), 10) - over - 2) + 'px');
  }
  // Fit the whole table on one screen: the biggest square board that leaves room for the panel.
  function sized() {
    var g = $('game'), w = g.clientWidth, h = innerHeight, wide = w > h * 1.02, b, side = 0, compact;
    if (wide) { side = Math.max(236, Math.min(370, w - (h - 66) - 56)); b = Math.min(h - 66, w - side - 56); compact = b < 540; if (compact) { b = Math.min(h - 58, w * .5); side = Math.min(440, w - b - 46); } }
    else { b = Math.min(w - 28, h - 50 - 190); compact = b < 540; if (compact) b = Math.min(w - 20, h - 48 - ($('mind').checked ? 72 : 56) - (w < 350 ? 264 : 226)); }
    b = Math.floor(b);
    g.style.setProperty('--b', b + 'px'); g.style.setProperty('--s', Math.floor(side) + 'px'); g.style.setProperty('--gap', compact ? '10px' : '14px');
    g.className = 'game ' + (wide ? 'wide' : 'tall') + (compact ? ' compact' : '');
    if (compact) { if ($('ask').parentNode !== (wide ? $('side') : g)) (wide ? $('side') : g).appendChild($('ask')); }
    else if ($('ask').parentNode !== $('centre')) $('centre').insertBefore($('ask'), $('log'));
    var was = small; small = b < 560; board.classList.toggle('small', small); return was !== small;
  }
  addEventListener('resize', function () { if (!$('game').hidden && sized()) { var r = layers.ring.innerHTML; drawBoard(); layers.ring.innerHTML = r; drawState(look()); } });
  $('setup').addEventListener('submit', function (e) { e.preventDefault(); if (E) start(+D.querySelector('[name=bots]:checked').value); });
  $('setup').addEventListener('change', function () { $('setup-note').textContent = D.querySelector('[name=bots]:checked').value === '1' ? 'One on one, there are no deals. It’s all dice, bids and building.' : 'With two or more bots, you can make deals.'; });
  $('resume').addEventListener('click', function () { var g = saved(); if (g) resume(g); });
  $('menu').addEventListener('click', menu);
  $('mind').checked = !!store.get('mind');
  $('mind').addEventListener('change', function () { store.set('mind', this.checked); players(look()); chart(); sized(); });
  $('sheet').addEventListener('change', function (e) { if (e.target.id === 'fast') { fast = e.target.checked; store.set('fast', fast); } });
  D.addEventListener('click', function (e) {
    var t = e.target.closest('[data-a],[data-open],[data-deed],[data-player],[data-with],.cell,.close,#quit');
    if (!t) { if (e.target.nodeName === 'DIALOG') e.target.close(); return; }
    if (t.id === 'quit') return leave();
    if (t.classList.contains('close')) return t.closest('dialog').close();
    if (t.dataset.a) { if (!answer) return; if (t.dataset.intent) intent = t.dataset.intent; $('deed').close(); return answer(+t.dataset.a); }
    if (t.dataset.open) return t.dataset.open === 'deals' ? dealSheet() : deedSheet(ME);
    if (t.dataset.player) return deedSheet(+t.dataset.player);
    if (t.dataset.with) { dealWith = +t.dataset.with; return dealSheet(); }
    deedCard(+(t.dataset.deed || t.dataset.x));
  });
  if (innerWidth <= 1000) D.querySelector('.rules').open = false;

  winners();
  wake().then(function () { var b = $('start'); b.disabled = false; b.textContent = 'deal me in'; $('resume').hidden = !saved(); }, function (e) {
    console.error(e); $('start').textContent = 'the bot won’t wake up'; $('setup-note').textContent = 'Your browser may be too old for this. A newer one should work.';
  });
})();
