/**
 * Tree utilities: Newick export, patristic distances, splits / Robinson-Foulds,
 * midpoint rooting and drawing layouts. Pure functions (no DOM).
 *
 * Tree shape (from engine.runMethod):
 *   { nodes: [{ id, name|null, children:[id], length, height, parent, label }], root, rooted, leafCount }
 */

import { clean } from './engine.js';

export const isLeaf = nd => !nd.removed && nd.children.length === 0;

export function leaves(tree, from = tree.root) {
  const out = [];
  const walk = id => {
    const nd = tree.nodes[id];
    if (!nd.children.length) out.push(id);
    else nd.children.forEach(walk);
  };
  walk(from);
  return out;
}

/* ---------------------------------------------------------------- Newick */

function newickName(name) {
  if (/^[A-Za-z0-9_.\-|]+$/.test(name)) return name;
  return `'${name.replace(/'/g, "''")}'`;
}

export function fmtNum(x, dp = 4) {
  if (x === null || x === undefined || Number.isNaN(x)) return '';
  if (!Number.isFinite(x)) return String(x);
  const f = Number(clean(x).toFixed(dp));
  return String(Object.is(f, -0) ? 0 : f);
}

export function toNewick(tree, dp = 4, from = tree.root) {
  const rec = id => {
    const nd = tree.nodes[id];
    const len = nd.length === null || nd.length === undefined || id === from ? '' : `:${fmtNum(nd.length, dp)}`;
    if (!nd.children.length) return `${newickName(nd.name)}${len}`;
    return `(${nd.children.map(rec).join(',')})${len}`;
  };
  return `${rec(from)};`;
}

/* ------------------------------------------------------- undirected graph */

export function adjacency(tree) {
  const adj = new Map(tree.nodes.map(nd => [nd.id, []]));
  for (const nd of tree.nodes) {
    if (nd.removed) continue;
    if (nd.parent !== null && nd.parent !== undefined && adj.has(nd.parent)) {
      adj.get(nd.id).push({ to: nd.parent, len: nd.length || 0 });
      adj.get(nd.parent).push({ to: nd.id, len: nd.length || 0 });
    }
  }
  return adj;
}

function distancesFrom(adj, src) {
  const dist = new Map([[src, 0]]);
  const prev = new Map([[src, null]]);
  const stack = [src];
  while (stack.length) {
    const u = stack.pop();
    for (const { to, len } of adj.get(u)) {
      if (!dist.has(to)) {
        dist.set(to, dist.get(u) + len);
        prev.set(to, u);
        stack.push(to);
      }
    }
  }
  return { dist, prev };
}

/** Patristic (path-length) distance matrix between leaves, ordered by leaf id (= taxon index). */
export function patristicMatrix(tree) {
  const leafIds = tree.nodes.filter(isLeaf).map(nd => nd.id).sort((a, b) => a - b);
  const adj = adjacency(tree);
  return leafIds.map(a => {
    const { dist } = distancesFrom(adj, a);
    return leafIds.map(b => clean(dist.get(b)));
  });
}

/* ------------------------------------------------------- splits & RF */

/** Non-trivial bipartitions of the leaf set (as sorted strings of leaf ids, canonical side). */
export function splits(tree) {
  const all = tree.nodes.filter(isLeaf).map(nd => nd.id);
  const n = all.length;
  const ref = Math.min(...all);
  const out = new Set();
  const below = new Map();
  const rec = id => {
    const nd = tree.nodes[id];
    const set = nd.children.length ? nd.children.flatMap(rec) : [id];
    below.set(id, set);
    return set;
  };
  rec(tree.root);
  for (const [id, set] of below) {
    if (id === tree.root) continue;
    if (set.length < 2 || set.length > n - 2) continue;
    const side = set.includes(ref) ? all.filter(x => !set.includes(x)) : set;
    out.add(side.slice().sort((a, b) => a - b).join(','));
  }
  return out;
}

