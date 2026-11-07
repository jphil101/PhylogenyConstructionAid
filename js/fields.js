/**
 * Turns an engine step into the list of things a student must write down,
 * each with its expected value, a generic formula (nudge) and a fully worked
 * hint (formula with the numbers substituted).
 *
 * Groups (in the order a student works):
 *   r       NJ net divergence r(i) for each cluster
 *   q       NJ Q (or M) matrix entries (lower triangle)
 *   pair    choose the pair to join (click a matrix cell)
 *   calc    heights / branch lengths / FM averages
 *   reduce  the new row of the reduced matrix (or the whole matrix in strict mode)
 *   final   the last 3 branches (NJ / FM)
 */

import { fmt, fmtP, esc } from './util.js';

const d = (a, b) => `d(${a}, ${b})`;

export function buildGroups(step, { method, dp = 3, njConvention = 'Q', strict = false }) {
  const L = step.labels.map(l => esc(l));
  const n = step.n;
  const F = x => fmt(x, dp);
  const FP = x => fmtP(x, dp);
  const groups = [];

  /* ---------------------------------------------------- final 3-way join */
  if (step.kind === 'triple') {
    const fields = step.triple.map(t => {
      const [X, Y, Z] = [L[t.x], L[t.y], L[t.z]];
      const depthTxt = method === 'fm' && t.depth ? ` − depth(${X})` : '';
      const formula = `(${d(X, Y)} + ${d(X, Z)} − ${d(Y, Z)}) / 2${depthTxt}`;
      const nums = `(${F(step.D[t.x][t.y])} + ${F(step.D[t.x][t.z])} − ${F(step.D[t.y][t.z])}) / 2${method === 'fm' && t.depth ? ` − ${FP(t.depth)}` : ''}`;
      return {
        id: `final-${t.x}`,
        label: `Branch to ${X}`,
        expected: t.value,
        formula,
        hint: `${formula}<br>= ${nums}<br>= <b>${F(t.value)}</b>${method === 'fm' && t.depth ? `<br><span class="muted">depth(${X}) = average distance already inside ${X} = ${F(t.depth)}</span>` : ''}`,
      };
    });
    groups.push({
      id: 'final', kind: 'calc', title: 'Join the last three clusters at one central node',
      instruction: `Only three clusters remain, so they meet at a single internal node. Use the three-point formula for each branch${method === 'fm' ? ' and subtract the average depth already inside a merged cluster' : ''}.`,
      fields,
    });
    return groups;
  }

  /* ---------------------------------------------------------- NJ: r and Q */
  if (method === 'nj' && n > 2) {
    groups.push({
      id: 'r', kind: 'r', title: `Net divergence r for every cluster`,
      instruction: `Add up each row of the distance matrix: r(i) = Σₖ d(i, k).`,
      fields: step.labels.map((_, i) => {
        const terms = step.D[i].filter((_, k) => k !== i);
        return {
          id: `r-${i}`, i,
          label: `r(${L[i]})`,
          expected: step.r[i],
          formula: `r(${L[i]}) = sum of row ${L[i]}`,
          hint: `r(${L[i]}) = ${step.labels.map((_, k) => (k === i ? null : d(L[i], L[k]))).filter(Boolean).join(' + ')}<br>= ${terms.map(F).join(' + ')}<br>= <b>${F(step.r[i])}</b>`,
        };
      }),
    });
    const isQ = njConvention !== 'M';
    const qfields = [];
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < i; j++) {
        const exp = isQ ? step.Q[i][j] : step.M[i][j];
        const formula = isQ
          ? `Q(${L[j]}, ${L[i]}) = (n − 2)·${d(L[j], L[i])} − r(${L[j]}) − r(${L[i]})`
          : `M(${L[j]}, ${L[i]}) = ${d(L[j], L[i])} − (r(${L[j]}) + r(${L[i]})) / (n − 2)`;
        const nums = isQ
          ? `${n - 2} × ${FP(step.D[i][j])} − ${FP(step.r[j])} − ${FP(step.r[i])}`
          : `${FP(step.D[i][j])} − (${F(step.r[j])} + ${F(step.r[i])}) / ${n - 2}`;
        qfields.push({ id: `q-${i}-${j}`, i, j, label: `${isQ ? 'Q' : 'M'}(${L[j]}, ${L[i]})`, expected: exp, formula, hint: `${formula}<br>= ${nums}<br>= <b>${F(exp)}</b>   <span class="muted">(n = ${n})</span>` });
      }
    }
    groups.push({
      id: 'q', kind: 'q', title: `${isQ ? 'Q' : 'M'}-matrix`,
      instruction: isQ
        ? `Fill Q(i, j) = (n − 2)·d(i, j) − r(i) − r(j) with n = ${n}. <span class="muted">(Course uses M = d − (rᵢ+rⱼ)/(n−2)? Switch in ⚙️ Settings.)</span>`
        : `Fill M(i, j) = d(i, j) − (r(i) + r(j)) / (n − 2) with n = ${n}. <span class="muted">(Switch back to Q in ⚙️ Settings.)</span>`,
      fields: qfields,
    });
  }

  /* ---------------------------------------------------------------- pair */
  const [i, j] = step.pair;
  const A = L[i]; const B = L[j];
  const onQ = method === 'nj' && n > 2;
  const minName = onQ ? (njConvention === 'M' ? 'M' : 'Q') : 'd';
  groups.push({
    id: 'pair', kind: 'pair', title: n === 2 ? 'Join the last two clusters' : 'Choose the pair to join',
    instruction: n === 2
      ? 'Only one pair is left — it is selected for you.'
      : onQ
        ? `Click the cell with the <b>smallest ${minName} value</b> in the ${minName}-matrix. (NJ does <em>not</em> just join the smallest distance!)`
        : 'Click the cell with the <b>smallest distance</b> in the matrix.',
    candidates: step.candidates,
    expectedPair: step.pair,
    hint: `${step.tie ? `There is a <b>tie</b>: ${step.candidates.length} pairs share the minimum. Any of them is a valid choice (it may change the final tree). ` : ''}The smallest ${onQ ? `${minName} value` : 'distance'} is <b>${F(step.minValue)}</b> at ${minName}(${A}, ${B}) → join <b>${A}</b> and <b>${B}</b>.`,
    fields: [],
  });

  /* ---------------------------------------------------------------- calc */
  const calc = [];
  if (method === 'upgma' || method === 'wpgma') {
    const hA = step.heights[i]; const hB = step.heights[j];
    calc.push({
      id: 'height', label: `Height of the new node (${esc(step.newLabel)})`,
      expected: step.height, formula: `h = ${d(A, B)} / 2`,
      hint: `h = ${d(A, B)} / 2 = ${F(step.dij)} / 2 = <b>${F(step.height)}</b>`,
    });
    calc.push({
      id: 'bi', label: `Branch length to ${A}`, expected: step.branchI,
      formula: `h − height(${A})`,
      hint: `branch = h − height(${A}) = ${F(step.height)} − ${FP(hA)} = <b>${F(step.branchI)}</b>${step.sizes[i] === 1 ? '<br><span class="muted">A single taxon sits at height 0.</span>' : ''}`,
    });
    calc.push({
      id: 'bj', label: `Branch length to ${B}`, expected: step.branchJ,
      formula: `h − height(${B})`,
      hint: `branch = h − height(${B}) = ${F(step.height)} − ${FP(hB)} = <b>${F(step.branchJ)}</b>${step.sizes[j] === 1 ? '<br><span class="muted">A single taxon sits at height 0.</span>' : ''}`,
    });
  } else if (method === 'nj') {
    if (n === 2) {
      calc.push({ id: 'bi', label: `Branch between ${A} and ${B}`, expected: step.dij, formula: d(A, B), hint: `The last two nodes are joined by one branch of length ${d(A, B)} = <b>${F(step.dij)}</b> (shown split in half on the drawing).` });
    } else {
      calc.push({
        id: 'bi', label: `Branch ${A} → new node u`, expected: step.branchI,
        formula: `${d(A, B)} / 2 + (r(${A}) − r(${B})) / (2(n − 2))`,
        hint: `δ(${A}, u) = ${d(A, B)} / 2 + (r(${A}) − r(${B})) / (2(n − 2))<br>= ${F(step.dij)} / 2 + (${F(step.r[i])} − ${FP(step.r[j])}) / (2 × ${n - 2})<br>= <b>${F(step.branchI)}</b>`,
      });
      calc.push({
        id: 'bj', label: `Branch ${B} → new node u`, expected: step.branchJ,
        formula: `${d(A, B)} − δ(${A}, u)`,
        hint: `δ(${B}, u) = ${d(A, B)} − δ(${A}, u) = ${F(step.dij)} − ${FP(step.branchI)} = <b>${F(step.branchJ)}</b>`,
      });
    }
  } else if (method === 'fm') {
    if (n === 2) {
      calc.push({ id: 'bi', label: `Branch between ${A} and ${B}`, expected: step.dij, formula: d(A, B), hint: `With only two taxa the tree is one branch of length <b>${F(step.dij)}</b>.` });
    } else {
      const rest = step.others.map(k => L[k]).join(', ');
      const avgHint = (x, X) => {
        const terms = step.others.map(k => (step.sizes[k] > 1 ? `${step.sizes[k]}×${FP(step.D[x][k])}` : F(step.D[x][k])));
        const denom = step.restSize;
        return `${d(X, 'R')} = average distance from ${X} to every taxon in R = {${rest}}<br>= (${terms.join(' + ')}) / ${denom}<br>= <b>${F(x === i ? step.dAR : step.dBR)}</b>${step.others.some(k => step.sizes[k] > 1) ? '<br><span class="muted">Merged clusters count once per taxon they contain.</span>' : ''}`;
      };
      calc.push({ id: 'dAR', label: `${d(A, 'R')} — ${A} to the rest`, expected: step.dAR, formula: `average of ${A}'s distances to R = {${rest}}`, hint: avgHint(i, A) });
      calc.push({ id: 'dBR', label: `${d(B, 'R')} — ${B} to the rest`, expected: step.dBR, formula: `average of ${B}'s distances to R = {${rest}}`, hint: avgHint(j, B) });
      calc.push({
        id: 'a', label: `a = node → ${A} (three-point formula)`, expected: step.a,
        formula: `(${d(A, B)} + ${d(A, 'R')} − ${d(B, 'R')}) / 2`,
        hint: `a = (${d(A, B)} + ${d(A, 'R')} − ${d(B, 'R')}) / 2<br>= (${F(step.dij)} + ${F(step.dAR)} − ${FP(step.dBR)}) / 2<br>= <b>${F(step.a)}</b>`,
      });
      calc.push({
        id: 'b', label: `b = node → ${B}`, expected: step.b,
        formula: `${d(A, B)} − a`,
        hint: `b = ${d(A, B)} − a = ${F(step.dij)} − ${FP(step.a)} = <b>${F(step.b)}</b>`,
      });
      if (step.sizes[i] > 1 || step.sizes[j] > 1) {
        if (step.sizes[i] > 1) {
          calc.push({
            id: 'bi', label: `Branch length to ${A} (subtract its depth)`, expected: step.branchI,
            formula: `a − depth(${A})`,
            hint: `${A} already contains taxa below its own node, at an average depth of ${F(step.depths[i])}.<br>branch = a − depth(${A}) = ${F(step.a)} − ${FP(step.depths[i])} = <b>${F(step.branchI)}</b>`,
          });
        }
        if (step.sizes[j] > 1) {
          calc.push({
            id: 'bj', label: `Branch length to ${B} (subtract its depth)`, expected: step.branchJ,
            formula: `b − depth(${B})`,
            hint: `${B} already contains taxa below its own node, at an average depth of ${F(step.depths[j])}.<br>branch = b − depth(${B}) = ${F(step.b)} − ${FP(step.depths[j])} = <b>${F(step.branchJ)}</b>`,
          });
        }
      }
    }
  }
  groups.push({
    id: 'calc', kind: 'calc',
    title: method === 'fm' ? 'Three-point formula & branch lengths' : (method === 'nj' ? 'Branch lengths' : 'Node height & branch lengths'),
    instruction: method === 'fm' && n > 2
      ? `Treat every other taxon as one group R. Compute the averages, then a and b.${step.sizes[i] > 1 || step.sizes[j] > 1 ? ' Subtract the depth already inside a merged cluster to get its branch length.' : ' (A single taxon has depth 0, so its branch length is simply a or b.)'}`
      : method === 'nj'
        ? 'A new internal node u joins the pair. Compute both branch lengths.'
        : 'The new node sits at half the distance between the pair. Branch length = new height − child height.',
    fields: calc,
  });

  /* -------------------------------------------------------------- reduce */
  if (n > 2) {
    const N = esc(step.newLabel);
    const fields = [];
    const rowByK = new Map(step.newRow.map(e => [e.k, e]));
    const ni = step.newIndex;
    const nl = step.nextLabels.map(esc);
    for (let p = 0; p < step.nextLabels.length; p++) {
      for (let q = 0; q < p; q++) {
        const kp = step.order[p]; const kq = step.order[q];
        const involves = kp === null || kq === null;
        if (!involves && !strict) continue;
        const expected = step.nextD[p][q];
        let formula; let hint;
        if (involves) {
          const k = kp === null ? kq : kp;
          const e = rowByK.get(k);
          const K = L[k];
          if (method === 'wpgma') {
            formula = `(${d(A, K)} + ${d(B, K)}) / 2`;
            hint = `${d(N, K)} = (${d(A, K)} + ${d(B, K)}) / 2<br>= (${F(e.dik)} + ${F(e.djk)}) / 2 = <b>${F(e.value)}</b><br><span class="muted">WPGMA: simple average — cluster sizes are ignored.</span>`;
          } else if (method === 'nj') {
            formula = `(${d(A, K)} + ${d(B, K)} − ${d(A, B)}) / 2`;
            hint = `d(u, ${K}) = (${d(A, K)} + ${d(B, K)} − ${d(A, B)}) / 2<br>= (${F(e.dik)} + ${F(e.djk)} − ${FP(step.dij)}) / 2 = <b>${F(e.value)}</b>`;
          } else {
            const sa = step.sizes[i]; const sb = step.sizes[j];
            formula = `(|${A}|·${d(A, K)} + |${B}|·${d(B, K)}) / (|${A}| + |${B}|)`;
            hint = `${d(N, K)} = (|${A}|·${d(A, K)} + |${B}|·${d(B, K)}) / (|${A}| + |${B}|)<br>= (${sa}×${FP(e.dik)} + ${sb}×${FP(e.djk)}) / ${sa + sb} = <b>${F(e.value)}</b>${sa === sb ? '<br><span class="muted">Both clusters have the same size, so this is the plain average.</span>' : `<br><span class="muted">${method === 'upgma' ? 'UPGMA' : 'Distances between clusters'} weight by cluster size (|${A}| = ${sa}, |${B}| = ${sb}) — WPGMA would use the plain average ${F((e.dik + e.djk) / 2)}.</span>`}`;
          }
        } else {
          formula = 'unchanged from the previous matrix';
          hint = `Neither ${nl[p]} nor ${nl[q]} was merged, so copy the old value: <b>${F(expected)}</b>`;
        }
        fields.push({ id: `red-${p}-${q}`, p, q, label: `d(${nl[q]}, ${nl[p]})`, expected, formula, hint, involves });
      }
    }
    groups.push({
      id: 'reduce', kind: 'reduce', title: 'Reduced distance matrix',
      instruction: `Replace ${A} and ${B} by the new cluster ${method === 'nj' ? `u = ${N}` : N} and compute its distance to every other cluster.${strict ? ' (Strict mode: rewrite every cell.)' : ' Unchanged cells are copied for you.'}`,
      fields,
    });
  }
  return groups;
}

/** All numeric fields of a step, flattened in working order. */
export function allFields(groups) {
  return groups.flatMap(g => g.fields.map(f => ({ ...f, group: g.id })));
}
