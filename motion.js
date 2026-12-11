// motion.js — gentle animations: items fade/slide in as you scroll, numbers count up,
// the header gets a shadow once you scroll, the hero scenery drifts slightly.
// Switched off automatically for visitors who asked their device for "reduced motion".
(function () {
  if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  var root = document.documentElement;
  root.classList.add('motion-on');

  // Things that fade in when they scroll into view (also catches items the page adds later, like products)
  var SELECTORS = [
    '.section-head', '.about-grid > *', '.stats > *', '.tour-card', '.product-card', '.upcoming-card',
    '.tour-item', '.mag-card', '.mag-feature', '.cta > .container > *', '.contact-info', '#bookingForm',
    '.auth-card', '.co-card', '.co-summary', '.region-card', '.gallery-item', '.about-block', '.shop-toolbar',
    '.tours-hero-upcoming', '.article-card', 'footer .footer-grid'
  ].join(',');

  var io = ('IntersectionObserver' in window) ? new IntersectionObserver(function (entries) {
    entries.forEach(function (en) {
      if (!en.isIntersecting) return;
      var el = en.target; io.unobserve(el);
      el.classList.add('mv-in');
      el.querySelectorAll && el.querySelectorAll('.stat-num').forEach(countUp);
      if (el.classList.contains('stat-num')) countUp(el);
    });
  }, { threshold: 0.12, rootMargin: '0px 0px -6% 0px' }) : null;

  function prep(scope) {
    if (!io) return;
    (scope || document).querySelectorAll(SELECTORS).forEach(function (el) {
      if (el.dataset.mv) return;
      el.dataset.mv = '1';
      var sibs = el.parentElement ? Array.prototype.filter.call(el.parentElement.children, function (c) { return c.matches(SELECTORS); }) : [el];
      var i = Math.max(0, sibs.indexOf(el));
      el.style.setProperty('--mv-delay', Math.min(i, 6) * 80 + 'ms');
      el.classList.add('mv');
      io.observe(el);
    });
  }

  // "12+", "1,200", "4.9" → counts up from 0 once
  function countUp(el) {
    if (el.dataset.counted) return; el.dataset.counted = '1';
    var m = /^(\D*)([\d,]*\.?\d+)(.*)$/.exec(el.textContent.trim());
    if (!m) return;
    var end = parseFloat(m[2].replace(/,/g, '')), dec = (m[2].split('.')[1] || '').length, t0 = null, dur = 1100;
    function fmt(v) { return v.toLocaleString(undefined, { minimumFractionDigits: dec, maximumFractionDigits: dec }); }
    function step(ts) {
      if (t0 === null) t0 = ts;
      var p = Math.min(1, (ts - t0) / dur), e = 1 - Math.pow(1 - p, 3);
      el.textContent = m[1] + fmt(end * e) + m[3];
      if (p < 1) requestAnimationFrame(step); else el.textContent = m[1] + m[2] + m[3];
    }
    requestAnimationFrame(step);
  }

  // Header shadow + hero scenery parallax (cheap: one scroll listener, one frame at a time)
  var header = null, scene = null, ticking = false;
  function onScroll() {
    if (ticking) return; ticking = true;
    requestAnimationFrame(function () {
      var y = window.scrollY || 0;
      if (header) header.classList.toggle('scrolled', y > 12);
      if (scene && y < 900) scene.style.setProperty('--par', (y * 0.12).toFixed(1) + 'px');
      ticking = false;
    });
  }

  function init() {
    header = document.querySelector('header');
    scene = document.querySelector('.hero-scene');
    prep(document);
    window.addEventListener('scroll', onScroll, { passive: true }); onScroll();
    var pending = false;
    new MutationObserver(function () {
      if (pending) return; pending = true;
      requestAnimationFrame(function () { pending = false; prep(document); });
    }).observe(document.body, { childList: true, subtree: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