export function robinsonFoulds(t1, t2) {
  const s1 = splits(t1);
  const s2 = splits(t2);
  let diff = 0;
  for (const s of s1) if (!s2.has(s)) diff++;
  for (const s of s2) if (!s1.has(s)) diff++;
  const n = t1.nodes.filter(isLeaf).length;
  const max = Math.max(1, 2 * (n - 3));
  return { rf: diff, max, normalized: n > 3 ? diff / max : 0 };
}

/* ---------------------------------------------------------- re-rooting */

function cloneTree(tree) {
  return { ...tree, nodes: tree.nodes.map(nd => ({ ...nd, children: nd.children.slice() })) };
}

/** Root a tree at the midpoint of its longest leaf-to-leaf path. Returns a new tree. */
export function midpointRoot(tree) {
  const adj = adjacency(tree);
  const leafIds = tree.nodes.filter(isLeaf).map(nd => nd.id);
  let best = { d: -Infinity, a: null, b: null, prev: null };
  for (const a of leafIds) {
    const { dist, prev } = distancesFrom(adj, a);
    for (const b of leafIds) if (dist.get(b) > best.d + 1e-12) best = { d: dist.get(b), a, b, prev };
  }
  if (best.a === null || best.d <= 0) return cloneTree(tree);
  // path from b back to a
  const path = [];
  for (let v = best.b; v !== null; v = best.prev.get(v)) path.push(v);
  path.reverse(); // a ... b
  const half = best.d / 2;
  let acc = 0;
  for (let k = 0; k < path.length - 1; k++) {
    const u = path[k];
    const v = path[k + 1];
    const len = adj.get(u).find(e => e.to === v).len;
    if (acc + len >= half - 1e-12) {
      const t = half - acc; // distance from u to the new root along edge (u,v)
      return rerootOnEdge(tree, u, v, t, len - t);
    }
    acc += len;
  }
  return cloneTree(tree);
}

/** Build a rooted tree whose root sits on edge (u,v): u at distance du, v at distance dv. */
function rerootOnEdge(tree, u, v, du, dv) {
  const adj = adjacency(tree);
  const base = tree.nodes.map(nd => ({ id: nd.id, name: nd.name, label: nd.label, children: [], length: null, height: null, parent: null }));
  const rootId = base.length;
  base.push({ id: rootId, name: null, label: 'midpoint root', children: [], length: null, height: null, parent: null });
  const attach = (child, parent, len) => {
    base[child].parent = parent;
    base[child].length = clean(len);
    base[parent].children.push(child);
  };
  const grow = (node, from) => {
    for (const { to, len } of adj.get(node)) {
      if (to === from) continue;
      attach(to, node, len);
      grow(to, node);
    }
  };
  // u and v are directly joined in the old tree; cut that edge.
  attach(u, rootId, du);
  attach(v, rootId, dv);
  grow(u, v);
  grow(v, u);
  // Collapse unary internal nodes (the old root may now have a single child).
  const t = { ...tree, nodes: base, root: rootId, rooted: true, midpoint: true };
  return collapseUnary(t);
}

function collapseUnary(tree) {
  let changed = true;
  while (changed) {
    changed = false;
    for (const nd of tree.nodes) {
      if (nd.id === tree.root || nd.children.length !== 1 || nd.removed) continue;
      const child = tree.nodes[nd.children[0]];
      const parent = tree.nodes[nd.parent];
      child.length = clean((child.length || 0) + (nd.length || 0));
      child.parent = parent.id;
      parent.children = parent.children.map(c => (c === nd.id ? child.id : c));
      nd.removed = true;
      nd.children = [];
      nd.parent = null;
      changed = true;
    }
  }
  return tree;
}

/* ------------------------------------------------------------- layouts */

/**
 * Rectangular layout for a forest of rooted subtrees.
 * mode: 'phylogram' (x = distance from root), 'ultrametric' (x = maxHeight - height),
 *       'cladogram' (x = topological depth, leaves aligned).
 * Returns { pos: Map(id -> {x, y}), leafOrder, maxX }
 */
