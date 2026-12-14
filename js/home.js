// home.js — the site's theme toggle and motion, shared by every page
// (index.html, projects.html, about.html). Each block below guards itself, so a
// page that has no hero or no project card simply skips that piece.
//
// The designer's pages build their theme on js/theme.js, which also reads the
// whole canvas pen palette. This page has no canvas, so pulling in that module
// (and with it a directory of app code) would be the wrong dependency — but the
// three things that have to happen on the JS side are the same three, so they
// are repeated here deliberately:
//
//   1. read the saved choice, falling back to the OS preference;
//   2. write the theme to <html data-theme="…"> (js/theme-boot.js has already
//      done this once, before first paint — this keeps it in step after a
//      click, and persists the choice for the next visit);
//   3. repaint the browser's own chrome. The two <meta name="theme-color">
//      tags can only describe the OS preference — they are `media` queries —
//      so without this a phone set to light keeps a cream address bar after
//      the reader picks Espresso.
//
// Keep the storage key and the theme names in step with the designer
// (js/theme.js): the two sites are separate origins, so nothing breaks if they
// disagree, but a visitor who picks a theme on one should find it on the other.
//
// Loaded as a module from a file (not an inline block) so the page can run
// under the strict `script-src 'self'` policy in `_headers`.

const THEME_KEY = 'balsa-bridge-theme';
const THEMES = ['latte', 'espresso'];
const DEFAULT_THEME = 'latte';

// Baked value for each theme's `--bg`, mirroring js/theme.js: the browser chrome
// still has to be painted if getComputedStyle is unavailable or the stylesheet
// has not resolved a token yet.
const FALLBACK_BG = { latte: '#f0e7db', espresso: '#17120f' };

// The button label names the theme you would GET, so a moon means "press me to
// go dark". Both glyphs are sprite vectors in index.html, not emoji, so they
// inherit the button's colour like any other text.
const LABEL = { latte: 'Dark theme', espresso: 'Light theme' };
const ICON = { latte: 'ico-moon', espresso: 'ico-sun' };

let current = DEFAULT_THEME;

function readStored() {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    return THEMES.includes(saved) ? saved : null;
  } catch {
    return null; // private mode — fall back to the OS preference
  }
}

function preferredTheme() {
  const saved = readStored();
  if (saved) return saved;
  try {
    if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) return 'espresso';
  } catch {
    /* no matchMedia — the default is fine */
  }
  return DEFAULT_THEME;
}

/** Repaint every <meta name="theme-color"> from the theme that is really on. */
function paintBrowserChrome() {
  let bg = FALLBACK_BG[current] || FALLBACK_BG[DEFAULT_THEME];
  try {
    const read = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
    if (read) bg = read;
  } catch {
    /* keep the baked fallback */
  }
  for (const meta of document.querySelectorAll('meta[name="theme-color"]')) {
    meta.setAttribute('content', bg);
    // The user's choice wins over the OS: drop the media query that would
    // otherwise override what we just wrote on the next repaint.
    meta.removeAttribute('media');
  }
}

function iconSvg(id) {
  return `<svg class="ico" aria-hidden="true" focusable="false"><use href="#${id}"></use></svg>`;
}

function applyTheme(name) {
  current = THEMES.includes(name) ? name : DEFAULT_THEME;
  document.documentElement.setAttribute('data-theme', current);
  try {
    localStorage.setItem(THEME_KEY, current);
  } catch {
    /* private mode — the theme just will not persist */
  }
  paintBrowserChrome();

  const btn = document.getElementById('themeBtn');
  if (btn) {
    btn.innerHTML = `${iconSvg(ICON[current])} ${LABEL[current]}`;
    btn.setAttribute('aria-pressed', current === 'espresso' ? 'true' : 'false');
    btn.setAttribute('title', LABEL[current]);
  }
}

// Settle the theme first: theme-boot.js has already set the attribute before
// first paint, so this reads it back rather than deciding again — then the
// button and the browser chrome catch up to whatever that was.
applyTheme(document.documentElement.getAttribute('data-theme') || preferredTheme());

const themeBtn = document.getElementById('themeBtn');
if (themeBtn) {
  themeBtn.addEventListener('click', () => {
    applyTheme(current === 'latte' ? 'espresso' : 'latte');
  });
}

/* ---------- Decorative motion ---------- */

// Three pieces of JS, all optional:
//
//   • the hero drifts up and fades a little as the page is scrolled, so the
//     first screen behaves like a title card rather than a sticky block;
//   • the city banks slide at their own rates behind the hero;
//   • on a short window the city sinks until its tallest spire clears the bar.
//
// All of it is skipped under `prefers-reduced-motion`, and every piece guards
// itself, so a page without that block simply does not run it.

function prefersReducedMotion() {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

function startHeroParallax() {
  if (prefersReducedMotion()) return;

  const inner = document.querySelector('.hero-inner');
  if (!inner) return;

  // A page with nothing below the fold has nothing to drift past, and fading
  // the title just to reveal the footer only dims it. The front page keeps its
  // note under the hero, which is what gives the drift somewhere to go.
  if (document.documentElement.scrollHeight - window.innerHeight < window.innerHeight * 0.4) return;

  let queued = false;

  function paint() {
    queued = false;

    const y = window.scrollY;
    const travel = window.innerHeight * 0.9;

    if (y >= travel) {
      inner.style.transform = '';
      inner.style.opacity = '';
      return;
    }

    inner.style.transform = `translate3d(0, ${(y * 0.16).toFixed(1)}px, 0)`;
    inner.style.opacity = String(+(1 - y / travel).toFixed(3));
  }

  function request() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(paint);
  }

  window.addEventListener('scroll', request, { passive: true });
  window.addEventListener('resize', request, { passive: true });
  paint();
}

