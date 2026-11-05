/**
 * Distance matrices: parsing, sequence distances, property checks
 * (metric / ultrametric / additive) and random practice-matrix generators.
 */

import { clean } from './engine.js';

/* ------------------------------------------------------------- parsing */

/**
 * Parse a pasted matrix. Supports:
 *  - PHYLIP (first line = number of taxa, then "name d1 d2 ...", full or lower-triangular)
 *  - CSV / TSV / whitespace tables, with or without a header row and/or a name column
 *  - lower-triangular input (row i has i or i+1 numbers)
 * Returns { names, D } or throws an Error with a helpful message.
 */
export function parseMatrixText(text) {
  const lines = text.split(/\r?\n/).map(l => l.trim()).filter(l => l && !l.startsWith('#'));
  if (!lines.length) throw new Error('Nothing to import — paste a matrix first.');
  let rows = lines.map(l => l.split(/[\s,;\t|]+/).filter(Boolean));
  const isNum = t => /^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(t);

  // PHYLIP header: a single integer on the first line
  if (rows[0].length === 1 && /^\d+$/.test(rows[0][0]) && rows.length === Number(rows[0][0]) + 1) rows = rows.slice(1);

  // Header row = all non-numeric tokens
  let headerNames = null;
  if (rows[0].length > 1 && rows[0].every(t => !isNum(t))) {
    headerNames = rows[0];
    rows = rows.slice(1);
  }
  const names = [];
  const values = rows.map((r, i) => {
    let toks = r;
    if (!isNum(toks[0])) { names.push(toks[0]); toks = toks.slice(1); } else names.push(null);
    toks.forEach(t => { if (!isNum(t) && t !== '-' && t !== '') throw new Error(`Row ${i + 1}: "${t}" is not a number.`); });
    return toks.map(t => (t === '-' ? null : Number(t)));
  });
  const n = values.length;
  if (n < 2) throw new Error('Need at least 2 rows.');
  const full = values.every(r => r.length === n);
  const lowerIncl = values.every((r, i) => r.length === i + 1);
  const lowerExcl = values.every((r, i) => r.length === i);
  const upperIncl = values.every((r, i) => r.length === n - i);
  const D = Array.from({ length: n }, () => new Array(n).fill(0));
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      if (i === j) continue;
      let v;
      if (full) v = values[i][j] ?? values[j][i];
      else if (lowerIncl || lowerExcl) v = i > j ? values[i][j] : values[j][i];
      else if (upperIncl) v = i < j ? values[i][j - i] : values[j][i - j];
      else throw new Error(`Couldn't read the matrix shape: expected ${n} values per row (full matrix) or a lower triangle (1, 2, 3 … values).`);
      if (v === null || v === undefined || Number.isNaN(v)) throw new Error(`Missing value for row ${i + 1}, column ${j + 1}.`);
      D[i][j] = v;
    }
  }
  if (full) {
    for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) {
      if (Math.abs(D[i][j] - D[j][i]) > 1e-9) throw new Error(`Matrix is not symmetric at row ${i + 1}, column ${j + 1} (${D[i][j]} vs ${D[j][i]}).`);
    }
  }
  let finalNames = names.every(Boolean) ? names : (headerNames && headerNames.length >= n ? headerNames.slice(-n) : null);
  if (!finalNames) finalNames = defaultNames(n);
  return { names: finalNames, D };
}

export function defaultNames(n) {
  return Array.from({ length: n }, (_, i) => String.fromCharCode(65 + i));
}

/* ------------------------------------------------------ sequence distances */

/** Parse FASTA, "name sequence" lines, or one sequence per line. */
export function parseSequences(text) {
  const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const out = [];
  if (lines.some(l => l.startsWith('>'))) {
    let cur = null;
    for (const l of lines) {
      if (l.startsWith('>')) { cur = { name: l.slice(1).trim().split(/\s+/)[0] || `Seq${out.length + 1}`, seq: '' }; out.push(cur); }
      else if (cur) cur.seq += l.replace(/\s+/g, '');
    }
  } else {
    lines.forEach((l, i) => {
      const parts = l.split(/\s+/);
      if (parts.length >= 2) out.push({ name: parts[0], seq: parts.slice(1).join('') });
      else out.push({ name: `Seq${i + 1}`, seq: parts[0] });
    });
  }
  out.forEach(s => { s.seq = s.seq.toUpperCase(); });
  return out;
}

const PURINES = new Set(['A', 'G']);
const PYRIMIDINES = new Set(['C', 'T', 'U']);
const isGap = c => c === '-' || c === '.' || c === '?';

/**
 * Pairwise comparison of two aligned sequences.
 * gapMode: 'ignore' (pairwise deletion: skip sites with a gap in either) | 'count' (gap vs base = difference)
 */
