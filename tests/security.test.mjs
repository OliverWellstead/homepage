// Security tests for the front page.
//
// The site is three static pages on a shared host: there is no server of ours to
// authenticate against, no database and no accounts. The risks a static host
// will NOT cover for us are the ones asserted here:
//
//   1. headers. Cloudflare serves the files but adds no content-security policy,
//      no frame protection and no referrer policy. `_headers` supplies them, and
//      these tests keep that file (and the markup it depends on) honest.
//   2. the policy has to stay strict to be worth anything. A single inline
//      <script> or style="…" attribute forces an 'unsafe-inline' escape hatch,
//      so the inline-authoring ban is asserted too.
//   3. every reference has to resolve inside this folder, because the folder is
//      deployed on its own, at a domain root, with nothing beside it.
//
// Run with: node --test tests/security.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

const ROOT = new URL('..', import.meta.url);
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8');

const PAGES = ['index.html', 'about.html', 'projects.html'];

// Every first-party file that ships and may carry code or a reference.
const SOURCE = [
  'home.css',
  'js/home.js', 'js/theme-boot.js', 'js/bridge-demo.js',
  'js/bridge-data.mjs', 'js/truss.mjs',
];

// The hosts the pages may point at. Clicking a link is not a fetch, so
// `default-src 'none'` has nothing to say about these — but each one has to
// announce itself with rel="noopener", and nothing else may leave the site.
const SITE_URLS = [
  'https://bridges.oliverwellstead.com',   // the designer this page indexes
  'https://signal.oliverwellstead.com',    // Signal, the live Wi-Fi atlas
  'https://draftcad.pages.dev',            // the DraftCAD browser demo
  'https://github.com/oliverwellstead',    // its source, and the profile
  'https://github.com/OliverWellstead',    // the project repos
];
const isSiteUrl = (ref) => SITE_URLS.some((u) => ref.startsWith(u));
const isOutboundLink = (tag, attrs, ref) =>
  tag === 'a' && isSiteUrl(ref) && /\brel="noopener"/.test(attrs);

/** Every `src`/`href` in a page, paired with the tag that carries it. */
function refsIn(src) {
  const out = [];
  for (const tag of src.matchAll(/<([a-z][a-z0-9-]*)\b([^>]*)>/gi)) {
    for (const attr of tag[2].matchAll(/\b(?:src|href)="([^"]+)"/g)) {
      out.push({ tag: tag[1].toLowerCase(), attrs: tag[2], ref: attr[1] });
    }
  }
  return out;
}

/** The header block Cloudflare Pages applies to every route. */
function edgeHeaders() {
  const lines = read('_headers').split('\n');
  const start = lines.findIndex((l) => l.trim() === '/*');
  assert.notEqual(start, -1, '_headers must have a `/*` block so every route is covered');
  const headers = {};
  for (let i = start + 1; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim()) continue;            // blank lines are ignored by the parser
    if (!line.startsWith('  ')) break;     // a comment or the next path block starts
    const m = /^\s+([A-Za-z-]+):\s*(.+)$/.exec(line);
    if (m) headers[m[1]] = m[2].trim();
  }
  return headers;
}

test('the edge serves a real content-security policy', () => {
  const csp = edgeHeaders()['Content-Security-Policy'];
  assert.ok(csp, 'no Content-Security-Policy in _headers');
  assert.match(csp, /default-src 'none'/);
  assert.match(csp, /script-src 'self'/);
  assert.match(csp, /style-src 'self'/);
  assert.match(csp, /img-src 'self' data:/);
  assert.match(csp, /connect-src 'none'/);
  assert.match(csp, /base-uri 'none'/);
  assert.match(csp, /form-action 'none'/);
  assert.match(csp, /object-src 'none'/);
  assert.match(csp, /frame-ancestors 'none'/);
  assert.ok(!/unsafe-inline|unsafe-eval/.test(csp), `the policy has an escape hatch: ${csp}`);
});

test('the other headers a static host will not add are present', () => {
  const h = edgeHeaders();
  assert.equal(h['X-Content-Type-Options'], 'nosniff');
  assert.equal(h['X-Frame-Options'], 'DENY');
  assert.equal(h['Referrer-Policy'], 'no-referrer');
  assert.match(h['Strict-Transport-Security'] || '', /max-age=\d{6,}/);
  assert.match(h['Permissions-Policy'] || '', /geolocation=\(\)/);
  assert.match(h['Permissions-Policy'] || '', /camera=\(\)/);
  assert.match(h['Permissions-Policy'] || '', /microphone=\(\)/);
  assert.equal(h['Cross-Origin-Opener-Policy'], 'same-origin');
  assert.equal(h['Cross-Origin-Resource-Policy'], 'same-origin');
});

