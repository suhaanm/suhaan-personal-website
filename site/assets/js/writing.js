/* Suhaan's notebook: the writing pages. Everything here is an enhancement; without it the pages read the same. */
(function () {
  'use strict';
  var D = document, W = window;
  var reduce = W.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function $$(s, r) { return Array.prototype.slice.call((r || D).querySelectorAll(s)); }
  function listen(mq, fn) { if (mq.addEventListener) mq.addEventListener('change', fn); else mq.addListener(fn); }

  // reading progress: the red pen line under the bar keeps pace with you
  var bar = D.querySelector('.progress span'), prose = D.querySelector('.prose');
  var heads = $$('.prose h2[id]'), toc = $$('.toc a'), current = null, queued = false;
  function frame() {
    queued = false;
    var vh = W.innerHeight;
    if (bar && prose) {
      var r = prose.getBoundingClientRect(), p = (vh * .35 - r.top) / Math.max(1, r.height - vh * .45);
      bar.style.setProperty('--p', Math.min(1, Math.max(0, p)).toFixed(4));
    }
    if (toc.length) {   // the contents tick the section you are reading
      var on = null;
      // at the very end of the page the last sections cannot scroll up that far, so any heading on screen counts
      var end = W.innerHeight + W.pageYOffset >= D.documentElement.scrollHeight - 4;
      heads.forEach(function (h) { if (h.getBoundingClientRect().top < vh * (end ? .95 : .3)) on = h.id; });
      if (on !== current) {
        current = on;
        toc.forEach(function (a) { var hit = a.getAttribute('href') === '#' + on; a.classList.toggle('on', hit); if (hit) a.setAttribute('aria-current', 'location'); else a.removeAttribute('aria-current'); });
      }
    }
  }
  function queue() { if (!queued) { queued = true; W.requestAnimationFrame(frame); } }
  if (bar || toc.length) { W.addEventListener('scroll', queue, { passive: true }); W.addEventListener('resize', queue); frame(); }

  // highlighter: each swash is drawn as it scrolls into view
  var marks = $$('.prose mark');
  if (!reduce && 'IntersectionObserver' in W) {
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
    }, { rootMargin: '0px 0px -14% 0px' });
    marks.forEach(function (m) { io.observe(m); });
  } else marks.forEach(function (m) { m.classList.add('in'); });
  W.addEventListener('beforeprint', function () { marks.forEach(function (m) { m.classList.add('in'); }); });

  // notes: in the margin on a wide screen; on a narrow one, tap the number to open the note under its line
  var wide = W.matchMedia('(min-width: 1060px)'), refs = $$('.sn-ref');
  function noteOf(b) { return D.getElementById(b.getAttribute('aria-controls')); }
  function layout() {
    refs.forEach(function (b) {
      var n = noteOf(b);
      if (wide.matches) { n.classList.remove('open'); b.setAttribute('aria-expanded', 'true'); b.disabled = true; }
      else { b.disabled = false; b.setAttribute('aria-expanded', n.classList.contains('open') ? 'true' : 'false'); }
    });
  }
  D.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('.sn-ref');
    if (!b || wide.matches) return;
    var open = noteOf(b).classList.toggle('open');
    b.setAttribute('aria-expanded', open ? 'true' : 'false');
  });
  D.addEventListener('keydown', function (e) {   // Escape closes the note you just opened
    if (e.key !== 'Escape' || wide.matches) return;
    var n = D.activeElement && D.activeElement.closest && D.activeElement.closest('.sn-ref');
    if (n && noteOf(n).classList.contains('open')) { noteOf(n).classList.remove('open'); n.setAttribute('aria-expanded', 'false'); }
  });
  if (refs.length) { listen(wide, layout); layout(); }
})();
