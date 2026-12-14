// truss.mjs — the small 2D pin-jointed truss solver behind the live demo.
//
// It is deliberately separate from the page: no DOM, no canvas, no colours, so
// it can be tested on its own (and read on its own). The demo in
// js/bridge-demo.js supplies the geometry; this file only knows how a truss
// behaves.
//
// One element per member, axially loaded, with linear-elastic material — the
// direct stiffness method in two dimensions. Nodes are in CENTIMETRES with y
// pointing UP; the maths converts to millimetres, so displacements come back in
// millimetres and forces in newtons. Support conditions are per-node axes:
// { dx: false } leaves x free, { dy: true } holds y.
//
// It is the same core the full designer uses, minus the parts that need a real
// balsa section: joint slip, buckling, self-weight and the build sheet.

/** Solve a pin-jointed truss. Returns { ok, disp, forces } or { ok:false, reason }. */
export function solveTruss({
  nodes,
  members,
  supports = [],
  loads = [],
  E = 3500,       // MPa — balsa along the grain
  area = 6.25,    // mm² — a 2.5 mm square stick
}) {
  const nodeCount = nodes.length;
  const dofCount = nodeCount * 2;

  // Which degrees of freedom are held by the supports.
  const fixed = new Uint8Array(dofCount);
  for (const s of supports) {
    if (s.dx) fixed[s.node * 2] = 1;
    if (s.dy) fixed[s.node * 2 + 1] = 1;
  }

  // Number the free degrees of freedom; held ones stay at zero.
  const index = new Int32Array(dofCount).fill(-1);
  const free = [];
  for (let i = 0; i < dofCount; i++) {
    if (!fixed[i]) {
      index[i] = free.length;
      free.push(i);
    }
  }

  const n = free.length;
  const K = Array.from({ length: n }, () => new Float64Array(n));
  const F = new Float64Array(n);

  for (const load of loads) {
    const fx = index[load.node * 2];
    const fy = index[load.node * 2 + 1];
    if (fx >= 0) F[fx] += load.fx || 0;
    if (fy >= 0) F[fy] += load.fy || 0;
  }

  // Assemble one 4×4 element matrix per member into the global system.
  const geometry = [];
  for (const m of members) {
    const a = nodes[m.a];
    const b = nodes[m.b];
    if (!a || !b) return { ok: false, reason: 'bad-member' };

    const dx = (b.x - a.x) * 10;
    const dy = (b.y - a.y) * 10;
    const length = Math.hypot(dx, dy);
    if (length < 1e-6) return { ok: false, reason: 'zero-length' };

    const c = dx / length;
    const s = dy / length;
    const k = (E * (m.area || area)) / length;
    geometry.push({ a: m.a, b: m.b, c, s, k });

    const dofs = [m.a * 2, m.a * 2 + 1, m.b * 2, m.b * 2 + 1];
    const local = [
      [c * c, c * s, -c * c, -c * s],
      [c * s, s * s, -c * s, -s * s],
      [-c * c, -c * s, c * c, c * s],
      [-c * s, -s * s, c * s, s * s],
    ];

    for (let i = 0; i < 4; i++) {
      const gi = index[dofs[i]];
      if (gi < 0) continue;
      for (let j = 0; j < 4; j++) {
        const gj = index[dofs[j]];
        if (gj < 0) continue;
        K[gi][gj] += k * local[i][j];
      }
    }
  }

  // A truss with no free degrees of freedom is fully held: nothing to solve.
  if (n === 0) {
    return {
      ok: true,
      disp: nodes.map(() => ({ x: 0, y: 0 })),
      forces: members.map(() => 0),
    };
  }

  // Gaussian elimination with partial pivoting. A pivot at (or beside) zero
  // means the members leave a node free to move without stretching anything —
  // a mechanism, not a truss.
  const A = K.map((row) => Float64Array.from(row));
  const b = Float64Array.from(F);

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let pivot = Math.abs(A[col][col]);
    for (let row = col + 1; row < n; row++) {
      const value = Math.abs(A[row][col]);
      if (value > pivot) {
        pivot = value;
        pivotRow = row;
      }
    }
    if (pivot < 1e-9) return { ok: false, reason: 'mechanism' };

    if (pivotRow !== col) {
      [A[pivotRow], A[col]] = [A[col], A[pivotRow]];
      [b[pivotRow], b[col]] = [b[col], b[pivotRow]];
    }

    const p = A[col][col];
    for (let row = col + 1; row < n; row++) {
      const factor = A[row][col] / p;
      if (!factor) continue;
      for (let c = col; c < n; c++) A[row][c] -= factor * A[col][c];
      b[row] -= factor * b[col];
    }
  }

  const u = new Float64Array(n);
  for (let row = n - 1; row >= 0; row--) {
    let sum = b[row];
    for (let c = row + 1; c < n; c++) sum -= A[row][c] * u[c];
    u[row] = sum / A[row][row];
  }

  // Back to the nodes: held axes stay at zero, free axes take their solution.
  const disp = nodes.map(() => ({ x: 0, y: 0 }));
  for (let i = 0; i < dofCount; i++) {
    const slot = index[i];
    if (slot < 0) continue;
    const node = i >> 1;
    if (i & 1) disp[node].y = u[slot];
    else disp[node].x = u[slot];
  }

  // Axial force per member: positive is tension, negative compression.
  const forces = geometry.map((g) => {
    const a = disp[g.a];
    const b = disp[g.b];
    const extension = (b.x - a.x) * g.c + (b.y - a.y) * g.s;
    return g.k * extension;
  });

  return { ok: true, disp, forces };
}