test('no inline scripts or styles — the strict policy depends on it', () => {
  for (const page of PAGES) {
    assert.ok(existsSync(new URL(page, ROOT)), `${page} is missing`);
    const src = read(page).replace(/<!--[\s\S]*?-->/g, '');
    const scripts = [...src.matchAll(/<script\b([^>]*)>/gi)];
    assert.ok(scripts.length > 0, `${page} loads no scripts?`);
    for (const [tag, attrs] of scripts) {
      assert.match(attrs, /\bsrc=/, `${page} has an inline <script> (${tag.trim()}) — move it to a file`);
    }
    assert.ok(!/<style\b/i.test(src), `${page} has an inline <style> block — move it to a stylesheet`);
    assert.equal([...src.matchAll(/\sstyle\s*=/gi)].length, 0,
      `${page} has an inline style attribute — use a class (and a theme token)`);
    assert.equal([...src.matchAll(/\son[a-z]+\s*=/gi)].length, 0, `${page} has an inline event handler`);
  }
  // The same ban inside generated markup: a style built in JS would also force
  // 'unsafe-inline'.
  for (const file of SOURCE.filter((f) => f.endsWith('.js') || f.endsWith('.mjs') || f.endsWith('.css'))) {
    assert.ok(!/\bstyle\s*=\s*["'`]/i.test(read(file)), `${file} builds an inline style attribute`);
  }
});

test('nothing dangerous is reachable from the shipped code', () => {
  const banned = [
    [/\beval\s*\(/, 'eval()'],
    [/new\s+Function\s*\(/, 'new Function()'],
    [/document\.write\s*\(/, 'document.write()'],
    [/insertAdjacentHTML\s*\(/, 'insertAdjacentHTML()'],
    [/javascript:/i, 'a javascript: URL'],
    [/\bsrcdoc\b/, 'an iframe srcdoc'],
    [/document\.domain/, 'document.domain'],
  ];
  for (const file of SOURCE) {
    const src = read(file);
    for (const [re, what] of banned) assert.ok(!re.test(src), `${file} uses ${what}`);
  }
});

test('the pages talk to nobody: no third-party origins anywhere', () => {
  for (const file of [...PAGES, ...SOURCE]) {
    for (const m of read(file).matchAll(/https?:\/\/[^\s"'`)<>]+/g)) {
      const url = m[0];
      // The only allowed absolute URLs are the SVG namespace (an XML
      // identifier, not a fetch) and the hosts in SITE_URLS above.
      const ok = url.startsWith('http://www.w3.org/') || isSiteUrl(url);
      assert.ok(ok, `${file} references ${url}`);
    }
  }
  for (const page of PAGES) {
    for (const { tag, attrs, ref } of refsIn(read(page))) {
      if (isOutboundLink(tag, attrs, ref)) continue;   // a link the reader clicks
      assert.ok(!/^https?:|^\/\//.test(ref), `${page} loads ${ref} from another origin`);
    }
  }
});

test('every local reference resolves — no 404s and no remote fetch', () => {
  for (const page of PAGES) {
    const refs = refsIn(read(page));
    assert.ok(refs.length > 3, `${page} references almost nothing?`);
    for (const { tag, attrs, ref } of refs) {
      if (isOutboundLink(tag, attrs, ref)) continue;
      if (ref.startsWith('#') || ref.startsWith('data:')) continue;
      assert.ok(!/^[a-z]+:/i.test(ref), `${page} loads ${ref} from another origin`);
      const file = ref.split('#')[0];
      assert.ok(existsSync(new URL(file, ROOT)), `${page} references ${file}, which does not exist`);
    }
  }
  // CSS may only reach for its own files, an embedded data: URI, or an SVG
  // paint server in the same document (`url(#mug-ceramic)`) — anything else
  // would be refused by img-src at the edge.
  for (const sheet of ['home.css']) {
    for (const m of read(sheet).matchAll(/url\((?:'|")?([^'")]+)/g)) {
      const target = m[1].trim();
      assert.ok(target.startsWith('data:') || target.startsWith('#') ||
        (existsSync(new URL(target, ROOT)) && /^[\w./-]+\.(svg|png|jpg|jpeg|woff2?|ico)$/.test(target)),
        `${sheet} loads ${target}, which the content-security policy would refuse`);
    }
  }
});

test('a share identity and a real favicon are in place', () => {
  for (const page of PAGES) {
    const src = read(page);
    const icon = /<link rel="icon" href="(assets\/[^"]+\.svg)"/.exec(src);
    assert.ok(icon, `${page} has no favicon`);
    assert.ok(existsSync(new URL(icon[1], ROOT)), `${page} points at ${icon[1]}, which does not exist`);
    assert.match(src, /name="theme-color"/, `${page} has no theme-color`);
    assert.match(src, /name="description"/, `${page} has no description`);
    assert.match(src, /property="og:image"/, `${page} has no share card`);
  }
});