export function compareSeqs(s, t, gapMode = 'ignore') {
  let sites = 0; let diffs = 0; let transitions = 0; let transversions = 0;
  for (let k = 0; k < Math.min(s.length, t.length); k++) {
    const a = s[k]; const b = t[k];
    const ga = isGap(a); const gb = isGap(b);
    if (ga || gb) {
      if (gapMode === 'count' && !(ga && gb)) { sites++; diffs++; }
      continue;
    }
    sites++;
    if (a !== b) {
      diffs++;
      if ((PURINES.has(a) && PURINES.has(b)) || (PYRIMIDINES.has(a) && PYRIMIDINES.has(b))) transitions++;
      else transversions++;
    }
  }
  return { sites, diffs, transitions, transversions };
}

export const DISTANCE_MODELS = {
  count: { name: 'Mismatch count (Hamming)', formula: 'd = number of differing sites' },
  p: { name: 'p-distance', formula: 'p = differences / sites compared' },
  jc: { name: 'Jukes-Cantor (JC69)', formula: 'd = −¾ · ln(1 − 4p/3)' },
  k2p: { name: 'Kimura 2-parameter (K2P)', formula: 'd = −½ · ln(1 − 2P − Q) − ¼ · ln(1 − 2Q)' },
};

export function sequenceDistance(cmp, model) {
  const { sites, diffs, transitions, transversions } = cmp;
  if (model === 'count') return { value: diffs, detail: `${diffs} differing site${diffs === 1 ? '' : 's'}` };
  if (!sites) throw new Error('No comparable sites between two sequences.');
  const p = diffs / sites;
  if (model === 'p') return { value: clean(p), detail: `p = ${diffs}/${sites} = ${round(p)}` };
  if (model === 'jc') {
    const arg = 1 - (4 / 3) * p;
    if (arg <= 0) throw new Error(`Jukes-Cantor is undefined when p ≥ 0.75 (p = ${round(p)}). The sequences are too different (saturated).`);
    const d = -0.75 * Math.log(arg);
    return { value: clean(d), detail: `p = ${diffs}/${sites} = ${round(p)};  d = −¾·ln(1 − 4·${round(p)}/3) = ${round(d)}` };
  }
  if (model === 'k2p') {
    const P = transitions / sites; const Q = transversions / sites;
    const a1 = 1 - 2 * P - Q; const a2 = 1 - 2 * Q;
    if (a1 <= 0 || a2 <= 0) throw new Error('Kimura 2-parameter distance is undefined for this pair (too many differences).');
    const d = -0.5 * Math.log(a1) - 0.25 * Math.log(a2);
    return { value: clean(d), detail: `P (transitions) = ${transitions}/${sites} = ${round(P)}, Q (transversions) = ${transversions}/${sites} = ${round(Q)};  d = ${round(d)}` };
  }
  throw new Error(`Unknown model ${model}`);
}

function round(x) { return String(Number(x.toFixed(4))); }

export function distanceMatrixFromSequences(seqs, model = 'count', gapMode = 'ignore') {
  if (seqs.length < 3) throw new Error('Enter at least 3 sequences.');
  const len = seqs[0].seq.length;
  const bad = seqs.find(s => s.seq.length !== len);
  if (bad) throw new Error(`Sequences must be aligned (same length). "${bad.name}" has ${bad.seq.length} characters, "${seqs[0].name}" has ${len}.`);
  const names = seqs.map(s => s.name);
  const dup = names.find((nm, i) => names.indexOf(nm) !== i);
  if (dup) throw new Error(`Duplicate name "${dup}". Every sequence needs a unique name.`);
  const n = seqs.length;
  const D = Array.from({ length: n }, () => new Array(n).fill(0));
  const details = [];
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < i; j++) {
      const cmp = compareSeqs(seqs[i].seq, seqs[j].seq, gapMode);
      const { value, detail } = sequenceDistance(cmp, model);
      D[i][j] = D[j][i] = value;
      details.push({ i, j, ...cmp, value, detail });
    }
  }
  return { names, D, details };
}

/* ------------------------------------------------------- property checks */

const tolOf = D => 1e-9 * Math.max(1, ...D.flat().map(Math.abs));

export function checkMatrix(D) {
  const n = D.length;
  const issues = [];
  for (let i = 0; i < n; i++) {
    if (D[i][i] !== 0) issues.push(`Diagonal entry ${i + 1} is ${D[i][i]}, should be 0.`);
    for (let j = 0; j < n; j++) {
      if (!Number.isFinite(D[i][j])) { issues.push(`Entry (${i + 1}, ${j + 1}) is empty or not a number.`); return { ok: false, issues }; }
      if (D[i][j] < 0) issues.push(`Entry (${i + 1}, ${j + 1}) is negative.`);
      if (Math.abs(D[i][j] - D[j][i]) > 1e-9) issues.push(`Not symmetric at (${i + 1}, ${j + 1}).`);
    }
  }
  return { ok: issues.length === 0, issues };
}

/** Triangle inequality: d(i,k) <= d(i,j) + d(j,k). */
export function metricCheck(D, names) {
  const n = D.length; const tol = tolOf(D);
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) for (let k = 0; k < n; k++) {
    if (i === j || j === k || i === k) continue;
    if (D[i][k] > D[i][j] + D[j][k] + tol) {
      return { ok: false, example: `d(${names[i]},${names[k]}) = ${D[i][k]} > d(${names[i]},${names[j]}) + d(${names[j]},${names[k]}) = ${clean(D[i][j] + D[j][k])}` };
    }
  }
  return { ok: true };
}

