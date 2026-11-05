/**
 * SVG tree renderer.
 *   Rectangular phylogram / ultrametric dendrogram / cladogram (works for forests too)
 *   Radial (equal-angle) unrooted layout
 * Colours come from a palette so the same code renders on-screen (CSS variables,
 * follows light/dark theme) and for export (literal colours).
 */

import { rectangularLayout, radialLayout, midpointRoot, isLeaf } from './tree.js';
import { esc, fmt, taxonColor } from './util.js';

export const SCREEN_PALETTE = {
  edge: 'var(--tree-edge)', edgeNew: 'var(--tree-new)', edgeNeg: 'var(--danger)', text: 'var(--text-main)',
  muted: 'var(--text-muted)', label: 'var(--tree-label)', bg: 'transparent', node: 'var(--tree-node)', axis: 'var(--border-color)',
};
export const EXPORT_PALETTE = {
  edge: '#334155', edgeNew: '#059669', edgeNeg: '#dc2626', text: '#0f172a',
  muted: '#64748b', label: '#1d4ed8', bg: '#ffffff', node: '#475569', axis: '#cbd5e1',
};

function niceStep(range, target = 5) {
  if (range <= 0) return 1;
  const raw = range / target;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const norm = raw / mag;
  return (norm < 1.5 ? 1 : norm < 3 ? 2 : norm < 7 ? 5 : 10) * mag;
}

function textWidth(s, px = 13) { return String(s).length * px * 0.62; }

/** Collect node ids in the subtree of `id`. */
function subtreeIds(tree, id, out = new Set()) {
  out.add(id);
  tree.nodes[id].children.forEach(c => subtreeIds(tree, c, out));
  return out;
}

/**
 * opts: {
 *   tree, roots?, layout: 'rect'|'radial'|'clado', rootMode: 'asis'|'midpoint', ultrametric: bool,
 *   totalHeight, showLengths, showHeights, dp, highlightNode, width, compact, palette, title
 * }
 * Returns an SVG string.
 */
export function renderTreeSVG(opts) {
  const P = opts.palette || SCREEN_PALETTE;
  let tree = opts.tree;
  let roots = opts.roots || [tree.root];
  const complete = roots.length === 1 && roots[0] === tree.root && tree.root !== null;
  let layout = opts.layout || 'rect';
  if (!complete && layout === 'radial') layout = 'rect';

  if (complete && opts.rootMode === 'midpoint' && !tree.rooted) {
    tree = midpointRoot(tree);
    roots = [tree.root];
  }
  const highlight = opts.highlightNode !== null && opts.highlightNode !== undefined && tree.nodes[opts.highlightNode]
    ? subtreeIds(tree, opts.highlightNode) : new Set();

  if (layout === 'radial') return radialSVG(tree, opts, P, highlight);
  return rectSVG(tree, roots, opts, P, highlight, layout);
}

