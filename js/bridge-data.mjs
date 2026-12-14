// bridge-data.mjs — the starter bridge the live demo opens with.
//
// It is a 40 cm through-arch: nine deck joints at 5 cm centres, seven top-chord
// joints on a shallow arch, a vertical over every deck joint inside the span,
// and one diagonal in each top panel. That is a stable, statically determinate
// arrangement (29 members, 3 support reactions, 16 joints), so the solver has a
// real answer to show before the reader touches anything.
//
// Coordinates are centimetres with y up, matching js/truss.mjs. The load hangs
// from the middle deck joint; the deck itself is scenery, not a member.

export const GRAVITY = 9.80665;          // m/s², for kg → N
export const DEMO_LOAD_NODE = 4;         // middle of the deck chord (x = 24)
export const DEMO_SPAN = 40;             // cm between the two supports
export const DEMO_SUPPORTS = [
  { node: 0, dx: true, dy: true },       // pin, left abutment
  { node: 8, dx: false, dy: true },      // roller, right abutment
];

const DECK = [4, 9, 14, 19, 24, 29, 34, 39, 44].map((x) => ({ x, y: 8 }));
const ARCH = [
  [9, 11.4],
  [14, 13.0],
  [19, 14.0],
  [24, 14.3],
  [29, 14.0],
  [34, 13.0],
  [39, 11.4],
].map(([x, y]) => ({ x, y }));

export const DEMO_NODES = [...DECK, ...ARCH];

export const DEMO_MEMBERS = [
  // Bottom chord.
  [0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7], [7, 8],
  // Top chord.
  [9, 10], [10, 11], [11, 12], [12, 13], [13, 14], [14, 15],
  // End posts down to the abutments.
  [0, 9], [8, 15],
  // Vertical hangers, one per deck joint inside the span.
  [1, 9], [2, 10], [3, 11], [4, 12], [5, 13], [6, 14], [7, 15],
  // One diagonal per top panel, all falling the same way.
  [9, 2], [10, 3], [11, 4], [12, 5], [13, 6], [14, 7],
].map(([a, b]) => ({ a, b }));

/** A fresh copy, so Reset never hands back a model someone has edited. */
export function createDemoModel() {
  return {
    nodes: DEMO_NODES.map((node) => ({ ...node })),
    members: DEMO_MEMBERS.map((member) => ({ ...member })),
  };
}
