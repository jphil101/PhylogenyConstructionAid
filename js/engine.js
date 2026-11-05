/**
 * Distance-based phylogeny construction engine.
 *
 * Pure functions (no DOM) so they can be unit-tested with `node --test`.
 *
 * Methods
 *   upgma  - Unweighted Pair Group Method with Arithmetic mean (size-weighted averaging)
 *   wpgma  - Weighted Pair Group Method with Arithmetic mean (simple average of the 2 merged clusters)
 *   nj     - Neighbor Joining (Saitou & Nei 1987)
 *   fm     - Fitch-Margoliash sequential clustering (1967), as taught in most courses
 *            (same procedure as the `fitchtree` Python package)
 *
 * Every run is broken down into "steps". Each step records the matrix it started
 * from, every intermediate quantity a student writes on paper, the pair that was
 * joined and the reduced matrix it produced. The practice board, hint system and
 * solution walkthrough are all generated from these step records.
 */

export const METHOD = Object.freeze({ UPGMA: 'upgma', WPGMA: 'wpgma', NJ: 'nj', FM: 'fm' });

export const METHOD_INFO = {
  upgma: { short: 'UPGMA', name: 'UPGMA', long: 'Unweighted Pair Group Method with Arithmetic mean', rooted: true },
  wpgma: { short: 'WPGMA', name: 'WPGMA', long: 'Weighted Pair Group Method with Arithmetic mean', rooted: true },
  nj: { short: 'NJ', name: 'Neighbor Joining', long: 'Neighbor Joining (Saitou & Nei, 1987)', rooted: false },
  fm: { short: 'FM', name: 'Fitch-Margoliash', long: 'Fitch-Margoliash sequential clustering (1967)', rooted: false },
};

export const EPS = 1e-9;

/** Remove floating-point noise like 0.30000000000000004 or 2.8e-17. */
export function clean(x) {
  if (!Number.isFinite(x)) return x;
  const r = Math.round(x * 1e10) / 1e10;
  return Object.is(r, -0) ? 0 : r;
}

/* ------------------------------------------------------------------ labels */

function joinLabel(a, b, labelStyle, counter) {
  if (labelStyle === 'short') return `U${counter}`;
  return `(${a},${b})`;
}

/* ------------------------------------------------------------- validation */

/**
 * Validate and normalise a distance matrix.
 * Accepts a full square matrix or lower-triangular rows. Returns a symmetric full matrix.
 */
export function normaliseMatrix(rows) {
  const n = rows.length;
  const D = Array.from({ length: n }, () => new Array(n).fill(0));
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      let v;
      if (rows[i] && rows[i].length > j && rows[i][j] !== '' && rows[i][j] !== null && rows[i][j] !== undefined) v = Number(rows[i][j]);
      else if (rows[j] && rows[j].length > i) v = Number(rows[j][i]);
      else v = NaN;
      D[i][j] = i === j ? 0 : v;
    }
  }
  return D;
}

/* -------------------------------------------------------------- helpers */

function argminPairs(M, n) {
  let min = Infinity;
  for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) if (M[i][j] < min) min = M[i][j];
  const candidates = [];
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < i; j++) {
      if (Math.abs(M[i][j] - min) <= 1e-9 * Math.max(1, Math.abs(min))) candidates.push([j, i]); // [low, high]
    }
  }
  // order candidates row-major by (low, high)
  candidates.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  return { min: clean(min), candidates };
}

function samePair(p, q) {
  return p && q && ((p[0] === q[0] && p[1] === q[1]) || (p[0] === q[1] && p[1] === q[0]));
}

export function isCandidate(step, pair) {
  return step.candidates.some(c => samePair(c, pair));
}

/* ----------------------------------------------------------------- state */

export function initialState(names, D, labelStyle = 'nested') {
  return {
    clusters: names.map((name, i) => ({ node: i, members: [i], size: 1, height: 0, depth: 0, label: name })),
    D: D.map(r => r.slice()),
    nextNode: names.length,
    joinCount: 0,
    labelStyle,
  };
}

/**
 * Compute one step of `method` from `state`.
 * @param pair optional [i, j] (indices into state.clusters). Must be one of the tied
 *             minimum pairs; otherwise the default (first) candidate is used.
 * @returns { step, next, join } where `join` describes the new tree node.
 */
