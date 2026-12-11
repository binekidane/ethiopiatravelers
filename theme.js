// theme.js — light / dark mode (and the brand font + tab icons). Loaded in the <head> of every page so the right look shows before the page paints.
// The visitor's choice is remembered in their browser. Light is the default.
(function () {
  var KEY = 'site-theme';
  function saved() { try { var v = localStorage.getItem(KEY); return v === 'light' || v === 'dark' ? v : 'light'; } catch (e) { return 'light'; } }
  function apply(t) {
    document.documentElement.setAttribute('data-theme', t);
    var m = document.querySelector('meta[name="theme-color"]');
    if (!m) { m = document.createElement('meta'); m.name = 'theme-color'; document.head.appendChild(m); }
    m.content = t === 'light' ? '#F6F1E6' : '#10160F';
    var b = document.getElementById('themeToggle');
    if (b) { var next = t === 'light' ? 'dark' : 'light'; b.setAttribute('aria-label', 'Switch to ' + next + ' mode'); b.title = 'Switch to ' + next + ' mode'; }
  }
  apply(saved());

  // Gentle scroll / hover animations (skipped for visitors who prefer reduced motion)
  var ms = document.createElement('script'); ms.src = 'motion.js?v=20261202b'; ms.defer = true;
  (document.head || document.documentElement).appendChild(ms);

  // Brand font for the logo wordmark + the built-in tab icons (a custom logo upload replaces the icon later).
  var f = document.createElement('link'); f.rel = 'stylesheet';
  f.href = 'https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@600;800&family=Noto+Sans+Ethiopic:wght@400;600;700&display=swap';
  document.head.appendChild(f);
  if (!document.querySelector('link[rel="icon"]')) {
    var i = document.createElement('link'); i.rel = 'icon'; i.type = 'image/svg+xml'; i.href = 'favicon.svg'; i.dataset.builtin = 'favicon.svg';
    document.head.appendChild(i);
    var p = document.createElement('link'); p.rel = 'alternate icon'; p.type = 'image/png'; p.href = 'favicon-32.png'; document.head.appendChild(p);
    var ap = document.createElement('link'); ap.rel = 'apple-touch-icon'; ap.href = 'apple-touch-icon.png'; document.head.appendChild(ap);
  }

  document.addEventListener('DOMContentLoaded', function () {
    var slot = document.querySelector('.nav-right');
    if (!slot || document.getElementById('themeToggle')) return;
    var b = document.createElement('button');
    b.type = 'button'; b.id = 'themeToggle'; b.className = 'theme-toggle';
    b.innerHTML =
      '<svg class="i-moon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.8A8.5 8.5 0 1 1 11.2 3a6.6 6.6 0 0 0 9.8 9.8z"/></svg>' +
      '<svg class="i-sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
    slot.insertBefore(b, slot.firstChild);
    b.addEventListener('click', function () {
      var t = document.documentElement.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
      try { localStorage.setItem(KEY, t); } catch (e) { /* private mode: the choice just lasts for this page */ }
      apply(t);
    });
    apply(document.documentElement.getAttribute('data-theme') || 'light');
  });
})();