function rectSVG(tree, roots, opts, P, highlight, layout) {
  const dp = opts.dp ?? 3;
  const compact = !!opts.compact;
  const mode = layout === 'clado' ? 'cladogram' : (opts.ultrametric ? 'ultrametric' : 'phylogram');
  const { pos, maxX, rows } = rectangularLayout(tree, roots, mode, { totalHeight: opts.totalHeight });
  const rowH = compact ? 24 : 34;
  const fs = compact ? 11 : 13;
  const leafNames = tree.nodes.filter(isLeaf).map(nd => nd.name);
  const labelW = Math.max(...leafNames.map(n => textWidth(n, fs))) + 22;
  const W = Math.max(compact ? 260 : 420, opts.width || 720);
  const left = compact ? 14 : 24;
  const top = compact ? 14 : 22;
  const axisH = mode === 'cladogram' ? 0 : (compact ? 26 : 40);
  const plotW = Math.max(60, W - left - labelW - 10);
  const sx = maxX > 0 ? plotW / maxX : 0;
  const H = top + Math.max(1, rows) * rowH + axisH + 6;
  const X = x => left + x * sx;
  const Y = y => top + y * rowH + rowH / 2 - (compact ? 4 : 6);

  const parts = [];
  const edge = (x1, y1, x2, y2, cls, neg, isNew) => {
    const stroke = neg ? P.edgeNeg : isNew ? P.edgeNew : P.edge;
    const w = isNew ? 3 : 2;
    parts.push(`<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" style="stroke:${stroke};stroke-width:${w};stroke-linecap:round${neg ? ';stroke-dasharray:5 4' : ''}" class="${cls}"/>`);
  };

  const drawn = new Set();
  const draw = id => {
    if (drawn.has(id)) return;
    drawn.add(id);
    const nd = tree.nodes[id];
    const p = pos.get(id);
    if (nd.children.length) {
      const ys = nd.children.map(c => pos.get(c).y);
      edge(X(p.x), Y(Math.min(...ys)), X(p.x), Y(Math.max(...ys)), 'tv-v', false, highlight.has(id));
      for (const c of nd.children) {
        const cp = pos.get(c);
        const cn = tree.nodes[c];
        const neg = cn.length < -1e-9;
        edge(X(p.x), Y(cp.y), X(cp.x), Y(cp.y), 'tv-h', neg, highlight.has(id));
        if (opts.showLengths !== false && cn.length !== null && cn.length !== undefined) {
          const mx = (X(p.x) + X(cp.x)) / 2;
          const txt = fmt(cn.length, dp);
          parts.push(`<text x="${mx.toFixed(1)}" y="${(Y(cp.y) - 6).toFixed(1)}" text-anchor="middle" style="fill:${neg ? P.edgeNeg : P.label};font-size:${fs - 1}px;font-weight:600;font-family:JetBrains Mono,monospace">${esc(txt)}</text>`);
        }
        draw(c);
      }
      parts.push(`<circle cx="${X(p.x).toFixed(1)}" cy="${Y(p.y).toFixed(1)}" r="${compact ? 2.5 : 3.5}" style="fill:${highlight.has(id) ? P.edgeNew : P.node}"/>`);
      if (opts.showHeights && opts.ultrametric && nd.height !== null && nd.height !== undefined) {
        parts.push(`<text x="${(X(p.x) - 6).toFixed(1)}" y="${(Y(p.y) + 14).toFixed(1)}" text-anchor="end" style="fill:${P.muted};font-size:${fs - 2}px;font-family:JetBrains Mono,monospace">h=${esc(fmt(nd.height, dp))}</text>`);
      }
    } else {
      const color = taxonColor(id);
      parts.push(`<circle cx="${X(p.x).toFixed(1)}" cy="${Y(p.y).toFixed(1)}" r="${compact ? 4 : 5.5}" style="fill:${color}"/>`);
      parts.push(`<text x="${(X(p.x) + 10).toFixed(1)}" y="${(Y(p.y) + fs * 0.36).toFixed(1)}" style="fill:${P.text};font-size:${fs}px;font-weight:700;font-family:Plus Jakarta Sans,system-ui,sans-serif">${esc(nd.name)}</text>`);
    }
  };
  roots.forEach(r => {
    const p = pos.get(r);
    if (tree.nodes[r].children.length && complete(tree, roots)) {
      edge(X(p.x) - 10, Y(p.y), X(p.x), Y(p.y), 'tv-root', false, false); // root stub
    }
    draw(r);
  });

  // Axis / scale bar
  if (mode === 'ultrametric' && maxX > 0) {
    const ay = top + rows * rowH + 8;
    const step = niceStep(maxX, compact ? 3 : 6);
    parts.push(`<line x1="${X(0)}" y1="${ay}" x2="${X(maxX)}" y2="${ay}" style="stroke:${P.axis};stroke-width:1.5"/>`);
    for (let h = 0; h <= maxX + 1e-9; h += step) {
      const x = X(maxX - h);
      parts.push(`<line x1="${x.toFixed(1)}" y1="${ay}" x2="${x.toFixed(1)}" y2="${ay + 5}" style="stroke:${P.axis};stroke-width:1.5"/>`);
      parts.push(`<text x="${x.toFixed(1)}" y="${ay + 17}" text-anchor="middle" style="fill:${P.muted};font-size:${fs - 2}px;font-family:JetBrains Mono,monospace">${fmt(h, 3)}</text>`);
    }
    if (!compact) parts.push(`<text x="${X(maxX) + 8}" y="${ay + 17}" style="fill:${P.muted};font-size:${fs - 2}px;font-family:Plus Jakarta Sans,system-ui,sans-serif">height</text>`);
  } else if (mode === 'phylogram' && maxX > 0) {
    const ay = top + rows * rowH + 10;
    const len = niceStep(maxX, 4);
    parts.push(`<line x1="${X(0)}" y1="${ay}" x2="${X(len)}" y2="${ay}" style="stroke:${P.muted};stroke-width:2"/>`);
    parts.push(`<line x1="${X(0)}" y1="${ay - 4}" x2="${X(0)}" y2="${ay + 4}" style="stroke:${P.muted};stroke-width:2"/>`);
    parts.push(`<line x1="${X(len)}" y1="${ay - 4}" x2="${X(len)}" y2="${ay + 4}" style="stroke:${P.muted};stroke-width:2"/>`);
    parts.push(`<text x="${((X(0) + X(len)) / 2).toFixed(1)}" y="${ay + 16}" text-anchor="middle" style="fill:${P.muted};font-size:${fs - 2}px;font-family:JetBrains Mono,monospace">${fmt(len, 3)}</text>`);
  }

  const bg = P.bg && P.bg !== 'transparent' ? `<rect width="100%" height="100%" fill="${P.bg}"/>` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H.toFixed(0)}" width="${W}" height="${H.toFixed(0)}" role="img" aria-label="${esc(opts.title || 'Phylogenetic tree')}" class="tree-svg">${bg}${parts.join('')}</svg>`;
}

