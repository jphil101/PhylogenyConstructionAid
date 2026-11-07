/**
 * Full worked solution: every step with its matrices, the chosen pair,
 * all calculations with numbers substituted, and the reduced matrix.
 */

import { METHOD_INFO } from './engine.js';
import { buildGroups } from './fields.js';
import { renderMatrix } from './matrix-table.js';
import { esc, fmt, clusterLabel } from './util.js';

export function renderSolutionSteps({ steps, names, method, settings }) {
  const { dp, view, njConvention } = settings;
  const info = METHOD_INFO[method];
  return steps.map((step, k) => {
    const groups = buildGroups(step, { method, dp, njConvention, strict: false });
    const isPair = (a, b) => step.pair && ((step.pair[0] === a && step.pair[1] === b) || (step.pair[0] === b && step.pair[1] === a));
    const isCand = (a, b) => (step.candidates || []).some(c => (c[0] === a && c[1] === b) || (c[0] === b && c[1] === a));
    const parts = [];
    const title = step.kind === 'triple'
      ? 'Final step — join the last three clusters'
      : step.isFinal ? `Final step — join ${esc(step.labels[0])} and ${esc(step.labels[1])} at the root` : `Step ${k + 1} — ${step.n} clusters`;
    const gist = step.kind === 'triple'
      ? step.triple.map(t => `${esc(step.labels[t.x])} ${fmt(t.value, dp)}`).join(' · ')
      : `join ${esc(step.labels[step.pair[0]])} + ${esc(step.labels[step.pair[1]])} · branches ${fmt(step.branchI, dp)} / ${fmt(step.branchJ, dp)}`;
    const head = `<summary class="sol-step-head"><span class="sol-step-num">${step.isFinal ? '★' : k + 1}</span><h4>${title}</h4><span class="sol-gist">${gist}</span></summary>`;

    const onQ = method === 'nj' && step.n > 2 && step.kind !== 'triple';
    const dTable = renderMatrix({
      labels: step.labels, members: step.members, names, D: step.D, dp, view, corner: 'd',
      cell: (hi, lo) => ({ cls: !onQ && isPair(hi, lo) ? 'mx-min' : (!onQ && isCand(hi, lo) ? 'mx-tie' : '') }),
      extraCol: onQ ? { title: 'r = Σ row', cell: i => `<b>${fmt(step.r[i], dp)}</b>` } : null,
    });
    parts.push(`<div class="sol-block"><div class="sol-label">Distance matrix${onQ ? ' and net divergence r' : ''}</div>${dTable}</div>`);

    if (onQ) {
      const Mx = njConvention === 'M' ? step.M : step.Q;
      const qName = njConvention === 'M' ? 'M' : 'Q';
      const qTable = renderMatrix({
        labels: step.labels, members: step.members, names, D: Mx, dp, view, corner: qName,
        cell: (hi, lo) => ({ cls: isPair(hi, lo) ? 'mx-min' : (isCand(hi, lo) ? 'mx-tie' : '') }),
      });
      const formula = njConvention === 'M' ? 'M(i, j) = d(i, j) − (r(i) + r(j)) / (n − 2)' : 'Q(i, j) = (n − 2)·d(i, j) − r(i) − r(j)';
      parts.push(`<div class="sol-block"><div class="sol-label">${qName}-matrix <span class="muted">${formula}, n = ${step.n}</span></div>${qTable}</div>`);
    }

    const gPair = groups.find(g => g.id === 'pair');
    if (gPair && step.n > 2) parts.push(`<div class="sol-pair">➜ ${gPair.hint}</div>`);

    const calc = groups.find(g => g.id === 'calc' || g.id === 'final');
    if (calc && calc.fields.length) {
      parts.push(`<div class="sol-block"><div class="sol-label">${calc.title}</div><ul class="sol-calcs">${calc.fields.map(f => `<li><div class="sol-calc-label">${f.label}</div><div class="sol-calc-math">${f.hint}</div></li>`).join('')}</ul></div>`);
    }

    const red = groups.find(g => g.id === 'reduce');
    if (red) {
      parts.push(`<div class="sol-block"><div class="sol-label">New distances to ${esc(step.newLabel)}</div><ul class="sol-calcs">${red.fields.map(f => `<li><div class="sol-calc-label">${f.label}</div><div class="sol-calc-math">${f.hint}</div></li>`).join('')}</ul></div>`);
      const nextMembers = step.order.map(o => (o === null ? step.members[step.pair[0]].concat(step.members[step.pair[1]]) : step.members[o]));
      const nTable = renderMatrix({
        labels: step.nextLabels, members: nextMembers, names, D: step.nextD, dp, view, corner: 'd′',
        cell: (hi, lo) => ({ cls: step.order[hi] === null || step.order[lo] === null ? 'mx-new' : '' }),
      });
      parts.push(`<div class="sol-block"><div class="sol-label">Reduced matrix (new row highlighted)</div>${nTable}</div>`);
    }
    if (step.tie) parts.push(`<div class="sol-note">⚖️ Tie: ${step.candidates.length} pairs share the minimum value ${fmt(step.minValue, dp)}. This walkthrough follows the pair you chose on the practice board (or the first tied pair); another choice can give a different tree.</div>`);
    return `<details class="sol-step" ${k === 0 ? 'open' : ''} aria-label="${esc(info.short)} ${title}">${head}<div class="sol-step-body">${parts.join('')}</div></details>`;
  }).join('');
}

/** Observed vs tree distances table with residual colouring. */
export function renderFitTable({ names, D, P, dp }) {
  const n = names.length;
  let rows = '';
  for (let i = 1; i < n; i++) {
    for (let j = 0; j < i; j++) {
      const e = D[i][j] - P[i][j];
      const bad = Math.abs(e) > 1e-6;
      rows += `<tr><td>${clusterLabel(names[j], [j], names)} – ${clusterLabel(names[i], [i], names)}</td><td>${fmt(D[i][j], dp)}</td><td>${fmt(P[i][j], dp)}</td><td class="${bad ? (Math.abs(e) > 0.1 * Math.max(1, D[i][j]) ? 'resid-big' : 'resid-small') : 'resid-zero'}">${bad ? fmt(e, dp) : '0'}</td></tr>`;
    }
  }
  return `<div class="mx-scroll"><table class="fit-table"><thead><tr><th>Pair</th><th>Observed d</th><th>Tree distance</th><th>Residual</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}
