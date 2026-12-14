// bridge-demo.js — the live miniature in the featured project card.
//
// It draws the starter bridge from js/bridge-data.mjs as an SVG, solves it with
// js/truss.mjs whenever something changes, and paints each stick by the force
// it carries. Three tools let a reader reshape the model:
//
//   Select      click to pick a joint or stick, drag a joint to move it, or
//               drag across the drawing to box several at once
//   Add member  click one joint, then another, to join them with a new stick
//   Add joint   click anywhere on the drawing to place a new joint
//
// Remove takes the selected sticks out; Undo reverts any edit and Reset returns
// the whole model and the load to the start. Everything here is presentation
// and events — the physics lives in the solver, and the geometry lives in the
// data file, so neither needs the DOM.
//
// The drawing is deliberately not a screenshot: it uses the palette tokens (and
// the two engineering data colours, green for tension and red for compression),
// so it is the same drawing in Latte and Espresso, just in that theme's inks.

import { solveTruss } from './truss.mjs';
import {
  createDemoModel,
  DEMO_SUPPORTS,
  DEMO_LOAD_NODE,
  DEMO_SPAN,
  GRAVITY,
} from './bridge-data.mjs';

const NS = 'http://www.w3.org/2000/svg';

// The drawing frame, in SVG user units. The model is centimetres with y up;
// the deck's first joint sits at (60, 320) and the span is 680 units wide.
const DECK_X = 60;
const DECK_Y = 320;
const SPAN_PX = 680;
const SPAN_X = SPAN_PX / DEMO_SPAN; // px per cm, horizontally
const SPAN_Y = SPAN_X;             // same scale on both axes
const EXAGGERATE = 14;             // the deflected shape is drawn larger than life
const MAX_SHIFT = 24;              // ...but no joint may travel further than this

// Editing lives on a half-centimetre grid, inside the part of the gorge that
// has an abutment or open air above the water. These are model coordinates.
const SNAP = 0.5;
const MIN_X = 2;
const MAX_X = 46;
const MIN_Y = 3;
const MAX_Y = 20;

const SUPPORT_NODES = new Set(DEMO_SUPPORTS.map((support) => support.node));
const TOOL_KEYS = ['select', 'member', 'joint'];

const TOOL_ANNOUNCEMENT = {
  select: 'Select tool. Drag a joint to move it, or drag a box to select several.',
  member: 'Add member tool. Choose two joints to join them with a stick.',
  joint: 'Add joint tool. Click the drawing to place a joint.',
};

const TOOL_HELP = {
  select:
    'Use the arrow keys to move between sticks and Enter to pick one. Delete removes selected sticks. Drag a joint to move it, or drag the background to box several.',
  member:
    'Use the arrow keys to move between joints and Enter to choose the two ends of a new stick.',
  joint:
    'Choose Add joint, then use a pointer to place a joint on the drawing. It can be joined to the bridge with Add member.',
};

const root = document.querySelector('[data-bridge-demo]');

if (root) start(root);

