# Front page

The front door to everything Oliver Wellstead publishes, in three pages: a
hero landing page with a short introduction, the buttons that lead on, and a
note beside a poured latte heart; a **Projects** page with the card grid (the
Balsa Bridge Designer featured first, with a live cut of its solver running in
the card); and an **About** page. It is deliberately a front door, not one project's landing page — the
designer has its own site, and this site mostly points at it.

## Run it

```bash
./start.sh               # serves this folder on :8081, opens the browser
PORT=9000 ./start.sh     # or pick your own port
```

`start.sh` starts a local server for this folder and opens Chrome, falling back
to the system's default browser if Chrome is not installed. It uses port 8081
because the designer's own `start.sh` takes 8080, so both can run at once. Any
static file server will do as well — `npx --yes serve .` or
`python3 -m http.server` — because the page is plain HTML, CSS and a few ES
modules, with no build step and no dependencies.

## Deploy it

This folder is its own GitHub repository, `OliverWellstead/homepage`, and it is
served by the Cloudflare Worker `home` as static assets at
[oliverwellstead.com](https://oliverwellstead.com). The repository root is the
site root, so the pages land at a domain root rather than under `/homepage/`.

- **CLI:** `npx wrangler deploy`, after `npx wrangler login` once.
- `wrangler.jsonc` names the worker (`home`) and points its assets at the repo
  root. `.assetsignore` keeps the repo files (README, tests, config) off the
  public site.

`_headers` (a verbatim copy of the designer's) applies the strict
content-security policy to every route. It only works because the pages have no
inline script, no inline style, no inline `style="…"` attribute and no
third-party origin — `tests/security.test.mjs` fails the check if one creeps
back in; run it with `node --test tests/security.test.mjs` after a page changes.
`home.css` is the whole stylesheet: the coffee palette (the designer's
`coffee.css`, merged in) followed by this page's component rules, which take
every value from that palette. The live demo keeps that rule too: its sticks are
painted by classes, never by style attributes written from JavaScript.

## The note under the hero

The landing page's second block is a note beside an inline-SVG latte: a tilted
milk jug pours a cream stream into a ceramic mug, a heart swells on the crema,
three rings spread out from the pour and two curls of steam drift. The loops
(`milk-pour`, `latte-heart`, `latte-ring`, `steam-rise` in
`home.css`) stop under `prefers-reduced-motion`; the stream, heart and steam
stay drawn, and print hides the drawing but keeps the copy. The reserved text
is the `.mugstory-copy` block in `index.html` — replace or extend it without
touching the drawing, and the grid will hold the layout.

Around that note sits a blueprint elevation of the coffee house: two arches
carried on a slim centre pier, so the latte and the copy each sit in the blank
space of their own bay. The room is `.shop-rooms`, a decorative layer inside
`.mugstory-inner` that repeats the note's own two-column grid — bay, pier, bay —
with the pier in the grid gap. Because it is built from the grid rather than
from fixed SVG coordinates, both arches always spring from the same line and
crown at the same height, and they follow the columns as the copy reflows; the
copy carries a small `padding-inline` so its first line clears the arch's leg.
Only the sheet's border is inline SVG (`.shopframe`, over the palette's own
`--co-grid` paper), drawn in the bridge's `--accent` and `--accent-line`. The
room carries no text, dimension ticks or datum marks; those read as noise
behind the copy. It is decoration, so it is `aria-hidden`, takes no clicks,
drops below 860 px where the columns stack, and print hides it. The mug is
filled with a vertical palette gradient ("high" lip to a caramel belly), so it
is lit porcelain in Latte and a copper-lit cup in Espresso rather than a flat
outline on both.

## Adding a project

Everything a new project needs is in `projects.html`, and a new project uses
the simple template below. The featured card is the one bespoke card: its demo
is its own block of markup and `js/bridge-demo.js`, so leave it alone when you
add a card. Here is the card to copy into the `#projects` list:

```html
<li class="card">
  <div class="card-shot">
    <div class="shot-bar">
      <span class="dot"></span><span class="dot"></span><span class="dot"></span>
      <span class="shot-title">project.oliverwellstead.com</span>
    </div>
    <div class="shot-frame">
      <img class="shot-light" src="assets/project-light.png" width="2880" height="1554" loading="lazy" decoding="async"
           alt="What the project looks like, in the light theme." />
      <img class="shot-dark" src="assets/project-dark.png" width="2880" height="1554" loading="lazy" decoding="async"
           alt="What the project looks like, in the dark theme." />
    </div>
  </div>
  <div class="card-body">
    <ul class="tags">
      <li class="tag is-live"><svg class="ico" aria-hidden="true" focusable="false"><use href="#ico-globe"></use></svg> Live now</li>
      <li class="tag">Web app</li>
    </ul>
    <h3>Project name</h3>
    <p>One or two sentences on what it is and who it is for.</p>
    <ul class="points">
      <li>
        <svg class="ico" aria-hidden="true" focusable="false"><use href="#ico-check"></use></svg>
        <span>The one thing that makes it worth visiting.</span>
      </li>
    </ul>
    <p class="card-cta">
      <a class="btn primary" href="https://project.oliverwellstead.com/" rel="noopener">
        Open it
        <svg class="ico" aria-hidden="true" focusable="false"><use href="#ico-arrow"></use></svg>
      </a>
    </p>
  </div>
</li>
```

1. **Paste the card** into the `#projects` list, after the featured one.
2. **Give it a screenshot in each theme** — `assets/<name>-light.png` and
   `assets/<name>-dark.png`, same crop and same size, so the card never jumps
   when the theme changes. Drop the whole `card-shot` block for a text-only card.
3. **Fill in the copy** — the `tags` chips, the `<h3>` name, the paragraph and
   the `points` list. Every chip, bullet and button is optional inside a card;
   dropping the whole `card-shot` block gives a text-only card.
4. **Point the link at the project** and keep `rel="noopener"` on it.

One primary button per card: a second action (the code, say) is an
`<a class="link-arrow">` with the arrow icon, not another button, so the card has
one thing it is asking the reader to do.

The grid is twelve columns wide and a plain card takes half of it, so a new
card slots in beside the existing ones with no CSS change; only one card
carries `is-featured`, so drop that class when you copy it. A text-only card
can take `is-compact` for a third of a row, beside a card with `is-big` for the
other two thirds, as Obot and ProtectionTrader do beside Cinder and Signal. A
plain card that should be as big as the featured one takes `is-wide` instead:
one full row, the shot at its own 16:10 so no picture is cropped, and the
points three across. Inkdown and Sophos both wear it. Below 900 px every card
stacks to one full row. Leave the dashed
`is-soon` card in place until the grid has enough real projects to fill the row
— it is what makes the empty space read as room rather than as an unfinished
page.

### One constraint on where a card may link

A card may only link to a host the tests have been told about, and only as a
link the reader clicks — marked `rel="noopener"`, never as a `src`. Today that
list is the designer's own site and the git host (`SITE_URLS`, near the top of
`tests/security.test.mjs`). A project on any other domain fails the build until
its host is added there, deliberately: "this page talks to nobody but these" is
only worth saying if something checks it. Add the host, keep `rel="noopener"`
on the link, and the card can ship.