function complete(tree, roots) { return roots.length === 1 && roots[0] === tree.root; }

function radialSVG(tree, opts, P, highlight) {
  const dp = opts.dp ?? 3;
  const pos = radialLayout(tree);
  const fs = opts.compact ? 11 : 13;
  const W = Math.max(320, opts.width || 720);
  const leafIds = tree.nodes.filter(isLeaf).map(nd => nd.id);
  const labelPad = Math.max(...leafIds.map(id => textWidth(tree.nodes[id].name, fs))) + 16;
  let minX = Infinity; let maxX = -Infinity; let minY = Infinity; let maxY = -Infinity;
  for (const [, p] of pos) { minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y); }
  const spanX = Math.max(1e-9, maxX - minX); const spanY = Math.max(1e-9, maxY - minY);
  const availW = W - 2 * labelPad;
  const maxH = Math.min(W * 0.8, opts.compact ? 360 : 560);
  const s = Math.min(availW / spanX, (maxH - 2 * 34) / spanY);
  const H = spanY * s + 2 * 34 + 10;
  const ox = W / 2 - ((minX + maxX) / 2) * s;
  const oy = H / 2 - ((minY + maxY) / 2) * s;
  const X = x => ox + x * s; const Y = y => oy + y * s;
  const parts = [];
  for (const nd of tree.nodes) {
    if (nd.removed || nd.parent === null || nd.parent === undefined || !pos.has(nd.id)) continue;
    const a = pos.get(nd.parent); const b = pos.get(nd.id);
    const neg = nd.length < -1e-9;
    const isNew = highlight.has(nd.parent);
    const stroke = neg ? P.edgeNeg : isNew ? P.edgeNew : P.edge;
    parts.push(`<line x1="${X(a.x).toFixed(1)}" y1="${Y(a.y).toFixed(1)}" x2="${X(b.x).toFixed(1)}" y2="${Y(b.y).toFixed(1)}" style="stroke:${stroke};stroke-width:${isNew ? 3 : 2};stroke-linecap:round${neg ? ';stroke-dasharray:5 4' : ''}"/>`);
    if (opts.showLengths !== false) {
      const mx = (X(a.x) + X(b.x)) / 2; const my = (Y(a.y) + Y(b.y)) / 2;
      const ang = Math.atan2(Y(b.y) - Y(a.y), X(b.x) - X(a.x));
      const nx = -Math.sin(ang) * 9; const ny = Math.cos(ang) * 9;
      parts.push(`<text x="${(mx + nx).toFixed(1)}" y="${(my + ny + 4).toFixed(1)}" text-anchor="middle" style="fill:${neg ? P.edgeNeg : P.label};font-size:${fs - 1}px;font-weight:600;font-family:JetBrains Mono,monospace">${esc(fmt(nd.length, dp))}</text>`);
    }
  }
  for (const nd of tree.nodes) {
    if (nd.removed || !pos.has(nd.id)) continue;
    const p = pos.get(nd.id);
    if (isLeaf(nd)) {
      const ang = p.angle;
      const right = Math.cos(ang) >= 0;
      const lx = X(p.x) + Math.cos(ang) * 10; const ly = Y(p.y) + Math.sin(ang) * 10 + fs * 0.36;
      parts.push(`<circle cx="${X(p.x).toFixed(1)}" cy="${Y(p.y).toFixed(1)}" r="5.5" style="fill:${taxonColor(nd.id)}"/>`);
      parts.push(`<text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="${right ? 'start' : 'end'}" style="fill:${P.text};font-size:${fs}px;font-weight:700;font-family:Plus Jakarta Sans,system-ui,sans-serif">${esc(nd.name)}</text>`);
    } else {
      parts.push(`<circle cx="${X(p.x).toFixed(1)}" cy="${Y(p.y).toFixed(1)}" r="3.5" style="fill:${P.node}"/>`);
    }
  }
  const bg = P.bg && P.bg !== 'transparent' ? `<rect width="100%" height="100%" fill="${P.bg}"/>` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H.toFixed(0)}" width="${W}" height="${H.toFixed(0)}" role="img" aria-label="${esc(opts.title || 'Unrooted phylogenetic tree')}" class="tree-svg">${bg}${parts.join('')}</svg>`;
}

/** Rasterise an SVG string to a PNG blob (2× for crisp output). */
export function svgToPngBlob(svgString, scale = 2) {
  return new Promise((resolve, reject) => {
    const m = svgString.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/);
    const w = m ? Number(m[1]) : 800; const h = m ? Number(m[2]) : 600;
    const img = new Image();
    const url = URL.createObjectURL(new Blob([svgString], { type: 'image/svg+xml' }));
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = w * scale; c.height = h * scale;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      c.toBlob(b => (b ? resolve(b) : reject(new Error('PNG export failed'))), 'image/png');
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Could not render SVG')); };
    img.src = url;
  });
}