/** Three-point condition: for every triple the two largest distances are equal. */
export function ultrametricCheck(D, names) {
  const n = D.length; const tol = Math.max(tolOf(D), 1e-6);
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) for (let k = j + 1; k < n; k++) {
    const v = [D[i][j], D[i][k], D[j][k]].sort((a, b) => b - a);
    if (Math.abs(v[0] - v[1]) > tol) {
      return { ok: false, example: `triple {${names[i]}, ${names[j]}, ${names[k]}}: distances ${clean(D[i][j])}, ${clean(D[i][k])}, ${clean(D[j][k])} — the two largest are not equal` };
    }
  }
  return { ok: true };
}

/** Four-point condition: for every quartet, the two largest of the three pair-sums are equal. */
export function additiveCheck(D, names) {
  const n = D.length; const tol = Math.max(tolOf(D), 1e-6);
  if (n < 4) return { ok: metricCheck(D, names).ok, note: 'Any metric on 3 taxa is additive.' };
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) for (let k = j + 1; k < n; k++) for (let l = k + 1; l < n; l++) {
    const s = [D[i][j] + D[k][l], D[i][k] + D[j][l], D[i][l] + D[j][k]].sort((a, b) => b - a);
    if (Math.abs(s[0] - s[1]) > tol) {
      return { ok: false, example: `quartet {${names[i]}, ${names[j]}, ${names[k]}, ${names[l]}}: pair-sums ${clean(D[i][j] + D[k][l])}, ${clean(D[i][k] + D[j][l])}, ${clean(D[i][l] + D[j][k])} — the two largest differ` };
    }
  }
  return { ok: true };
}

/* ------------------------------------------------------ random generators */

function randInt(a, b) { return a + Math.floor(Math.random() * (b - a + 1)); }

/**
 * Random practice matrix with integer distances.
 * kind: 'ultrametric' (clock-like: UPGMA/WPGMA recover it exactly)
 *       'additive'    (tree-like with unequal rates: NJ recovers it exactly)
 *       'noisy'       (additive + small integer noise: realistic, methods may disagree)
 */
export function randomMatrix(n, kind = 'additive') {
  const names = defaultNames(n);
  const D = Array.from({ length: n }, () => new Array(n).fill(0));
  if (kind === 'ultrametric') {
    // Random merge order with strictly increasing integer heights; distance = 2 * LCA height.
    let clusters = names.map((_, i) => ({ members: [i], h: 0 }));
    let h = 0;
    while (clusters.length > 1) {
      h += randInt(1, 4);
      const a = randInt(0, clusters.length - 1);
      let b = randInt(0, clusters.length - 2);
      if (b >= a) b++;
      const A = clusters[a]; const B = clusters[b];
      for (const x of A.members) for (const y of B.members) D[x][y] = D[y][x] = 2 * h;
      clusters = clusters.filter((_, k) => k !== a && k !== b);
      clusters.push({ members: A.members.concat(B.members), h });
    }
    return { names, D };
  }
  // Random unrooted binary tree with integer branch lengths; distance = path length.
  const adj = new Map();
  const add = (u, v, w) => {
    if (!adj.has(u)) adj.set(u, []);
    if (!adj.has(v)) adj.set(v, []);
    adj.get(u).push([v, w]); adj.get(v).push([u, w]);
  };
  let next = n;
  const center = next++;
  add(0, center, randInt(1, 9)); add(1, center, randInt(1, 9)); add(2, center, randInt(1, 9));
  const edges = [[0, center], [1, center], [2, center]];
  for (let leaf = 3; leaf < n; leaf++) {
    const e = edges.splice(randInt(0, edges.length - 1), 1)[0];
    const [u, v] = e;
    // remove edge u-v
    const w = adj.get(u).find(x => x[0] === v)[1];
    adj.set(u, adj.get(u).filter(x => x[0] !== v));
    adj.set(v, adj.get(v).filter(x => x[0] !== u));
    const mid = next++;
    const w1 = Math.max(1, randInt(1, w)); const w2 = randInt(1, 9);
    add(u, mid, w1); add(mid, v, randInt(1, 9)); add(mid, leaf, w2);
    edges.push([u, mid], [mid, v], [mid, leaf]);
  }
  for (let s = 0; s < n; s++) {
    const dist = new Map([[s, 0]]); const stack = [s];
    while (stack.length) {
      const u = stack.pop();
      for (const [v, w] of adj.get(u)) if (!dist.has(v)) { dist.set(v, dist.get(u) + w); stack.push(v); }
    }
    for (let t = 0; t < n; t++) D[s][t] = dist.get(t);
  }
  if (kind === 'noisy') {
    for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) {
      D[i][j] = D[j][i] = Math.max(1, D[i][j] + randInt(-2, 2));
    }
  }
  return { names, D };
}
