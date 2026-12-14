// Pre-paint theme resolution.
//
// Loaded as a PLAIN <script src> in <head> — before the first paint — so the
// page never flashes Latte and then snaps to Espresso once the page boots. Every
// page of the site links it (the designer, the how-to-use page, and this front
// page) so they always agree on the theme key and the OS fallback.
//
// It is a separate file rather than an inline block so the page can ship a
// strict `script-src 'self'` policy with no 'unsafe-inline' escape hatch — see
// the `_headers` file next to this directory's index.html. Keep it tiny,
// dependency-free and ES5-safe: it runs before any module, and js/home.js
// re-reads the same preference once the page is running.
//
// This is a copy of the designer's js/theme-boot.js — the front page deploys on
// its own and cannot reach into that repository. Re-copy it (and the theme it
// depends on) if the storage key or the attribute name ever changes.
(function () {
  var t = null;
  try { t = localStorage.getItem('balsa-bridge-theme'); } catch (e) { t = null; }
  if (t !== 'latte' && t !== 'espresso') {
    t = (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches)
      ? 'espresso'
      : 'latte';
  }
  document.documentElement.setAttribute('data-theme', t);
})();