function start(demo) {
  const svg = demo.querySelector('.demo-svg');
  const layers = {
    road: demo.querySelector('[data-layer="road"]'),
    members: demo.querySelector('[data-layer="members"]'),
    joints: demo.querySelector('[data-layer="joints"]'),
    load: demo.querySelector('[data-layer="load"]'),
    hits: demo.querySelector('[data-layer="hits"]'),
    overlay: demo.querySelector('[data-layer="overlay"]'),
  };
  const toolButtons = [...demo.querySelectorAll('[data-tool]')];
  const liveEl = demo.querySelector('[data-live]');
  const keysEl = document.getElementById('demo-keys');

  const model = createDemoModel();
  const deckY = model.nodes[0].y;
  const removed = new Set();
  const history = [];
  const selection = { joints: new Set(), members: new Set() };

  let tool = 'select';
  let loadKg = 1;
  let state = null;
  let disp = model.nodes.map(() => ({ x: 0, y: 0 }));
  let pendingMember = null; // the first joint of a member being drawn
  let drag = null;          // a joint being moved, or a selection box
  let pointer = null;       // last pointer position, in SVG user units
  let hoveredJoint = null;
  let keyboardIndex = 0;

  const el = (tag, attrs) => {
    const node = document.createElementNS(NS, tag);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
    return node;
  };

  const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
  const snap = (value) => Math.round(value / SNAP) * SNAP;

  /** A size in screen pixels, converted to the drawing's user units. */
  function screenSize(px) {
    return px / Math.abs(svg.getScreenCTM()?.a || 1);
  }

  /** Screen point for a joint, including its (exaggerated) displacement. */
  function point(index, moves) {
    const node = model.nodes[index];
    const move = moves[index] || { x: 0, y: 0 };
    let dx = (move.x / 10) * SPAN_X * EXAGGERATE;
    let dy = (move.y / 10) * SPAN_Y * EXAGGERATE;
    const size = Math.hypot(dx, dy);
    if (size > MAX_SHIFT) {
      dx *= MAX_SHIFT / size;
      dy *= MAX_SHIFT / size;
    }
    return {
      x: DECK_X + (node.x - model.nodes[0].x) * SPAN_X + dx,
      y: DECK_Y - (node.y - deckY) * SPAN_Y - dy,
    };
  }

  /** The pointer's position in the SVG's own coordinates. */
  function toSvg(event) {
    const pt = svg.createSVGPoint();
    pt.x = event.clientX;
    pt.y = event.clientY;
    const matrix = svg.getScreenCTM();
    return matrix ? pt.matrixTransform(matrix.inverse()) : { x: DECK_X, y: DECK_Y };
  }

  /** From SVG user units back to the model's centimetres. */
  function toModel(p) {
    const origin = model.nodes[0];
    return {
      x: origin.x + (p.x - DECK_X) / SPAN_X,
      y: deckY - (p.y - DECK_Y) / SPAN_Y,
    };
  }

  function toDrawing(p) {
    return {
      x: DECK_X + (p.x - model.nodes[0].x) * SPAN_X,
      y: DECK_Y - (p.y - deckY) * SPAN_Y,
    };
  }

  function snappedModel(p) {
    return {
      x: clamp(snap(p.x), MIN_X, MAX_X),
      y: clamp(snap(p.y), MIN_Y, MAX_Y),
    };
  }

  /** The nearest joint to a point on the drawing, or null. */
  function jointAt(p, radiusPx = 14) {
    const matrix = svg.getScreenCTM();
    const scale = Math.abs(matrix?.a || 1);
    const radius = radiusPx / scale;
    let nearest = null;
    model.nodes.forEach((node, index) => {
      const q = point(index, disp);
      const distance = Math.hypot(q.x - p.x, q.y - p.y);
      if (distance <= radius && (!nearest || distance < nearest.distance)) {
        nearest = { index, distance };
      }
    });
    return nearest?.index ?? null;
  }

  /** The nearest existing joint to a model position, within a model distance. */
  function nodeNear(p, exclude = -1, tolerance = 0.6) {
    let nearest = null;
    model.nodes.forEach((node, index) => {
      if (index === exclude) return;
      const distance = Math.hypot(node.x - p.x, node.y - p.y);
      if (distance <= tolerance && (!nearest || distance < nearest.distance)) {
        nearest = { index, distance };
      }
    });
    return nearest?.index ?? null;
  }

  const activeMembers = () =>
    model.members
      .map((member, index) => ({ ...member, index }))
      .filter((member) => !removed.has(member.index));

  function snapshot() {
    return {
      nodes: model.nodes.map((node) => ({ ...node })),
      members: model.members.map((member) => ({ ...member })),
      removed: [...removed],
    };
  }

  function restore(snap) {
    model.nodes = snap.nodes.map((node) => ({ ...node }));
    model.members = snap.members.map((member) => ({ ...member }));
    removed.clear();
    for (const index of snap.removed) removed.add(index);
    pendingMember = null;
    selection.joints.clear();
    selection.members.clear();
  }

  /**
   * The joints worth solving: every connected group that touches an abutment
   * or the test load. A new joint — or a new stick not yet built into the
   * bridge — is drawn, but it cannot turn the real bridge into a mechanism
   * before it is connected to it.
   */
  function keptNodes(members) {
    const adjacent = new Map(model.nodes.map((_, index) => [index, []]));
    for (const member of members) {
      if (!adjacent.has(member.a) || !adjacent.has(member.b)) continue;
      adjacent.get(member.a).push(member.b);
      adjacent.get(member.b).push(member.a);
    }

    const anchors = new Set([DEMO_LOAD_NODE, ...SUPPORT_NODES]);
    const seen = new Set();
    const kept = new Set();

    for (let index = 0; index < model.nodes.length; index++) {
      if (seen.has(index)) continue;
      const group = [];
      const stack = [index];
      seen.add(index);
      while (stack.length) {
        const node = stack.pop();
        group.push(node);
        for (const next of adjacent.get(node) || []) {
          if (seen.has(next)) continue;
          seen.add(next);
          stack.push(next);
        }
      }
      if (group.some((node) => anchors.has(node))) {
        for (const node of group) kept.add(node);
      }
    }

    return kept;
  }

  function solveCurrent() {
    const members = activeMembers();
    const kept = keptNodes(members);
    const order = [...kept].sort((a, b) => a - b);
    const local = new Map(order.map((index, position) => [index, position]));
    const solved = members.filter((member) => local.has(member.a) && local.has(member.b));

    const result = solveTruss({
      nodes: order.map((index) => model.nodes[index]),
      members: solved.map((member) => ({
        a: local.get(member.a),
        b: local.get(member.b),
      })),
      supports: DEMO_SUPPORTS.map((support) => ({
        ...support,
        node: local.get(support.node),
      })),
      loads: [{
        node: local.get(DEMO_LOAD_NODE),
        fy: -loadKg * GRAVITY,
      }],
    });

    if (!result.ok) {
      return {
        ok: false,
        members,
        forces: new Map(),
        disp: model.nodes.map(() => ({ x: 0, y: 0 })),
      };
    }

    const moves = model.nodes.map(() => ({ x: 0, y: 0 }));
    order.forEach((index, position) => {
      moves[index] = result.disp[position];
    });

    const forces = new Map();
    solved.forEach((member, position) => {
      forces.set(member.index, result.forces[position]);
    });

    return { ok: true, members, forces, disp: moves };
  }

  /** Solve, then rebuild the drawing. Cheap enough to run on every input. */
  function render() {
    const solved = solveCurrent();
    const members = solved.members;
    const forces = solved.forces;
    const stable = solved.ok;
    disp = solved.disp;

    const forceValues = [...forces.values()];
    const forceSize = Math.max(0, ...forceValues.map(Math.abs));

    for (const layer of Object.values(layers)) layer.replaceChildren();

    // A deflected bridge is supported by sticks, not by the road board; the
    // board is scenery that follows the same bottom chord so it never floats.
    // The tolerance lets a deck joint be dragged a little and still carry the
    // board with it, without a top-chord joint being mistaken for the deck.
    const deck = model.nodes
      .map((node, index) => ({ node, index }))
      .filter(({ node }) => Math.abs(node.y - deckY) < 1.5)
      .sort((a, b) => a.node.x - b.node.x);
    if (deck.length > 1) {
      const d = deck
        .map(({ index }, i) => {
          const p = point(index, disp);
          return `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
        })
        .join('');
      layers.road.append(el('path', { class: 'demo-road', d, 'vector-effect': 'non-scaling-stroke' }));
    }

    // A stick or joint can disappear through Undo; keep the selection honest.
    for (const index of [...selection.joints]) {
      if (!model.nodes[index]) selection.joints.delete(index);
    }
    for (const index of [...selection.members]) {
      if (!model.members[index] || removed.has(index)) selection.members.delete(index);
    }
    if (pendingMember !== null && !model.nodes[pendingMember]) pendingMember = null;

    hoveredJoint = null;
    svg.classList.remove('is-over-joint');

    // One visible stick and one fat invisible twin for a forgiving hit area.
    for (const member of members) {
      const a = point(member.a, disp);
      const b = point(member.b, disp);
      const force = forces.get(member.index) || 0;
      const kgf = force / GRAVITY;
      const tension = force > 0.02;
      const compression = force < -0.02;
      const kind = tension ? 'tension' : compression ? 'compression' : 'idle';
      const width = stable
        ? 3 + 3.4 * (forceSize ? Math.abs(force) / forceSize : 0)
        : 3.4;

      const label = stable
        ? kind === 'idle'
          ? `Stick ${member.index + 1}: unloaded.`
          : `Stick ${member.index + 1}: ${Math.abs(kgf).toFixed(2)} kgf in ${kind}.`
        : `Stick ${member.index + 1}: the truss is unstable.`;

      const classes = ['demo-member', `is-${kind}`];
      if (selection.members.has(member.index)) classes.push('is-picked');

      const line = el('line', {
        class: classes.join(' '),
        x1: a.x.toFixed(1), y1: a.y.toFixed(1),
        x2: b.x.toFixed(1), y2: b.y.toFixed(1),
        'stroke-width': width.toFixed(2),
        'stroke-linecap': 'round',
        'vector-effect': 'non-scaling-stroke',
        'aria-hidden': 'true',
        'data-label': label,
        'data-i': member.index,
      });

      const hit = el('line', {
        class: 'demo-hit',
        x1: a.x.toFixed(1), y1: a.y.toFixed(1),
        x2: b.x.toFixed(1), y2: b.y.toFixed(1),
        'stroke-width': '18',
        'stroke-linecap': 'round',
        'pointer-events': 'stroke',
        'vector-effect': 'non-scaling-stroke',
        'aria-hidden': 'true',
        'data-member': member.index,
      });
      hit.addEventListener('pointerenter', () => line.classList.add('is-hot'));
      hit.addEventListener('pointerleave', () => line.classList.remove('is-hot'));

      layers.members.append(line);
      layers.hits.append(hit);
    }

    // Every joint is drawn, including one that is not part of a stick yet.
    // The radius is kept constant on screen: a 3 px dot in a 1440 px card
    // would otherwise shrink to a speck on a phone, just where it needs to be
    // touched.
    const jointRadius = screenSize(3.4).toFixed(2);
    model.nodes.forEach((_, index) => {
      const p = point(index, disp);
      const classes = ['demo-joint'];
      if (selection.joints.has(index)) classes.push('is-picked');
      layers.joints.append(el('circle', {
        class: classes.join(' '),
        cx: p.x.toFixed(1), cy: p.y.toFixed(1), r: jointRadius,
        'aria-hidden': 'true',
        'data-joint': index,
      }));
    });

    // The weight hangs from the load joint, so it moves with the deck.
    const load = point(DEMO_LOAD_NODE, disp);
    const plateY = load.y + 18;
    layers.load.append(el('path', {
      class: 'demo-sling',
      d: `M${load.x - 10} ${load.y}V${plateY}M${load.x + 10} ${load.y}V${plateY}`,
      'vector-effect': 'non-scaling-stroke',
      'aria-hidden': 'true',
    }));
    layers.load.append(el('rect', {
      class: 'demo-load-plate',
      x: load.x - 24, y: plateY,
      width: '48', height: '18', rx: '3',
      'aria-hidden': 'true',
    }));
    const loadText = el('text', {
      class: 'demo-load-text',
      x: load.x.toFixed(1), y: (plateY + 12.6).toFixed(1),
      'text-anchor': 'middle',
      'aria-hidden': 'true',
    });
    loadText.textContent = `${loadKg.toFixed(1)} kg`;
    layers.load.append(loadText);

    let pull = 0;
    let push = 0;
    for (const member of members) {
      const force = forces.get(member.index) || 0;
      pull = Math.max(pull, force);
      push = Math.min(push, force);
    }
    const tension = stable ? pull / GRAVITY : null;
    const compression = stable ? -push / GRAVITY : null;
    const sag = stable ? Math.abs(disp[DEMO_LOAD_NODE].y) : null;

    state = { stable, tension, compression, sag };
    demo.dataset.state = stable ? 'stable' : 'mechanism';

    paintSelection();
    drawOverlay();
  }

  function summary() {
    if (!state?.stable) {
      return 'No stable answer: the truss is a mechanism. Add a stick to brace it, or undo.';
    }
    return `Stable. Largest pull ${state.tension.toFixed(2)} kgf, largest push ${state.compression.toFixed(2)} kgf, sag ${state.sag.toFixed(2)} millimetres.`;
  }

  function announce(lead) {
    if (!liveEl) return;
    liveEl.textContent = `${lead} ${summary()}`.trim();
  }

  function memberLabel(index) {
    return layers.members.querySelector(`[data-i="${index}"]`)?.dataset.label || '';
  }

  function announceMember(index) {
    const label = memberLabel(index);
    if (label && liveEl) liveEl.textContent = `${label} Press Delete to take it out.`;
  }

  function announceJoint(index) {
    if (!liveEl) return;
    const fixed = SUPPORT_NODES.has(index)
      ? 'It is an abutment and stays fixed.'
      : 'Drag it to move it, or join it with Add member.';
    liveEl.textContent = `Joint ${index + 1} selected. ${fixed}`;
  }

  function clearSelection() {
    selection.joints.clear();
    selection.members.clear();
  }

  function selectJoint(index, additive = false) {
    if (!additive) clearSelection();
    if (additive && selection.joints.has(index)) selection.joints.delete(index);
    else selection.joints.add(index);
    paintSelection();
  }

  function selectMember(index, additive = false) {
    if (!additive) clearSelection();
    if (additive && selection.members.has(index)) selection.members.delete(index);
    else selection.members.add(index);
    paintSelection();
  }

  /** The drawing is one keyboard control; this marks what is selected. */
  function paintSelection() {
    for (const joint of layers.joints.children) {
      joint.classList.toggle('is-picked', selection.joints.has(Number(joint.dataset.joint)));
    }
    for (const stick of layers.members.children) {
      stick.classList.toggle('is-picked', selection.members.has(Number(stick.dataset.i)));
    }
  }

  /** Ghost drawings: a box being dragged, the next stick, or a new joint. */
  function drawOverlay() {
    layers.overlay.replaceChildren();

    if (drag?.kind === 'marquee') {
      const x = Math.min(drag.start.x, drag.current.x);
      const y = Math.min(drag.start.y, drag.current.y);
      const width = Math.abs(drag.current.x - drag.start.x);
      const height = Math.abs(drag.current.y - drag.start.y);
      layers.overlay.append(el('rect', {
        class: 'demo-marquee',
        x: x.toFixed(1), y: y.toFixed(1),
        width: width.toFixed(1), height: height.toFixed(1),
        'aria-hidden': 'true',
      }));
    }

    if (pendingMember !== null && pointer) {
      const a = point(pendingMember, disp);
      const target = jointAt(pointer);
      const b = target !== null && target !== pendingMember ? point(target, disp) : pointer;
      layers.overlay.append(el('line', {
        class: 'demo-ghost-line',
        x1: a.x.toFixed(1), y1: a.y.toFixed(1),
        x2: b.x.toFixed(1), y2: b.y.toFixed(1),
        'aria-hidden': 'true',
      }));
      layers.overlay.append(el('circle', {
        class: 'demo-ghost-joint',
        cx: b.x.toFixed(1), cy: b.y.toFixed(1),
        r: screenSize(target !== null ? 5 : 4).toFixed(2),
        'aria-hidden': 'true',
      }));
    }

    if (tool === 'joint' && pointer && !drag) {
      const spot = snappedModel(toModel(pointer));
      if (nodeNear(spot) === null) {
        const p = toDrawing(spot);
        layers.overlay.append(el('circle', {
          class: 'demo-ghost-joint',
          cx: p.x.toFixed(1), cy: p.y.toFixed(1), r: screenSize(4.5).toFixed(2),
          'aria-hidden': 'true',
        }));
      }
    }
  }

  function clearJointHover() {
    if (hoveredJoint !== null) {
      layers.joints.querySelector(`[data-joint="${hoveredJoint}"]`)?.classList.remove('is-hot');
      hoveredJoint = null;
    }
    svg.classList.remove('is-over-joint');
  }

  function updateJointHover(p) {
    if (tool === 'joint') {
      clearJointHover();
      return;
    }

    const next = jointAt(p);
    if (next === hoveredJoint) return;
    if (hoveredJoint !== null) {
      layers.joints.querySelector(`[data-joint="${hoveredJoint}"]`)?.classList.remove('is-hot');
    }
    hoveredJoint = next;
    if (next !== null) {
      layers.joints.querySelector(`[data-joint="${next}"]`)?.classList.add('is-hot');
    }
    svg.classList.toggle('is-over-joint', next !== null && tool === 'select');
  }

  function addJoint(spot) {
    history.push(snapshot());
    const index = model.nodes.length;
    model.nodes.push({ x: spot.x, y: spot.y });
    clearSelection();
    selection.joints.add(index);
    pendingMember = null;
    render();
    announce('Joint added. Pick Add member to connect it.');
  }

  function pickJointForMember(index) {
    keyboardIndex = index;
    if (pendingMember === null) {
      selectJoint(index);
      pendingMember = index;
      drawOverlay();
      announce(`Joint ${index + 1} chosen. Choose the other end.`);
      return;
    }
    if (pendingMember === index) {
      pendingMember = null;
      drawOverlay();
      announce('New member cancelled.');
      return;
    }
    addMember(pendingMember, index);
  }

  function addMember(a, b) {
    const first = model.nodes[a];
    const second = model.nodes[b];
    if (!first || !second) return;

    const sameEnds = (member) =>
      (member.a === a && member.b === b) || (member.a === b && member.b === a);
    const existing = model.members.findIndex((member, index) => !removed.has(index) && sameEnds(member));

    if (Math.hypot(first.x - second.x, first.y - second.y) < 0.01) {
      pendingMember = null;
      drawOverlay();
      announce('A stick needs two different joints.');
      return;
    }

    if (existing >= 0) {
      pendingMember = null;
      selectMember(existing);
      drawOverlay();
      announce('Those joints are already joined.');
      return;
    }

    history.push(snapshot());
    const restored = model.members.findIndex((member, index) => removed.has(index) && sameEnds(member));
    let index;
    if (restored >= 0) {
      removed.delete(restored);
      index = restored;
    } else {
      index = model.members.length;
      model.members.push({ a, b });
    }

    pendingMember = null;
    selectMember(index);
    render();
    announce('Stick added.');
  }

  function removeSelectedMembers() {
    const indices = [...selection.members].filter(
      (index) => model.members[index] && !removed.has(index),
    );
    if (!indices.length) return false;

    history.push(snapshot());
    for (const index of indices) removed.add(index);
    selection.members.clear();
    render();
    announce(indices.length === 1 ? 'Stick removed.' : 'Sticks removed.');
    return true;
  }

  /** Ctrl/Cmd+Z, since the card no longer carries an Undo button. */
  function undoLast() {
    const previous = history.pop();
    if (!previous) return;
    restore(previous);
    render();
    announce('Edit undone.');
  }

  /** Everything whose joints both fall inside the dragged box. */
  function selectInBox(box, additive) {
    const left = Math.min(box.start.x, box.current.x);
    const right = Math.max(box.start.x, box.current.x);
    const top = Math.min(box.start.y, box.current.y);
    const bottom = Math.max(box.start.y, box.current.y);
    const inside = (p) => p.x >= left && p.x <= right && p.y >= top && p.y <= bottom;

    if (!additive) clearSelection();

    let joints = 0;
    model.nodes.forEach((_, index) => {
      if (!inside(point(index, disp))) return;
      selection.joints.add(index);
      joints++;
    });

    let members = 0;
    for (const member of activeMembers()) {
      if (!inside(point(member.a, disp)) || !inside(point(member.b, disp))) continue;
      selection.members.add(member.index);
      members++;
    }

    paintSelection();
    if (!liveEl) return;
    if (!joints && !members) liveEl.textContent = 'Nothing selected.';
    else {
      liveEl.textContent = `Selected ${joints} ${joints === 1 ? 'joint' : 'joints'} and ${members} ${members === 1 ? 'stick' : 'sticks'}.`;
    }
  }

  function setTool(next, speak = true) {
    if (!TOOL_KEYS.includes(next)) return;
    tool = next;
    pendingMember = null;
    pointer = null;
    clearJointHover();
    if (tool === 'member') {
      if (!model.nodes[keyboardIndex]) keyboardIndex = 0;
    } else {
      const sticks = activeMembers().map((member) => member.index);
      if (!sticks.includes(keyboardIndex)) keyboardIndex = sticks[0] ?? 0;
    }
    for (const button of toolButtons) {
      const active = button.dataset.tool === tool;
      if (active) button.setAttribute('aria-pressed', 'true');
      else button.setAttribute('aria-pressed', 'false');
    }
    svg.dataset.tool = tool;
    demo.dataset.tool = tool;
    if (keysEl) keysEl.textContent = TOOL_HELP[tool];
    drawOverlay();
    if (speak) announce(TOOL_ANNOUNCEMENT[tool]);
  }

  function onPointerDown(event) {
    if (event.button !== 0) return;
    const p = toSvg(event);
    pointer = p;
    const target = event.target instanceof Element ? event.target : null;
    const memberEl = target?.closest('[data-member]');
    const member = memberEl ? Number(memberEl.dataset.member) : null;
    const joint = jointAt(p);
    const additive = event.shiftKey;

    svg.focus({ preventScroll: true });
    event.preventDefault();

    if (tool === 'select') {
      if (joint !== null) {
        keyboardIndex = joint;
        selectJoint(joint, additive);
        if (SUPPORT_NODES.has(joint)) {
          announceJoint(joint);
          return;
        }
        drag = {
          kind: 'joint',
          index: joint,
          before: snapshot(),
          moved: false,
          blocked: false,
          pointerId: event.pointerId,
        };
        svg.setPointerCapture(event.pointerId);
        demo.classList.add('is-dragging');
        return;
      }

      if (member !== null && !Number.isNaN(member)) {
        keyboardIndex = member;
        selectMember(member, additive);
        announceMember(member);
        return;
      }

      if (!additive) clearSelection();
      drag = {
        kind: 'marquee',
        start: p,
        current: p,
        additive,
        pointerId: event.pointerId,
      };
      svg.setPointerCapture(event.pointerId);
      drawOverlay();
      return;
    }

    if (tool === 'member') {
      if (joint !== null) {
        pickJointForMember(joint);
        return;
      }
      announce('Choose one of the joints to start a new stick.');
      return;
    }

    const spot = snappedModel(toModel(p));
    const near = nodeNear(spot);
    if (near !== null) {
      selectJoint(near);
      announce('A joint already sits there.');
      return;
    }
    addJoint(spot);
  }

  function onPointerMove(event) {
    const p = toSvg(event);
    pointer = p;

    if (drag?.kind === 'joint') {
      const spot = snappedModel(toModel(p));
      const occupied = nodeNear(spot, drag.index, 0.45);
      drag.blocked = occupied !== null;
      if (!occupied) {
        const node = model.nodes[drag.index];
        if (node.x !== spot.x || node.y !== spot.y) {
          if (!drag.moved) {
            history.push(drag.before);
            drag.moved = true;
          }
          node.x = spot.x;
          node.y = spot.y;
          render();
        }
      }
      return;
    }

    if (drag?.kind === 'marquee') {
      drag.current = p;
      drawOverlay();
      return;
    }

    updateJointHover(p);
    drawOverlay();
  }

  function finishPointer(event) {
    if (!drag) return;
    const finished = drag;
    drag = null;
    demo.classList.remove('is-dragging');
    if (svg.hasPointerCapture?.(finished.pointerId)) {
      svg.releasePointerCapture(finished.pointerId);
    }

    if (finished.kind === 'joint') {
      if (finished.moved) announce('Joint moved.');
      else if (finished.blocked) announce('Another joint is already there.');
      else announceJoint(finished.index);
      pointer = null;
      drawOverlay();
      return;
    }

    const matrix = svg.getScreenCTM();
    const scale = Math.abs(matrix?.a || 1);
    const width = Math.abs(finished.current.x - finished.start.x) * scale;
    const height = Math.abs(finished.current.y - finished.start.y) * scale;

    if (width < 5 && height < 5) {
      const p = toSvg(event);
      const near = jointAt(p);
      const target = event.target instanceof Element ? event.target : null;
      const memberEl = target?.closest('[data-member]');
      if (near !== null) {
        selectJoint(near, finished.additive);
        announceJoint(near);
      } else if (memberEl) {
        const index = Number(memberEl.dataset.member);
        selectMember(index, finished.additive);
        announceMember(index);
      } else if (!finished.additive) {
        clearSelection();
        paintSelection();
      }
    } else {
      selectInBox(finished, finished.additive);
    }

    pointer = null;
    drawOverlay();
  }

  function onPointerLeave() {
    if (drag) return;
    pointer = null;
    clearJointHover();
  }

  // One Tab stop for the whole drawing; arrows move the selection inside it.
  svg.addEventListener('focus', () => {
    svg.classList.add('is-engaged');
    if (tool === 'member' && liveEl) {
      const index = selection.joints.size === 1 ? [...selection.joints][0] : keyboardIndex;
      liveEl.textContent = `Joint ${index + 1} selected. Press Enter to choose it.`;
    }
  });
  svg.addEventListener('blur', () => svg.classList.remove('is-engaged'));

  svg.addEventListener('pointerdown', onPointerDown);
  svg.addEventListener('pointermove', onPointerMove);
  svg.addEventListener('pointerup', finishPointer);
  svg.addEventListener('pointercancel', finishPointer);
  svg.addEventListener('pointerleave', onPointerLeave);
  svg.addEventListener('contextmenu', (event) => event.preventDefault());

  svg.addEventListener('keydown', (event) => {
    svg.classList.add('is-engaged');

    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z') {
      event.preventDefault();
      undoLast();
      return;
    }

    if (event.key === 'Escape') {
      event.preventDefault();
      if (pendingMember !== null) {
        pendingMember = null;
        drawOverlay();
        announce('New member cancelled.');
      } else {
        clearSelection();
        paintSelection();
      }
      return;
    }

    if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault();
      removeSelectedMembers();
      return;
    }

    const step = event.key === 'ArrowRight' || event.key === 'ArrowDown'
      ? 1
      : event.key === 'ArrowLeft' || event.key === 'ArrowUp'
        ? -1
        : 0;

    if (step) {
      event.preventDefault();
      if (tool === 'member') {
        const count = model.nodes.length;
        if (!count) return;
        const at = selection.joints.size === 1 ? [...selection.joints][0] : keyboardIndex;
        const next = (Math.max(0, at) + step + count) % count;
        keyboardIndex = next;
        selectJoint(next);
        announceJoint(next);
        return;
      }
      if (tool === 'select') {
        const sticks = activeMembers().map((member) => member.index);
        if (!sticks.length) return;
        const at = Math.max(0, sticks.indexOf(keyboardIndex));
        const next = sticks[(at + step + sticks.length) % sticks.length];
        keyboardIndex = next;
        selectMember(next);
        announceMember(next);
      }
      return;
    }

    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (tool === 'member') {
        const index = selection.joints.size === 1 ? [...selection.joints][0] : keyboardIndex;
        pickJointForMember(index);
      } else if (tool === 'select') {
        const sticks = activeMembers().map((member) => member.index);
        if (!sticks.length) return;
        if (!sticks.includes(keyboardIndex)) keyboardIndex = sticks[0];
        selectMember(keyboardIndex);
        announceMember(keyboardIndex);
      }
    }
  });

  for (const button of toolButtons) {
    button.addEventListener('click', () => setTool(button.dataset.tool));
  }

  setTool('select', false);
  render();

  // The joint dots are sized in screen pixels, so rebuild them when the card
  // changes width (a phone rotating, or the responsive layout stacking).
  if ('ResizeObserver' in window) {
    new ResizeObserver(() => render()).observe(svg);
  }
}
