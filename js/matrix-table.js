/**
 * Renders a distance-like matrix as an HTML table.
 * Cell contents are customisable so the same renderer serves the read-only
 * solution view, the clickable "choose a pair" view and the editable practice grids.
 */

import { esc, fmt, clusterLabel } from './util.js';

/**
 * opts: {
 *   labels, members, names, D (may be null when every cell is custom), dp,
 *   view: 'lower' | 'full',
 *   cell(i, j) -> { html?, cls?, attrs? } | null   (only called for off-diagonal shown cells)
 *   extraCol?: { title, cell(i) -> html }
 *   caption?, cls?, corner?
 * }
 */
export function renderMatrix(opts) {
  const { labels, members, names, D, dp = 3, view = 'lower' } = opts;
  const n = labels.length;
  const head = labels.map((l, j) => `<th class="mx-col" scope="col">${clusterLabel(l, members[j], names)}</th>`).join('');
  const extraHead = opts.extraCol ? `<th class="mx-extra-h" scope="col">${opts.extraCol.title}</th>` : '';
  let rows = '';
  for (let i = 0; i < n; i++) {
    let cells = '';
    for (let j = 0; j < n; j++) {
      if (i === j) { cells += '<td class="mx-diag">0</td>'; continue; }
      const shown = view === 'full' || j < i;
      if (!shown) { cells += '<td class="mx-blank"></td>'; continue; }
      const custom = opts.cell ? opts.cell(Math.max(i, j), Math.min(i, j), i, j) : null;
      const value = D ? fmt(D[i][j], dp) : '';
      const html = custom && custom.html !== undefined ? custom.html : esc(value);
      const cls = `mx-cell ${custom && custom.cls ? custom.cls : ''} ${view === 'full' && j > i ? 'mx-upper' : ''}`;
      const attrs = custom && custom.attrs ? custom.attrs : '';
      cells += `<td class="${cls}" ${attrs}>${html}</td>`;
    }
    const extra = opts.extraCol ? `<td class="mx-extra">${opts.extraCol.cell(i)}</td>` : '';
    rows += `<tr><th class="mx-row" scope="row">${clusterLabel(labels[i], members[i], names)}</th>${cells}${extra}</tr>`;
  }
  return `<div class="mx-scroll"><table class="mx ${opts.cls || ''}">${opts.caption ? `<caption>${opts.caption}</caption>` : ''}<thead><tr><th class="mx-corner">${opts.corner || ''}</th>${head}${extraHead}</tr></thead><tbody>${rows}</tbody></table></div>`;
}