export function computeStep(state, method, pair = null, njConvention = 'Q') {
  const { clusters, D } = state;
  const n = clusters.length;
  const labels = clusters.map(c => c.label);
  const sizes = clusters.map(c => c.size);
  const step = {
    method, n, labels, sizes,
    members: clusters.map(c => c.members.slice()),
    D: D.map(r => r.map(clean)),
    heights: clusters.map(c => clean(c.height)),
    depths: clusters.map(c => clean(c.depth)),
    isFinal: false,
  };

  const finalTriple = (method === METHOD.NJ || method === METHOD.FM) && n === 3;
  const finalPair = n === 2;

  /* --- final 3-way join (unrooted methods) ------------------------------------ */
  if (finalTriple) {
    step.isFinal = true;
    step.kind = 'triple';
    const idx = [0, 1, 2];
    const branches = idx.map(x => {
      const [y, z] = idx.filter(k => k !== x);
      const raw = (D[x][y] + D[x][z] - D[y][z]) / 2;
      const depth = method === METHOD.FM ? clusters[x].depth : 0;
      return { x, y, z, raw: clean(raw), depth: clean(depth), value: clean(raw - depth) };
    });
    step.triple = branches;
    step.candidates = [];
    const rootNode = state.nextNode;
    const join = {
      node: rootNode,
      children: branches.map(b => ({ node: clusters[b.x].node, length: b.value })),
      height: null,
      label: labels.join(' + '),
    };
    step.newNode = rootNode;
    return { step, next: null, join };
  }

  /* --- choose the pair ------------------------------------------------------- */
  let selectionMatrix = D;
  if (method === METHOD.NJ) {
    const r = D.map(row => row.reduce((s, v) => s + v, 0));
    const Q = Array.from({ length: n }, () => new Array(n).fill(0));
    const M = Array.from({ length: n }, () => new Array(n).fill(0));
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        if (i === j) continue;
        Q[i][j] = (n - 2) * D[i][j] - r[i] - r[j];
        M[i][j] = D[i][j] - (r[i] + r[j]) / (n - 2);
      }
    }
    step.r = r.map(clean);
    step.u = r.map(v => clean(v / (n - 2)));
    step.Q = Q.map(row => row.map(clean));
    step.M = M.map(row => row.map(clean));
    selectionMatrix = njConvention === 'M' ? M : Q;
  }
  const { min, candidates } = argminPairs(selectionMatrix, n);
  step.minValue = min;
  step.candidates = candidates;
  step.defaultPair = candidates[0];
  let [i, j] = pair && candidates.some(c => samePair(c, pair)) ? pair : candidates[0];
  if (i > j) [i, j] = [j, i];
  step.pair = [i, j];
  step.tie = candidates.length > 1;

  const A = clusters[i];
  const B = clusters[j];
  const dij = D[i][j];
  step.dij = clean(dij);
  const others = [];
  for (let k = 0; k < n; k++) if (k !== i && k !== j) others.push(k);
  step.others = others;

  /* --- branch lengths --------------------------------------------------------- */
  let newHeight = 0;
  let newDepth = 0;
  if (method === METHOD.UPGMA || method === METHOD.WPGMA) {
    newHeight = dij / 2;
    step.height = clean(newHeight);
    step.branchI = clean(newHeight - A.height);
    step.branchJ = clean(newHeight - B.height);
  } else if (method === METHOD.NJ) {
    if (finalPair) {
      step.branchI = clean(dij / 2);
      step.branchJ = clean(dij / 2);
    } else {
      const bi = dij / 2 + (step.r[i] - step.r[j]) / (2 * (n - 2));
      step.branchI = clean(bi);
      step.branchJ = clean(dij - bi);
    }
  } else if (method === METHOD.FM) {
    if (finalPair) {
      step.branchI = clean(dij / 2);
      step.branchJ = clean(dij / 2);
    } else {
      const wsum = others.reduce((s, k) => s + clusters[k].size, 0);
      const dAR = others.reduce((s, k) => s + clusters[k].size * D[i][k], 0) / wsum;
      const dBR = others.reduce((s, k) => s + clusters[k].size * D[j][k], 0) / wsum;
      const a = (dij + dAR - dBR) / 2;
      const b = dij - a;
      step.dAR = clean(dAR);
      step.dBR = clean(dBR);
      step.a = clean(a);
      step.b = clean(b);
      step.restSize = wsum;
      step.branchI = clean(a - A.depth);
      step.branchJ = clean(b - B.depth);
      newDepth = (A.size * a + B.size * b) / (A.size + B.size);
      step.newDepth = clean(newDepth);
    }
  }

  /* --- new tree node ------------------------------------------------------------ */
  const counter = state.joinCount + 1;
  const newLabel = joinLabel(A.label, B.label, state.labelStyle, counter);
  step.newLabel = newLabel;
  const join = {
    node: state.nextNode,
    children: [{ node: A.node, length: step.branchI }, { node: B.node, length: step.branchJ }],
    height: method === METHOD.UPGMA || method === METHOD.WPGMA ? clean(newHeight) : null,
    label: newLabel,
  };
  step.newNode = state.nextNode;

  if (finalPair) {
    step.isFinal = true;
    step.kind = 'pair';
    step.newRow = [];
    return { step, next: null, join };
  }

  /* --- reduced matrix ------------------------------------------------------------ */
  // The merged cluster takes the place of the lower index i; j is removed.
  const newRow = others.map(k => {
    let value;
    if (method === METHOD.WPGMA) value = (D[i][k] + D[j][k]) / 2;
    else if (method === METHOD.NJ) value = (D[i][k] + D[j][k] - dij) / 2;
    else value = (A.size * D[i][k] + B.size * D[j][k]) / (A.size + B.size); // UPGMA & FM
    return { k, value: clean(value), dik: clean(D[i][k]), djk: clean(D[j][k]), sizeK: clusters[k].size };
  });
  step.newRow = newRow;

  const order = []; // indices of old clusters in the new matrix (null = merged cluster)
  for (let k = 0; k < n; k++) {
    if (k === i) order.push(null);
    else if (k !== j) order.push(k);
  }
  const newClusters = order.map(k => (k === null
    ? { node: state.nextNode, members: A.members.concat(B.members), size: A.size + B.size, height: newHeight, depth: newDepth, label: newLabel }
    : clusters[k]));
  const rowByK = new Map(newRow.map(e => [e.k, e.value]));
  const m = order.length;
  const ND = Array.from({ length: m }, () => new Array(m).fill(0));
  for (let p = 0; p < m; p++) {
    for (let q = 0; q < m; q++) {
      if (p === q) continue;
      const kp = order[p];
      const kq = order[q];
      if (kp === null) ND[p][q] = rowByK.get(kq);
      else if (kq === null) ND[p][q] = rowByK.get(kp);
      else ND[p][q] = D[kp][kq];
    }
  }
  step.newIndex = i;
  step.order = order;
  step.nextLabels = newClusters.map(c => c.label);
  step.nextD = ND.map(r => r.map(clean));
  step.nextSizes = newClusters.map(c => c.size);

  const next = {
    clusters: newClusters,
    D: ND,
    nextNode: state.nextNode + 1,
    joinCount: counter,
    labelStyle: state.labelStyle,
  };
  return { step, next, join };
}

