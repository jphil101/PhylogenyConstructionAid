/** Small shared helpers for the UI. */

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/** Format a number with up to `dp` decimals, trimming trailing zeros. */
export function fmt(x, dp = 3) {
  if (x === null || x === undefined || Number.isNaN(x)) return '';
  if (!Number.isFinite(x)) return x > 0 ? '∞' : '−∞';
  let v = Number(Number(x).toFixed(dp));
  if (Object.is(v, -0)) v = 0;
  return String(v).replace('-', '−');
}

/** Same as fmt but wraps negatives in parentheses — for substituting into formulas. */
export function fmtP(x, dp = 3) {
  const s = fmt(x, dp);
  return x < 0 ? `(${s})` : s;
}

/** Categorical palette for taxa (works on light and dark backgrounds). */
export const TAXON_COLORS = [
  '#2563eb', '#dc2626', '#059669', '#d97706', '#7c3aed', '#db2777',
  '#0891b2', '#65a30d', '#ea580c', '#4f46e5', '#0d9488', '#be123c',
  '#9333ea', '#ca8a04', '#0284c7', '#16a34a',
];
export const taxonColor = i => TAXON_COLORS[i % TAXON_COLORS.length];

export function chip(name, i) {
  return `<span class="taxon-chip" style="--chip:${taxonColor(i)}">${esc(name)}</span>`;
}

/** Cluster label with coloured dots for each member taxon. */
export function clusterLabel(label, members, names) {
  if (members.length === 1) return chip(names[members[0]], members[0]);
  const dots = members.map(m => `<i class="mdot" style="--chip:${taxonColor(m)}" title="${esc(names[m])}"></i>`).join('');
  return `<span class="cluster-label" title="${esc(members.map(m => names[m]).join(', '))}"><span class="cl-text">${esc(label)}</span><span class="cl-dots">${dots}</span></span>`;
}

export function download(filename, content, type = 'text/plain') {
  const blob = content instanceof Blob ? content : new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch {
    const ta = document.createElement('textarea');
    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { ok = false; }
    ta.remove();
    return ok;
  }
}

export function safeStorage() {
  return {
    get(k) { try { return localStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch { /* ignore */ } },
  };
}

/** base64url helpers for share links */
export function encodeState(obj) {
  const json = JSON.stringify(obj);
  return btoa(unescape(encodeURIComponent(json))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function decodeState(str) {
  const b64 = str.replace(/-/g, '+').replace(/_/g, '/');
  return JSON.parse(decodeURIComponent(escape(atob(b64))));
}