## The live demo

The featured card no longer shows a screenshot. It runs a small, working cut of
the designer itself:

- `js/bridge-data.mjs` is the starter bridge — 16 joints and 29 sticks in
  centimetres, with a pin and a roller support; `createDemoModel()` hands out a
  fresh copy so Reset cannot restore an edited one.
- `js/truss.mjs` is the solver: the direct stiffness method in 2D, linear-elastic
  balsa (E 3.5 GPa, 2.5 mm square sticks), displacements in millimetres and
  member forces in newtons (positive is tension). It has no DOM in it, so it can
  be tested on its own.
- `js/bridge-demo.js` draws the bridge as SVG and handles the card. Three tools
  sit on the drawing: **Select** clicks a joint or stick, drags a joint (the two
  abutments stay fixed) and drags a box to pick several at once; **Add member**
  joins two joints with a new stick; **Add joint** places a new joint on a
  half-centimetre grid. Remove takes the selected sticks out; Undo reverts the
  last edit — a move, a new joint, a new stick or a removal — and Reset restores
  the full truss and the 1 kg load. If an edit leaves a joint free to move, the
  solver reports a mechanism and the panel says so instead of inventing numbers.

  A joint dropped on its own is drawn but left out of the solve until a stick
  connects it to the bridge, so placing one does not turn a working bridge into
  a mechanism. This cut has no joint deletion yet; Undo the placement instead.

The drawing is deliberately a **preview**, not the full designer: it leaves out
self-weight, buckling, glue slip and failure, and says so under the controls.
Its shape is exaggerated so a sub-millimetre sag is visible; the number beside
it is the real one. Tension and compression keep their semantic green and red in
both themes; every other ink comes from the palette, so Espresso needs no second
drawing.