function startCityParallax() {
  if (prefersReducedMotion()) return;

  const layers = [...document.querySelectorAll('.city-layer')];
  if (!layers.length) return;

  const hero = document.querySelector('.hero');

  // Each bank's share of the page's scroll, read off `data-speed` in the
  // markup. The bridge itself is the fixed subject; the banks settle at their
  // own rates behind it. The near bank takes the most of the scroll — it is the
  // one closest to the arch, and the only bank with the height to spare — so
  // the skyline visibly trails the bridge instead of riding out of the hero
  // with it, while the short banks at the back only ease down. The masks pinned
  // to each bank turn that drift into a skyline settling behind its horizon
  // rather than into buildings lifting off it. `span` clamps the travel to the
  // hero, since below it there is nothing left to move past.
  const speeds = layers.map((el) => Number(el.dataset.speed) || 0);

  let queued = false;

  function paint() {
    queued = false;

    const span = hero ? hero.offsetHeight : window.innerHeight;
    const y = Math.min(window.scrollY, span);

    layers.forEach((el, i) => {
      el.style.transform = `translate3d(0, ${(y * speeds[i]).toFixed(1)}px, 0)`;
    });
  }

  function request() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(paint);
  }

  window.addEventListener('scroll', request, { passive: true });
  window.addEventListener('resize', request, { passive: true });
  paint();
}

// The skyline is drawn tall on purpose, but the drawing is anchored at its deck
// near the bottom of the hero — so on a short window the tallest spire would
// reach past the top of the hero and be cut off by the section. Rather than
// shrink the drawing (which would move the bridge, anchored to the deck) or
// lift it (same problem), the city alone sinks further into its shoreline until
// the top of the tallest spire clears the bar. The mask hides the extra feet,
// exactly as it does when the city drifts on scroll, so nothing floats.
function fitCity() {
  const svg = document.querySelector('.hero-bridge svg');
  const city = document.querySelector('.bridge-city');
  const bar = document.querySelector('.topbar');
  if (!svg || !city || !bar) return;

  const box = svg.getBoundingClientRect();
  const scale = box.width / svg.viewBox.baseVal.width;
  if (!scale) return;

  const apexY = Number(svg.dataset.apex) || 0;
  const apex = box.bottom - (svg.viewBox.baseVal.y + svg.viewBox.baseVal.height - apexY) * scale;
  const room = bar.getBoundingClientRect().bottom + 24;
  const sink = Math.max(0, room - apex) / scale;

  city.style.transform = `translate3d(0, ${sink.toFixed(1)}px, 0)`;
}

fitCity();
window.addEventListener('resize', fitCity, { passive: true });

startHeroParallax();
startCityParallax();

/* ---------- The typed heading ---------- */

// The title writes itself in, line by line: line one in the code face, then
// line two in the display face, with a caret blinking on the line being
// written. The text is already in index.html, so the script only clears it and
// types it back — no script, or reduced motion, leaves the finished heading.

const TITLE_CHAR_MS = 55;      // per character
const TITLE_LINE_GAP_MS = 220; // beat between the two lines

function typeHeroTitle() {
  const lines = [...document.querySelectorAll('.hero-title .typed')];
  if (!lines.length) return;

  const texts = lines.map((el) => el.dataset.text || el.textContent);

  if (prefersReducedMotion()) {
    lines.forEach((el, i) => { el.textContent = texts[i]; });
    return;
  }

  const caret = document.createElement('span');
  caret.className = 'caret';
  caret.setAttribute('aria-hidden', 'true');

  for (const el of lines) el.textContent = '';

  let line = 0;
  let char = 0;

  function step() {
    const el = lines[line];

    // The caret sits right after the characters written so far.
    if (caret.parentNode !== el.parentNode) el.after(caret);

    if (char < texts[line].length) {
      el.textContent = texts[line].slice(0, ++char);
      setTimeout(step, TITLE_CHAR_MS);
      return;
    }

    line += 1;
    char = 0;

    if (line < lines.length) setTimeout(step, TITLE_LINE_GAP_MS);
    else caret.remove();
  }

  step();
}

typeHeroTitle();

/* ---------- Easter eggs ---------- */

// Two of them, both cheap and reversible:
//
//   • double-clicking the heading makes it type itself out a second time;
//   • the console gets a hello in the site's own colours.

const heading = document.querySelector('.hero-title');

if (heading) {
  heading.addEventListener('dblclick', () => {
    if (prefersReducedMotion()) return;
    for (const el of heading.querySelectorAll('.typed')) el.textContent = '';
    typeHeroTitle();
  });
}

try {
  const coffee = 'background:#8a5524;color:#fffaf4;padding:2px 7px;border-radius:3px;font:600 12px ui-monospace,Monaco,monospace';
  console.log('%c hand-built, in Latte and Espresso', coffee);
} catch {
  /* a console that refuses console.log is not worth arguing with */
}