export function rectangularLayout(tree, roots, mode = 'phylogram', { totalHeight = null } = {}) {
  const pos = new Map();
  let y = 0;
  const leafOrder = [];
  // y positions
  const placeY = id => {
    const nd = tree.nodes[id];
    if (!nd.children.length) {
      pos.set(id, { x: 0, y: y++ });
      leafOrder.push(id);
      return pos.get(id).y;
    }
    const ys = nd.children.map(placeY);
    pos.set(id, { x: 0, y: (Math.min(...ys) + Math.max(...ys)) / 2 });
    return pos.get(id).y;
  };
  roots.forEach((r, k) => { if (k > 0) y += 0.35; placeY(r); });

  let maxX = 0;
  if (mode === 'ultrametric') {
    const H = totalHeight ?? Math.max(...roots.map(r => tree.nodes[r].height || 0));
    const setX = id => {
      const nd = tree.nodes[id];
      pos.get(id).x = H - (nd.children.length ? (nd.height || 0) : 0);
      nd.children.forEach(setX);
    };
    roots.forEach(setX);
    maxX = H;
  } else if (mode === 'cladogram') {
    const depth = id => {
      const nd = tree.nodes[id];
      return nd.children.length ? 1 + Math.max(...nd.children.map(depth)) : 0;
    };
    const D = Math.max(1, ...roots.map(depth));
    const setX = id => {
      const nd = tree.nodes[id];
      pos.get(id).x = D - depth(id);
      nd.children.forEach(setX);
    };
    roots.forEach(setX);
    maxX = D;
  } else {
    const setX = (id, x) => {
      pos.get(id).x = x;
      maxX = Math.max(maxX, x);
      tree.nodes[id].children.forEach(c => setX(c, x + Math.max(0, tree.nodes[c].length || 0)));
    };
    roots.forEach(r => setX(r, 0));
  }
  return { pos, leafOrder, maxX, rows: y };
}

/** Equal-angle radial layout for an (unrooted) tree. Returns Map(id -> {x, y, angle}). */
export function radialLayout(tree) {
  const pos = new Map();
  const total = leaves(tree).length;
  const count = id => {
    const nd = tree.nodes[id];
    return nd.children.length ? nd.children.reduce((s, c) => s + count(c), 0) : 1;
  };
  const place = (id, x, y, a0, a1) => {
    pos.set(id, { x, y, angle: (a0 + a1) / 2 });
    let a = a0;
    for (const c of tree.nodes[id].children) {
      const w = (count(c) / total) * 2 * Math.PI;
      const mid = a + w / 2;
      const len = Math.max(0, tree.nodes[c].length || 0);
      place(c, x + len * Math.cos(mid), y + len * Math.sin(mid), a, a + w);
      a += w;
    }
  };
  place(tree.root, 0, 0, 0, 2 * Math.PI);
  return pos;
}

/* -------------------------------------------------------------- fit stats */

/** Compare observed distances with tree (patristic) distances. */
export function fitStatistics(D, P) {
  const n = D.length;
  let sse = 0; let psdSum = 0; let psdCount = 0; let maxAbs = 0;
  const xs = []; const ys = [];
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < i; j++) {
      const d = D[i][j]; const p = P[i][j];
      const e = d - p;
      sse += e * e;
      maxAbs = Math.max(maxAbs, Math.abs(e));
      if (d !== 0) { psdSum += (e / d) ** 2; psdCount++; }
      xs.push(d); ys.push(p);
    }
  }
  const mean = a => a.reduce((s, v) => s + v, 0) / a.length;
  const mx = mean(xs); const my = mean(ys);
  let sxy = 0; let sxx = 0; let syy = 0;
  for (let k = 0; k < xs.length; k++) {
    sxy += (xs[k] - mx) * (ys[k] - my);
    sxx += (xs[k] - mx) ** 2;
    syy += (ys[k] - my) ** 2;
  }
  const r = sxx > 0 && syy > 0 ? sxy / Math.sqrt(sxx * syy) : 1;
  return {
    sse: clean(sse),
    psd: clean(psdCount ? 100 * Math.sqrt(psdSum / psdCount) : 0),
    maxAbs: clean(maxAbs),
    r: clean(r),
    exact: maxAbs < 1e-6,
  };
}

export function hasNegativeBranches(tree) {
  return tree.nodes.some(nd => !nd.removed && nd.length !== null && nd.length < -1e-9);
}
