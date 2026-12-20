/* A handwriting of my own, for Suhaan's notebook.
   This is not a font. Each letter is a few pen strokes through key points, and every time a letter is
   written its proportions, curves, slant, the length of its tails, where an i's dot or a t's cross lands,
   and sometimes even which form of the letter is used, vary the way a person's do. Units: em, baseline 0,
   y up. HandScript.glyph(ch, R, mess) returns { w: advance, s: [stroke, ...] }, each stroke a list of [x, y]. */
(function () {
  'use strict';
  function cr(P, n) {
    // Catmull-Rom spline through the key points: smooth, pen-like curves
    if (P.length < 3) return P.slice();
    var out = [];
    for (var i = 0; i < P.length - 1; i++) {
      var p0 = P[i - 1] || P[i], p1 = P[i], p2 = P[i + 1], p3 = P[i + 2] || p2;
      for (var k = 0; k < n; k++) {
        var t = k / n, t2 = t * t, t3 = t2 * t;
        out.push([.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
                  .5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3)]);
      }
    }
    out.push(P[P.length - 1]);
    return out;
  }
  function arc(cx, cy, rx, ry, a0, a1) { var o = [], n = 22; for (var i = 0; i <= n; i++) { var a = a0 + (a1 - a0) * i / n; o.push([cx + rx * Math.cos(a), cy + ry * Math.sin(a)]); } return o; }
  var TAU = Math.PI * 2;
  function densify(P, step) {
    var out = [P[0]];
    for (var i = 1; i < P.length; i++) { var a = P[i - 1], b = P[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(L / step)); for (var k = 1; k <= n; k++) out.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]); }
    return out;
  }
  function scrappy(st, R, m, sc) {
    if (st.length < 2 || !sc) return st;
    var L = 0, i; for (i = 1; i < st.length; i++) L += Math.hypot(st[i][0] - st[i - 1][0], st[i][1] - st[i - 1][1]);
    if (L < .05) return st;   // dots and dashes stay as they are
    var P = st.slice();
    function extend(at, nb) {   // overshoot (more often) or stop a little short
      var a = P[at], b = P[nb], ln = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, e = (R() < .62 ? 1 : -.45) * (.008 + R() * .028) * sc;
      P[at] = [a[0] + (a[0] - b[0]) / ln * e, a[1] + (a[1] - b[1]) / ln * e];
    }
    extend(0, 1); extend(P.length - 1, P.length - 2);
    if (L > .14 && R() < .22 * sc) {   // the pen lands with a tiny hook
      var p0 = P[0], p1 = P[1], l2 = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) || 1, nx = -(p1[1] - p0[1]) / l2, ny = (p1[0] - p0[0]) / l2, sg = R() < .5 ? 1 : -1;
      P.unshift([p0[0] + nx * .022 * sg - (p1[0] - p0[0]) / l2 * .012, p0[1] + ny * .022 * sg - (p1[1] - p0[1]) / l2 * .012]);
    }
    P = densify(P, .034);
    var f = 1 + R() * 2.4, ph = R() * TAU, amp = (.003 + .007 * sc) * m, n = P.length;
    return P.map(function (p, k) {
      var q = P[Math.min(n - 1, k + 1)], o = P[Math.max(0, k - 1)], dx = q[0] - o[0], dy = q[1] - o[1], dl = Math.hypot(dx, dy) || 1, t = k / (n - 1);
      var wv = Math.sin(t * f * TAU + ph) * amp;
      return [p[0] - dy / dl * wv, p[1] + dx / dl * wv];
    });
  }

  function make(ch, R, m) {
    function j(v) { return (R() - .5) * 2 * v * m; }
    var sc = window.HandScript ? window.HandScript.scrap : 1;
    function J(P) { var a = (.016 + .016 * sc) * m; return P.map(function (p) { return [p[0] + (R() - .5) * a, p[1] + (R() - .5) * a]; }); }
    function K(P) { return cr(J(P), 6); }          // a curve through jittered key points
    function S(P) { return J(P); }                 // straight segments through jittered points
    function dot(x, y) { var L = .012 + R() * .03 * sc, an = -.5 + (R() - .5) * 1.2; x += j(.025); y += j(.025); return [[x, y], [x + Math.cos(an) * L, y + Math.sin(an) * L]]; }
    var h = .46 * (1 + j(.05)), a = .76 * (1 + j(.04)), c = .7 * (1 + j(.04)), d = -.26 * (1 + j(.08)), wf = 1 + j(.07);
    function W(x) { return x * wf; }
    function bowl(cx, rx) { return arc(W(cx) + j(.012), h * .5, W(rx) * (1 + j(.08)), h * .5 * (1 + j(.06)), .45 + j(.2), TAU - .55 + j(.2)); }
    var s = [], w = .5;
    switch (ch) {
      case 'a':
        if (R() < .14) { s = [K([[W(.08), h * .82], [W(.24), h * 1.02], [W(.38), h * .78], [W(.38), h * .1], [W(.43), 0]]), K([[W(.38), h * .52], [W(.12), h * .5], [W(.04), h * .2], [W(.18), 0], [W(.37), h * .18]])]; w = .5; break; }
        s = [bowl(.2, .17), K([[W(.41), h * (1.1 + j(.03))], [W(.41), h * .3], [W(.43), .02], [W(.5), .05 + j(.02)]])]; w = .52; break;   // the stem stands clear of the bowl, so a never reads as o
      case 'b': s = [S([[W(.07), a], [W(.07), 0]]), K([[W(.07), h * .55], [W(.22), h * 1.02], [W(.4), h * .62], [W(.36), h * .1], [W(.17), 0], [W(.07), h * .1]])]; w = .48; break;
      case 'c': s = [arc(W(.22), h * .5, W(.2), h * .5, .62 + j(.08), TAU - .58 + j(.08))]; w = .44; break;   // the mouth stays open, so c never reads as o
      case 'd': s = [bowl(.21, .19), K([[W(.41), a * (1 + j(.03))], [W(.41), h * .3], [W(.43), .02], [W(.5), .05]])]; w = .53; break;
      case 'e': s = [K([[W(.04), h * .46], [W(.4), h * (.52 + j(.05))], [W(.33), h * .97], [W(.15), h * .98], [W(.03), h * .55], [W(.1), h * .08], [W(.26), 0], [W(.4), h * .14]])]; w = .45; break;
      case 'f': s = [K([[W(.38), a * .93], [W(.27), a], [W(.17), a * .86], [W(.16), h * .55], [W(.16), j(.02)]]), S([[W(.03), h * .96], [W(.33), h * (.98 + j(.05))]])]; w = .36; break;
      case 'g':
        s = R() < .3 ? [bowl(.21, .19), K([[W(.4), h], [W(.4), 0], [W(.35), d * .75], [W(.2), d], [W(.07), d * .7], [W(.18), d * .35], [W(.42), .02]])]
                     : [bowl(.21, .19), K([[W(.4), h], [W(.41), 0], [W(.38), d * .8], [W(.24), d], [W(.08), d * .82]])];
        w = .52; break;
      case 'h': s = [S([[W(.07), a], [W(.07), 0]]), K([[W(.07), h * .45], [W(.19), h * 1.02], [W(.36), h * .94], [W(.4), h * .45], [W(.41), 0]])]; w = .5; break;
      case 'i': s = [K([[W(.08), h], [W(.08), h * .25], [W(.1), .02], [W(.15), .05]]), dot(W(.09) + j(.03), h + .17 + j(.03))]; w = .24; break;
      case 'j': s = [K([[W(.15), h], [W(.15), 0], [W(.12), d * .8], [W(.03), d], [W(-.05), d * .8]]), dot(W(.16) + j(.03), h + .17 + j(.03))]; w = .26; break;
      case 'k': s = [S([[W(.07), a], [W(.07), 0]]), S([[W(.36), h * (1 + j(.05))], [W(.08), h * .4]]), K([[W(.16), h * .5], [W(.27), h * .25], [W(.39), 0]])]; w = .42; break;
      case 'l': s = [K([[W(.09), a * (1 + j(.03))], [W(.08), .14], [W(.12), 0], [W(.19), .04]])]; w = .24; break;
      case 'm': s = [S([[W(.07), h], [W(.07), 0]]), K([[W(.07), h * .55], [W(.16), h], [W(.28), h * .92], [W(.3), 0]]), K([[W(.3), h * .6], [W(.4), h], [W(.52), h * .9], [W(.54), 0]])]; w = .63; break;
      case 'n': s = [S([[W(.07), h], [W(.07), 0]]), K([[W(.07), h * .55], [W(.18), h * 1.02], [W(.35), h * .92], [W(.39), h * .4], [W(.4), 0]])]; w = .48; break;
      case 'o':   // the sweep is measured from where the pen starts, so the o always closes and never reads as u
        var orx = W(.2) * (1 + j(.06)), ory = h * .5 * (1 + j(.05)), oa = Math.PI * .55 + j(.25);
        s = [arc(W(.22), h * .5, orx, ory, oa, oa + TAU * (1.05 + j(.04)))]; w = .46; break;
      case 'p': s = [S([[W(.07), h], [W(.07), d * (1 + j(.06))]]), K([[W(.07), h * .62], [W(.22), h * 1.02], [W(.4), h * .62], [W(.35), h * .1], [W(.16), 0], [W(.07), h * .12]])]; w = .47; break;
      case 'q': s = [bowl(.21, .19), K([[W(.4), h], [W(.4), d * .9], [W(.47), d * .7]])]; w = .51; break;
      case 'r': s = [S([[W(.08), h * 1.04], [W(.08), 0]]), K([[W(.08), h * .62], [W(.14), h * .93], [W(.24), h * 1.03], [W(.33), h * .98]])]; w = .37; break;
      case 's': s = [K([[W(.33), h * .86], [W(.21), h], [W(.07), h * .88], [W(.08), h * .62], [W(.3), h * .44], [W(.34), h * .16], [W(.2), 0], [W(.03), h * .12]])]; w = .39; break;
      case 't': s = [K([[W(.15), a * .84], [W(.14), .12], [W(.19), 0], [W(.29), .05]]), S([[W(-.01 + j(.03)), h * (.95 + j(.08))], [W(.33 + j(.04)), h * (.99 + j(.1))]])]; w = .33; break;   // the cross is always long enough to see, so t never reads as l
      case 'u': s = [K([[W(.06), h], [W(.06), h * .2], [W(.16), 0], [W(.31), h * .06], [W(.38), h * .42]]), K([[W(.39), h], [W(.39), .1], [W(.42), 0], [W(.47), .04]])]; w = .5; break;
      case 'v': s = [K([[W(.02), h], [W(.11), h * .4], [W(.19), 0], [W(.28), h * .45], [W(.37), h]])]; w = .4; break;
      case 'w': s = [S([[W(.02), h], [W(.15), 0], [W(.28), h * .72], [W(.41), 0], [W(.54), h]])]; w = .57; break;
      case 'x': s = [S([[W(.04), h], [W(.36), 0]]), S([[W(.35), h], [W(.04), 0]])]; w = .41; break;
      case 'y': s = [S([[W(.02), h], [W(.2), .02]]), K([[W(.38), h], [W(.26), h * .25], [W(.14), d * .6], [W(.04), d * (1 + j(.08))]])]; w = .41; break;
      case 'z': s = [S([[W(.04), h], [W(.35), h * (1 + j(.04))], [W(.04), 0], [W(.37), j(.02)]])]; w = .41; break;
      case 'A': s = [S([[W(.02), 0], [W(.27), c], [W(.52), 0]]), S([[W(.12), c * .36], [W(.43), c * (.38 + j(.04))]])]; w = .56; break;
      case 'B': s = [S([[W(.07), c], [W(.07), 0]]), K([[W(.07), c], [W(.33), c * .98], [W(.38), c * .76], [W(.09), c * .53]]), K([[W(.09), c * .53], [W(.42), c * .44], [W(.4), c * .08], [W(.07), 0]])]; w = .48; break;
      case 'C': s = [arc(W(.3), c * .5, W(.27), c * .5, .65 + j(.12), TAU - .6 + j(.12))]; w = .56; break;
      case 'D': s = [S([[W(.07), c], [W(.07), 0]]), K([[W(.07), c], [W(.38), c * .93], [W(.49), c * .5], [W(.38), c * .08], [W(.07), 0]])]; w = .56; break;
      case 'E': s = [S([[W(.37), c], [W(.07), c], [W(.07), 0], [W(.39), 0]]), S([[W(.07), c * .5], [W(.31), c * (.52 + j(.04))]])]; w = .45; break;
      case 'F': s = [S([[W(.37), c], [W(.07), c], [W(.07), 0]]), S([[W(.07), c * .5], [W(.3), c * (.52 + j(.04))]])]; w = .43; break;
      case 'G': s = [arc(W(.3), c * .5, W(.27), c * .5, .7 + j(.1), TAU - .45), S([[W(.33), c * .45], [W(.58), c * .45], [W(.56), c * .25]])]; w = .62; break;   // bar and spur, so G never reads as C
      case 'H': s = [S([[W(.07), c], [W(.07), 0]]), S([[W(.47), c], [W(.47), 0]]), S([[W(.07), c * .5], [W(.47), c * (.52 + j(.04))]])]; w = .56; break;
      case 'I': s = [S([[W(.1), c], [W(.1), 0]])]; w = .24; break;
      case 'J': s = [K([[W(.37), c], [W(.37), .16], [W(.26), 0], [W(.11), .02], [W(.04), .13]])]; w = .45; break;
      case 'K': s = [S([[W(.07), c], [W(.07), 0]]), S([[W(.43), c], [W(.09), c * .42], [W(.45), 0]])]; w = .49; break;
      case 'L': s = [S([[W(.07), c], [W(.07), 0], [W(.39), j(.02)]])]; w = .43; break;
      case 'M': s = [S([[W(.05), 0], [W(.08), c], [W(.31), c * .28], [W(.54), c], [W(.57), 0]])]; w = .66; break;
      case 'N': s = [S([[W(.07), 0], [W(.07), c], [W(.45), 0], [W(.45), c]])]; w = .54; break;
      case 'O': s = [arc(W(.3), c * .5, W(.27), c * .5, Math.PI * .55 + j(.2), Math.PI * .55 + TAU * (1.04 + j(.03)))]; w = .62; break;
      case 'P': s = [S([[W(.07), c], [W(.07), 0]]), K([[W(.07), c], [W(.36), c * .96], [W(.41), c * .72], [W(.31), c * .5], [W(.07), c * .48]])]; w = .47; break;
      case 'Q': s = [arc(W(.3), c * .5, W(.27), c * .5, Math.PI * .55, Math.PI * .55 + TAU * 1.04), S([[W(.35), c * .2], [W(.57), -.05]])]; w = .63; break;
      case 'R': s = [S([[W(.07), c], [W(.07), 0]]), K([[W(.07), c], [W(.36), c * .96], [W(.41), c * .72], [W(.31), c * .5], [W(.07), c * .48]]), S([[W(.2), c * .48], [W(.45), 0]])]; w = .51; break;
      case 'S': s = [K([[W(.41), c * .87], [W(.27), c], [W(.08), c * .88], [W(.1), c * .6], [W(.39), c * .43], [W(.43), c * .14], [W(.25), 0], [W(.04), c * .1]])]; w = .47; break;
      case 'T': s = [S([[W(.02), c], [W(.51), c * (1 + j(.04))]]), S([[W(.27), c], [W(.27), 0]])]; w = .53; break;
      case 'U': s = [K([[W(.07), c], [W(.07), .18], [W(.23), 0], [W(.41), .08], [W(.47), c * .3], [W(.47), c]])]; w = .56; break;
      case 'V': s = [S([[W(.02), c], [W(.26), 0], [W(.51), c]])]; w = .55; break;
      case 'W': s = [S([[W(.02), c], [W(.18), 0], [W(.36), c * .7], [W(.53), 0], [W(.71), c]])]; w = .75; break;
      case 'X': s = [S([[W(.04), c], [W(.47), 0]]), S([[W(.47), c], [W(.04), 0]])]; w = .53; break;
      case 'Y': s = [S([[W(.02), c], [W(.26), c * .45]]), S([[W(.5), c], [W(.26), c * .45], [W(.26), 0]])]; w = .53; break;
      case 'Z': s = [S([[W(.04), c], [W(.47), c], [W(.04), 0], [W(.49), 0]])]; w = .53; break;
      case '0': s = [arc(W(.22), c * .48, W(.19), c * .48, Math.PI * .5, Math.PI * .5 + TAU * 1.03)]; w = .47; break;
      case '1': s = [S([[W(.06), c * .74], [W(.21), c * .96], [W(.21), 0]])]; w = .35; break;
      case '2': s = [K([[W(.06), c * .74], [W(.18), c * .95], [W(.37), c * .88], [W(.36), c * .6], [W(.05), 0]]).concat([[W(.43), j(.02)]])]; w = .47; break;
      case '3': s = [K([[W(.06), c * .88], [W(.29), c * .98], [W(.36), c * .74], [W(.16), c * .52], [W(.4), c * .38], [W(.37), c * .1], [W(.18), 0], [W(.03), .07]])]; w = .45; break;
      case '4': s = [S([[W(.33), 0], [W(.33), c * .95], [W(.02), c * .3], [W(.45), c * (.3 + j(.03))]])]; w = .47; break;
      case '5': s = [S([[W(.39), c * .95], [W(.11), c * .95], [W(.09), c * .55]]).concat(K([[W(.09), c * .55], [W(.31), c * .6], [W(.41), c * .3], [W(.3), .04], [W(.12), 0], [W(.03), .08]]))]; w = .45; break;
      case '6': s = [K([[W(.36), c * .95], [W(.15), c * .78], [W(.05), c * .38], [W(.12), .04], [W(.3), .02], [W(.39), c * .24], [W(.3), c * .46], [W(.09), c * .34]])]; w = .45; break;
      case '7': s = [S([[W(.04), c * .95], [W(.43), c * .95], [W(.15), 0]])]; w = .45; break;
      case '8': s = [K([[W(.35), c * .82], [W(.22), c * .97], [W(.08), c * .82], [W(.2), c * .55], [W(.39), c * .3], [W(.31), 0], [W(.1), .02], [W(.06), c * .25], [W(.23), c * .52], [W(.35), c * .75], [W(.34), c * .84]])]; w = .45; break;
      case '9': s = [arc(W(.2), c * .7, W(.17), c * .25, .2, .2 + TAU), K([[W(.37), c * .74], [W(.35), c * .3], [W(.31), 0]])]; w = .45; break;
      case '.': s = [dot(.08, .02)]; w = .2; break;
      case ',': s = [K([[.09, .05], [.08, -.06], [.02, -.13]])]; w = .2; break;
      case ':': s = [dot(.08, h * .78), dot(.08, .02)]; w = .2; break;
      case ';': s = [dot(.09, h * .78), K([[.09, .05], [.08, -.06], [.02, -.13]])]; w = .2; break;
      case "'": case '\u2019': case '\u2018': s = [S([[.08 + j(.01), a * .97], [.07, a * .74]])]; w = .15; break;
      case '"': case '\u201c': case '\u201d': s = [S([[.08, a * .97], [.07, a * .74]]), S([[.17, a * .97], [.16, a * .74]])]; w = .25; break;
      case '!': s = [S([[.09, c], [.09, c * .26]]), dot(.09, .02)]; w = .21; break;
      case '?': s = [K([[.06, c * .8], [.19, c * .98], [.37, c * .85], [.3, c * .55], [.19, c * .4], [.19, c * .22]]), dot(.19, .02)]; w = .43; break;
      case '(': s = [K([[.21, a * .96], [.07, h * .6], [.08, d * .4], [.21, d * .88]])]; w = .26; break;
      case ')': s = [K([[.05, a * .96], [.19, h * .6], [.18, d * .4], [.05, d * .88]])]; w = .26; break;
      case '&': s = [K([[.43, 0], [.13, c * .55], [.17, c * .95], [.32, c * .86], [.27, c * .6], [.05, c * .26], [.1, 0], [.3, .02], [.47, c * .36]])]; w = .52; break;
      case '@': s = [arc(.31, h * .5, .12, h * .42, .4, TAU - .5), K([[.44, h * .88], [.45, .1], [.55, .05], [.63, h * .55], [.5, h * 1.15], [.28, h * 1.22], [.08, h * .7], [.15, -.06], [.44, -.1]])]; w = .7; break;
      case '/': s = [S([[.04, d * .5], [.34, a * .9]])]; w = .38; break;
      case '-': s = [S([[.05, h * .5], [.3, h * (.52 + j(.05))]])]; w = .35; break;
      case '\u2013': s = [S([[.05, h * .52], [.45, h * (.52 + j(.05))]])]; w = .5; break;
      case '\u2014': s = [S([[.05, h * .52], [.85, h * (.54 + j(.05))]])]; w = .9; break;
      case '\u00b7': s = [arc(.11, h * .55, .045, .045, 0, TAU * 2.2)]; w = .22; break;
      case '\u2192': s = [S([[.04, h * .52], [.7, h * (.52 + j(.03))]]), S([[.55, h * .78], [.72, h * .52], [.55, h * .27]])]; w = .78; break;
      case '\u00a9': s = [arc(.3, c * .5, .27, c * .5, Math.PI * .5, Math.PI * .5 + TAU * 1.03), arc(.31, c * .5, .11, c * .2, .7, TAU - .7)]; w = .62; break;
      case '=': s = [S([[.05, h * .66], [.36, h * (.68 + j(.04))]]), S([[.05, h * .3], [.37, h * (.32 + j(.04))]])]; w = .43; break;
      case '\u2190': s = [S([[.74, h * .52], [.08, h * (.52 + j(.03))]]), S([[.23, h * .78], [.06, h * .52], [.23, h * .27]])]; w = .8; break;
      case '\u2193': s = [S([[.2, a * .9], [.2, .02]]), S([[.04, h * .4], [.2, 0], [.36, h * .4]])]; w = .42; break;
      case '\u2191': s = [S([[.2, 0], [.2, a * .88]]), S([[.04, a * .55], [.2, a * .9], [.36, a * .55]])]; w = .42; break;
      case '\u2197': s = [S([[.06, .04], [.55, .55]]), S([[.3, .56], [.56, .56], [.55, .3]])]; w = .64; break;
      case '\u00d7': s = [S([[.08, h * .82], [.36, h * .1]]), S([[.08, h * .1], [.36, h * .82]])]; w = .45; break;
      case '\u222b': s = [K([[.46, a * .86], [.4, a * .95], [.32, a * .9], [.29, .1], [.24, d * .9], [.15, d], [.08, d * .85]])]; w = .52; break;
      case '*': s = [S([[.15, h * 1.1], [.15, h * .5]]), S([[.03, h * .95], [.27, h * .65]]), S([[.27, h * .95], [.03, h * .65]])]; w = .32; break;
      case '+': s = [S([[.04, h * .45], [.36, h * .47]]), S([[.2, h * .8], [.2, h * .1]])]; w = .42; break;
      case '#': s = [S([[.12, c * .9], [.08, 0]]), S([[.3, c * .9], [.26, 0]]), S([[.02, c * .62], [.38, c * .62]]), S([[.0, c * .3], [.36, c * .3]])]; w = .42; break;
      case '%': s = [arc(.1, c * .78, .07, .1, 0, TAU), S([[.42, c * .95], [.04, 0]]), arc(.36, c * .18, .07, .1, 0, TAU)]; w = .48; break;
      // code and prices (added for the writing pages' typeface, which is built from these same strokes)
      case '[': s = [S([[.21, a * .96], [.08, a * .96], [.08, d * .86], [.21, d * .86]])]; w = .27; break;
      case ']': s = [S([[.05, a * .96], [.18, a * .96], [.18, d * .86], [.05, d * .86]])]; w = .27; break;
      case '{': s = [K([[.26, a * .96], [.16, a * .87], [.16, h * .6], [.05, h * .4]]), K([[.05, h * .4], [.16, h * .2], [.16, d * .72], [.26, d * .86]])]; w = .31; break;
      case '}': s = [K([[.05, a * .96], [.15, a * .87], [.15, h * .6], [.26, h * .4]]), K([[.26, h * .4], [.15, h * .2], [.15, d * .72], [.05, d * .86]])]; w = .31; break;
      case '<': s = [S([[.37, h * .92], [.05, h * .46], [.37, 0]])]; w = .43; break;
      case '>': s = [S([[.06, h * .92], [.38, h * .46], [.06, 0]])]; w = .43; break;
      case '_': s = [S([[.01, -.1], [.47, -.1 + j(.01)]])]; w = .48; break;
      case '|': s = [S([[.1, a * .96], [.1, d * .9]])]; w = .2; break;
      case '\\': s = [S([[.04, a * .9], [.34, d * .5]])]; w = .38; break;
      case '`': s = [S([[.05, a * .97], [.14, a * .8]])]; w = .2; break;
      case '~': s = [K([[.04, h * .42], [.12, h * .6], [.22, h * .5], [.32, h * .38], [.41, h * .56]])]; w = .45; break;
      case '^': s = [S([[.04, c * .6], [.18, c * .96], [.32, c * .6]])]; w = .36; break;
      case '$': s = [K([[.37, c * .8], [.22, c * .92], [.07, c * .8], [.09, c * .58], [.34, c * .42], [.37, c * .16], [.22, c * .04], [.04, c * .14]]), S([[.21, c * 1.06], [.2, -c * .12]])]; w = .43; break;
      case '\u00a3': s = [K([[.43, c * .84], [.35, c * .98], [.21, c * .93], [.17, c * .66], [.18, c * .3], [.08, .02]]).concat([[.45, .01]]), S([[.04, c * .5], [.33, c * (.5 + j(.03))]])]; w = .5; break;
      case '\u20ac': s = [arc(.31, c * .5, .25, c * .5, .72 + j(.08), TAU - .7 + j(.08)), S([[.02, c * .6], [.35, c * .6]]), S([[.02, c * .4], [.33, c * .4]])]; w = .56; break;
      case '\u2026': s = [dot(.08, .02), dot(.25, .02), dot(.42, .02)]; w = .54; break;
      case '\u2022': s = [arc(.13, h * .5, .065, .065, 0, TAU * 2.4), arc(.13, h * .5, .03, .03, 0, TAU * 1.5)]; w = .28; break;
      case '\u00b0': s = [arc(.12, c * .84, .07, .075, Math.PI * .5, Math.PI * .5 + TAU * 1.05)]; w = .26; break;
      default: return null;
    }
    s = s.map(function (st) { return scrappy(st, R, m, sc); });
    return { w: w * wf, s: s };
  }
  window.HandScript = { glyph: make, xHeight: .46, scrap: 1 };
})();