/**
 * Run a whole method. `choices[k]` (optional) is the pair chosen at step k when there is a tie.
 * Returns { steps, tree, states }.
 */
export function runMethod(names, D, method, { choices = [], labelStyle = 'nested', njConvention = 'Q', maxSteps = Infinity } = {}) {
  const n = names.length;
  if (n < 2) throw new Error('Need at least 2 taxa.');
  let state = initialState(names, D, labelStyle);
  const steps = [];
  const states = [state];
  const nodes = names.map((name, id) => ({ id, name, children: [], length: null, height: 0, parent: null }));
  let root = null;

  while (state && steps.length < maxSteps) {
    const { step, next, join } = computeStep(state, method, choices[steps.length] || null, njConvention);
    step.index = steps.length;
    steps.push(step);
    nodes.push({ id: join.node, name: null, children: join.children.map(c => c.node), length: null, height: join.height, parent: null, label: join.label });
    for (const c of join.children) {
      nodes[c.node].length = c.length;
      nodes[c.node].parent = join.node;
    }
    if (!next) { root = join.node; state = null; break; }
    state = next;
    states.push(state);
  }

  const tree = {
    nodes,
    root,
    rooted: METHOD_INFO[method].rooted,
    method,
    leafCount: n,
    complete: root !== null,
  };
  return { steps, tree, states, finalState: state };
}

/**
 * Forest after `k` completed steps (for drawing partial trees while practising).
 * Returns { tree, roots } where roots are the node ids of the current clusters.
 */
export function forestAfter(names, D, method, k, opts = {}) {
  const res = runMethod(names, D, method, { ...opts, maxSteps: k });
  if (res.tree.complete) return { tree: res.tree, roots: [res.tree.root], complete: true, lastNode: res.tree.root };
  const st = res.finalState || res.states[res.states.length - 1];
  const lastNode = k > 0 ? res.steps[k - 1].newNode : null;
  return { tree: res.tree, roots: st.clusters.map(c => c.node), complete: false, lastNode };
}