## Screenshots, one per theme

Every project card apart from the featured one carries **two** screenshots and
the theme picks one. A card whose picture is the app's own window — already
dark or light on its own — carries **one** image instead, with no `shot-light`
or `shot-dark` class, because there is no second version to swap in:
`home.css` shows `.shot-light` by default and swaps it for `.shot-dark` once
`<html>` carries `data-theme="espresso"`, which `theme-boot.js` sets before the
first paint. So there is no flash of the wrong shot, and the image you never
see is not fetched until a reader goes and looks at it.

Take both shots in the same window at the same size and crop them the same, or
the card will change height when the theme flips. The featured card uses the same
pair in its right-hand pane — `assets/screenshot-light.png` and
`assets/screenshot-dark.png` — but as a still of the full designer beside the
live miniature, not as the card's own screenshot. That pane is `aria-hidden` and
`pointer-events: none`, so the only thing a reader can edit is the demo on the
left.

## Type

Headings are set in **Space Grotesk** (variable, 300–700), self-hosted as one
file: `assets/fonts/space-grotesk-latin.woff2`, latin subset, 22 KB, loaded by
the `@font-face` at the top of `home.css`. It lives in the repo rather than on a
font CDN because `_headers` allows no third-party origin, and body copy stays in
the system face — so the page reads correctly before the font arrives, on a
machine without it, and in any language outside the latin subset (`font-display:
swap`, so no invisible text while it loads).

The font is licensed under the SIL Open Font License; `assets/fonts/OFL.txt`
beside it is the licence itself, and it has to travel with the font.

## The share card

`assets/og.png` (1200 × 630) is the picture a chat app or a social feed shows
when the site is linked: the hero title in Latte, with the truss drawing and the
featured project's one-line description. All three pages point at it with
`og:image` plus `twitter:card: summary_large_image`, and carry an
`og:image:alt` for readers who cannot see it.

Re-render it if the palette, the type or the hero headline changes — it is a
still of the page, so it should not drift from it. The tag uses a path relative
to the page, which crawlers resolve against the deployed address; if one service
refuses to, swap in the absolute `https://…/assets/og.png` for that domain.

## The mark

`assets/coffee-mug.svg` is both the favicon and the logo in the top bar — the
same file in both places, so the tab and the header can never disagree. It is a
mug because the design system this site wears is called `coffee.css`; the tile
carries the Latte and Espresso colours and flips with the OS preference (a tab
has no access to the reader's saved theme). The favicon is deliberately the one
link on the page that names its own colour: it is a picture, not a styled
element, while every rule in `home.css` takes its colours from the palette at
the top of that file.

## Files

| File | Responsibility |
|---|---|
| `index.html` | The landing page: the hero title card, the buttons that lead on, and the note beside the latte |
| `projects.html` | The project grid, with the featured card first |
| `about.html` | The two About panels |
| `home.css` | Every page's styling: the coffee palette (Latte and Espresso) first, then the component rules all three pages share |
| `assets/fonts/` | The display face (Space Grotesk, one variable woff2) and its licence |
| `js/home.js` | The theme toggle, the motion on the hero and its city, and the skyline parallax |
| `js/bridge-demo.js` | The live demo in the featured card: SVG drawing, the Select/Member/Joint tools, the load control, Remove, Undo and Reset |
| `js/truss.mjs` | The 2D direct-stiffness truss solver behind the demo — no DOM, no colours |
| `js/bridge-data.mjs` | The starter bridge's joints and sticks, and its support conditions |
| `js/theme-boot.js` | Resolves the theme before first paint, so there is no flash |
| `start.sh` | Local server for this folder, on its own port, plus the browser |
| `_headers` | Cloudflare Pages security headers for every route |
| `LICENSE` | The MIT licence the site is published under, linked from the About page |
| `assets/` | The coffee-mug mark, the share card (`og.png`), the single shots for the Inkdown, Sophos, Chalk, Cinder, DraftCAD and Signal cards, and screenshot pairs for project cards (the featured card's old `screenshot-light/dark.png` pair is no longer used) |

## Theme

`js/home.js` mirrors the designer's three steps — read the saved choice (falling
back to the OS preference), write `data-theme` on `<html>`, and repaint the
`<meta name="theme-color">` tags — using the same `balsa-bridge-theme` storage
key, so a visitor who picks Espresso on one site finds it on the other. Keep the
key and the theme names in step with the designer's `js/theme.js` if either
changes.
