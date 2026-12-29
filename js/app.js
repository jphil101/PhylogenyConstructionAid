/**
 * Phylogeny Construction Aid — main controller.
 */

import { runMethod, forestAfter, METHOD_INFO } from './engine.js';
import { toNewick, patristicMatrix, fitStatistics, robinsonFoulds, hasNegativeBranches, midpointRoot } from './tree.js';
import { renderTreeSVG, EXPORT_PALETTE, svgToPngBlob } from './tree-view.js';
import { PracticeBoard } from './practice.js';
import { renderSolutionSteps, renderFitTable } from './solution.js';
import { PRESETS } from './presets.js';
import {
  parseMatrixText, parseSequences, distanceMatrixFromSequences, checkMatrix, metricCheck,
  ultrametricCheck, additiveCheck, randomMatrix, defaultNames, DISTANCE_MODELS,
} from './distances.js';
import { esc, fmt, chip, taxonColor, download, copyText, safeStorage, encodeState, decodeState } from './util.js';
import { initTutorial } from './tutorial-steps.js';

const $ = id => document.getElementById(id);
const store = safeStorage();
const METHODS = ['upgma', 'wpgma', 'nj', 'fm'];

const BANNERS = {
  upgma: 'Rooted, clock-like tree · join the closest pair · new distances are <b>size-weighted</b> averages.',
  wpgma: 'Rooted, clock-like tree · join the closest pair · new distances are <b>plain</b> averages of the two clusters.',
  nj: 'Unrooted tree, no clock · join the pair with the <b>smallest Q</b> (not the smallest d) · last three meet at one node.',
  fm: 'Unrooted tree · join the closest pair · <b>three-point formula</b> against the rest (R) · last three meet at one node.',
};

class App {
  constructor() {
    this.method = 'upgma';
    this.names = [];
    this.D = [];
    this.valid = false;
    this.progress = { done: 0, total: 0, lastNode: null };
    this.settings = this.readSettings();
    this.restoreSettings();

    this.practice = new PracticeBoard({
      els: {
        stepper: $('stepper'), card: $('step-card'), hint: $('hint-box'), stats: $('practice-stats'),
        roughNotes: $('rough-notes'), roughStep: $('rough-step'), activeField: $('active-field'),
        calcInput: $('calc-input'), calcResult: $('calc-result'), calcUse: $('calc-use'),
      },
      toast: (m, t) => this.toast(m, t),
      onProgress: (done, total, lastNode) => { this.progress = { done, total, lastNode }; this.renderTree(); },
      onComplete: () => this.renderTree(),
    });

    this.populatePresets();
    this.bind();

    if (!this.loadFromHash()) this.loadPreset(PRESETS[0], { quiet: true });
    this.tutorial = initTutorial();
    window.phyloTutorial = this.tutorial;
  }

  /* ---------------------------------------------------------------- settings */

  readSettings() {
    return {
      dp: Number($('set-dp').value),
      tol: Number($('set-tol').value),
      njConvention: $('set-nj').value,
      labelStyle: $('set-labels').value,
      view: $('set-view').value,
      strict: $('set-strict').checked,
    };
  }

  restoreSettings() {
    try {
      const s = JSON.parse(store.get('phylo-aid:settings') || 'null');
      if (!s) return;
      if (s.dp) $('set-dp').value = String(s.dp);
      if (s.tol) $('set-tol').value = String(s.tol);
      if (s.njConvention) $('set-nj').value = s.njConvention;
      if (s.labelStyle) $('set-labels').value = s.labelStyle;
      if (s.view) $('set-view').value = s.view;
      $('set-strict').checked = !!s.strict;
      this.settings = this.readSettings();
    } catch { /* ignore */ }
  }

  onSettingsChange() {
    this.settings = this.readSettings();
    store.set('phylo-aid:settings', JSON.stringify(this.settings));
    if (this.valid) this.practice.updateSettings(this.settings);
    this.refreshOutputs();
  }

  /* ---------------------------------------------------------------- binding */

  bind() {
    document.querySelectorAll('input[name="method"]').forEach(r => r.addEventListener('change', () => {
      if (r.checked) this.setMethod(r.value);
    }));

    $('preset-select').addEventListener('change', e => {
      const p = PRESETS.find(x => x.id === e.target.value);
      if (p) this.loadPreset(p);
      e.target.value = '';
    });

    $('btn-theme').addEventListener('click', () => this.toggleTheme());

    // tabs
    document.querySelectorAll('.tab').forEach(t => t.addEventListener('click', () => this.showTab(t.dataset.tab)));

    // matrix editor
    $('btn-taxa-minus').addEventListener('click', () => this.resize(this.names.length - 1));
    $('btn-taxa-plus').addEventListener('click', () => this.resize(this.names.length + 1));
    document.querySelectorAll('[data-random]').forEach(b => b.addEventListener('click', () => {
      const { names, D } = randomMatrix(this.names.length || 5, b.dataset.random);
      this.setMatrix(names, D, { label: `Random ${b.dataset.random} matrix` });
      this.toast(`New random ${b.dataset.random} matrix with ${names.length} taxa.`, 'info');
    }));
    $('btn-quick-random').addEventListener('click', () => {
      // clock-like for UPGMA/WPGMA, tree-like for NJ/FM: the methods' natural practice cases
      const kind = METHOD_INFO[this.method].rooted ? 'ultrametric' : 'additive';
      const { names, D } = randomMatrix(this.names.length || 5, kind);
      this.setMatrix(names, D, { label: `Random ${kind} matrix` });
      this.toast(`New random ${kind} problem with ${names.length} taxa. (Change the size or type under 🔢 Problem.)`, 'info');
    });
    $('btn-clear-matrix').addEventListener('click', () => {
      const n = this.names.length;
      this.setMatrix(this.names, Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 0 : NaN))), { label: 'Custom matrix' });
    });
    const ed = $('matrix-editor');
    ed.addEventListener('input', e => this.onEditorInput(e));
    ed.addEventListener('keydown', e => this.onEditorKey(e));

    // sequences
    $('btn-seq-compute').addEventListener('click', () => this.computeFromSequences());

    // paste
    $('btn-paste-import').addEventListener('click', () => {
      try {
        const { names, D } = parseMatrixText($('paste-input').value);
        if (names.length < 3) throw new Error('Need at least 3 taxa.');
        if (names.length > 12) throw new Error('At most 12 taxa are supported.');
        this.setMatrix(names, D, { label: 'Imported matrix' });
        this.showTab('matrix');
        this.toast(`Imported a ${names.length}×${names.length} matrix.`, 'success');
      } catch (err) { this.toast(err.message, 'error'); }
    });
    $('btn-export-csv').addEventListener('click', () => {
      const rows = [[''].concat(this.names)].concat(this.names.map((nm, i) => [nm].concat(this.D[i].map(v => (Number.isFinite(v) ? v : '')))));
      download('distance-matrix.csv', rows.map(r => r.join(',')).join('\n'), 'text/csv');
    });

    // settings
    ['set-dp', 'set-tol', 'set-nj', 'set-labels', 'set-view', 'set-strict'].forEach(id => $(id).addEventListener('change', () => this.onSettingsChange()));

    // actions
    $('btn-restart').addEventListener('click', () => { if (this.valid) { this.startPractice(); this.toast('Practice restarted from step 1.', 'info'); } });
    $('btn-solution').addEventListener('click', () => this.toggleSection('solution'));
    $('btn-solution-close').addEventListener('click', () => this.toggleSection('solution', false));
    $('btn-compare').addEventListener('click', () => this.toggleSection('compare'));
    $('btn-compare-close').addEventListener('click', () => this.toggleSection('compare', false));
    $('btn-disclaimer-compare').addEventListener('click', () => this.toggleSection('compare', true));
    $('btn-report').addEventListener('click', () => this.copyReport());
    $('btn-share').addEventListener('click', () => this.share());
    const toggle = (btnId, panelId) => $(btnId).addEventListener('click', () => {
      const open = $(panelId).classList.toggle('hidden') === false;
      $(btnId).setAttribute('aria-expanded', String(open));
      $(btnId).classList.toggle('btn-active', open);
    });
    toggle('btn-settings', 'settings-panel');
    toggle('btn-tree-options', 'tree-options');
    $('btn-sol-expand').addEventListener('click', () => {
      const steps = [...document.querySelectorAll('#sol-steps details.sol-step')];
      const open = !steps.every(d => d.open);
      steps.forEach(d => { d.open = open; });
      $('btn-sol-expand').textContent = open ? 'Collapse all steps' : 'Expand all steps';
    });

    // tree options
    ['tv-layout', 'tv-root', 'tv-lengths', 'tv-heights'].forEach(id => $(id).addEventListener('change', () => { this.renderTree(); this.refreshOutputs(); }));
    $('btn-newick').addEventListener('click', () => this.copyNewick());
    $('btn-svg').addEventListener('click', () => this.exportTree('svg'));
    $('btn-png').addEventListener('click', () => this.exportTree('png'));

    let t;
    window.addEventListener('resize', () => { clearTimeout(t); t = setTimeout(() => { this.renderTree(); this.refreshOutputs(); }, 150); });
    window.addEventListener('hashchange', () => this.loadFromHash());
  }

  /* ---------------------------------------------------------------- method */

  setMethod(m, { quiet = false } = {}) {
    this.method = m;
    const radio = document.querySelector(`input[name="method"][value="${m}"]`);
    if (radio) radio.checked = true;
    const info = METHOD_INFO[m];
    $('method-badge').textContent = info.long;
    $('method-text').innerHTML = BANNERS[m];
    $('disclaimer').classList.toggle('hidden', !(m === 'upgma' || m === 'wpgma'));
    $('set-nj-wrap').classList.toggle('hidden', m !== 'nj');
    $('tv-root-wrap').classList.toggle('hidden', info.rooted);
    $('tv-heights-wrap').classList.toggle('hidden', !info.rooted);
    document.body.dataset.method = m;
    if (this.valid) this.startPractice();
    if (!quiet) this.toast(`Switched to ${info.name}. Practice restarted.`, 'info');
  }

  /* ---------------------------------------------------------------- matrix */

  setMatrix(names, D, { keepPractice = false, label } = {}) {
    if (label !== undefined) this.problemName = label;
    this.names = names.slice();
    this.D = D.map(r => r.slice());
    this.renderEditor();
    this.validate();
    if (!keepPractice) this.startPractice();
  }

  resize(n) {
    if (n < 3) { this.toast('You need at least 3 taxa.', 'warning'); return; }
    if (n > 12) { this.toast('At most 12 taxa — matrices get very large by hand!', 'warning'); return; }
    const names = defaultNames(Math.max(n, 26)).slice(0, n);
    const nm = Array.from({ length: n }, (_, i) => this.names[i] ?? this.uniqueName(names[i]));
    const D = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 0 : (this.D[i] && this.D[i][j] !== undefined ? this.D[i][j] : NaN))));
    const grew = n > this.names.length;
    this.setMatrix(nm, D, { label: this.editedLabel() });
    if (grew) this.toast(`Added taxon ${nm[n - 1]} — fill in its row to continue.`, 'info');
  }

  editedLabel() {
    const n = this.problemName || 'Custom matrix';
    return n.endsWith('(edited)') || n === 'Custom matrix' ? n : `${n} (edited)`;
  }

  updateProblemSummary() {
    const n = this.names.length;
    const list = this.names.length <= 8 ? this.names.join(', ') : `${this.names.slice(0, 7).join(', ')}, …`;
    $('problem-summary').innerHTML = `<b>${esc(this.problemName || 'Custom matrix')}</b> · ${n} taxa <span class="muted">(${esc(list)})</span>${this.valid ? '' : ' · <span class="neg-note">needs fixing</span>'}`;
  }

  uniqueName(base) {
    let name = base; let k = 2;
    while (this.names.includes(name)) name = `${base}${k++}`;
    return name;
  }

  renderEditor() {
    const n = this.names.length;
    $('taxa-count').textContent = String(n);
    let html = '<table class="mx mx-editor"><thead><tr><th class="mx-corner"></th>';
    for (let j = 0; j < n; j++) html += `<th class="mx-col">${chip(this.names[j], j)}</th>`;
    html += '</tr></thead><tbody>';
    for (let i = 0; i < n; i++) {
      html += `<tr><th class="mx-row"><input class="name-input" data-name="${i}" value="${esc(this.names[i])}" aria-label="Name of taxon ${i + 1}" maxlength="16" spellcheck="false" style="--chip:${taxonColor(i)}" /></th>`;
      for (let j = 0; j < n; j++) {
        if (i === j) html += '<td class="mx-diag">0</td>';
        else if (j < i) {
          const v = this.D[i][j];
          html += `<td class="mx-cell"><input class="d-input" data-i="${i}" data-j="${j}" value="${Number.isFinite(v) ? v : ''}" inputmode="decimal" aria-label="Distance ${esc(this.names[i])}–${esc(this.names[j])}" autocomplete="off" /></td>`;
        } else {
          const v = this.D[j][i];
          html += `<td class="mx-mirror" data-mi="${j}" data-mj="${i}">${Number.isFinite(v) ? esc(fmt(v, 6)) : '·'}</td>`;
        }
      }
      html += '</tr>';
    }
    html += '</tbody></table>';
    $('matrix-editor').innerHTML = `<div class="mx-scroll">${html}</div>`;
  }

  onEditorInput(e) {
    const t = e.target;
    if (t.classList.contains('d-input')) {
      const i = Number(t.dataset.i); const j = Number(t.dataset.j);
      const v = t.value.trim() === '' ? NaN : Number(t.value.replace(',', '.'));
      this.D[i][j] = this.D[j][i] = v;
      t.classList.toggle('is-bad', t.value.trim() !== '' && (!Number.isFinite(v) || v < 0));
      const m = $('matrix-editor').querySelector(`[data-mi="${j}"][data-mj="${i}"]`);
      if (m) m.textContent = Number.isFinite(v) ? fmt(v, 6) : '·';
    } else if (t.classList.contains('name-input')) {
      const i = Number(t.dataset.name);
      this.names[i] = t.value.trim() || `T${i + 1}`;
      const head = $('matrix-editor').querySelectorAll('thead .mx-col')[i];
      if (head) head.innerHTML = chip(this.names[i], i);
    } else return;
    this.problemName = this.editedLabel();
    clearTimeout(this.editTimer);
    this.editTimer = setTimeout(() => { this.validate(); this.startPractice(); }, 450);
  }

  onEditorKey(e) {
    const t = e.target;
    if (!t.classList.contains('d-input') || !['Enter', 'ArrowDown', 'ArrowUp'].includes(e.key)) return;
    const inputs = [...$('matrix-editor').querySelectorAll('.d-input')];
    const idx = inputs.indexOf(t);
    const next = e.key === 'ArrowUp' || (e.key === 'Enter' && e.shiftKey) ? inputs[idx - 1] : inputs[idx + 1];
    if (next) { e.preventDefault(); next.focus(); next.select(); }
  }

  validate() {
    const names = this.names;
    const dupe = names.find((nm, i) => names.indexOf(nm) !== i);
    const chk = checkMatrix(this.D);
    const issues = chk.issues.slice(0, 3);
    if (dupe) issues.unshift(`Two taxa are both called “${esc(dupe)}”. Names must be unique.`);
    this.valid = issues.length === 0;
    const props = $('matrix-props');
    if (!this.valid) {
      props.innerHTML = `<div class="prop prop-bad">⛔ ${issues.join(' ')}</div>`;
      $('practice-blocked').innerHTML = '⛔ Fix the distance matrix (under 🔢 Problem, above) to start practising.';
      $('practice-blocked').classList.remove('hidden');
      $('input-card').open = true;
      this.updateDisclaimerLive();
      this.updateProblemSummary();
      return false;
    }
    $('practice-blocked').classList.add('hidden');
    const met = metricCheck(this.D, names);
    const ult = ultrametricCheck(this.D, names);
    const add = additiveCheck(this.D, names);
    const p = (ok, title, good, bad, ex) => `<div class="prop ${ok ? 'prop-ok' : 'prop-no'}" title="${esc(ex || '')}"><b>${ok ? '✓' : '✗'} ${title}</b><span>${ok ? good : bad}</span>${!ok && ex ? `<em>${esc(ex)}</em>` : ''}</div>`;
    props.innerHTML = [
      p(met.ok, 'Metric', 'satisfies the triangle inequality', 'violates the triangle inequality', met.example),
      p(ult.ok, 'Ultrametric', 'clock-like → UPGMA &amp; WPGMA give the true tree', 'not clock-like → UPGMA/WPGMA may mis-place long branches', ult.example),
      p(add.ok, 'Additive', 'tree-like → NJ gives a perfect fit', 'not perfectly tree-like → no tree fits exactly', add.example),
    ].join('');
    this.updateDisclaimerLive();
    this.updateProblemSummary();
    return true;
  }

  updateDisclaimerLive() {
    const el = $('disclaimer-live');
    const chipEl = $('disclaimer-chip');
    if (!this.valid) { el.innerHTML = ''; chipEl.textContent = ''; chipEl.className = 'disc-chip'; return; }
    const u = runMethod(this.names, this.D, 'upgma', { labelStyle: this.settings.labelStyle });
    const w = runMethod(this.names, this.D, 'wpgma', { labelStyle: this.settings.labelStyle });
    const k = u.steps.findIndex((s, idx) => {
      const t = w.steps[idx];
      return !t || s.pair[0] !== t.pair[0] || s.pair[1] !== t.pair[1] || (s.newRow || []).some((e, q) => Math.abs(e.value - (t.newRow[q] || {}).value) > 1e-9);
    });
    const dp = this.settings.dp;
    const hu = u.tree.nodes[u.tree.root].height; const hw = w.tree.nodes[w.tree.root].height;
    chipEl.textContent = k === -1 ? 'Same answer on this matrix' : `Differ from step ${k + 1} on this matrix`;
    chipEl.className = `disc-chip ${k === -1 ? 'is-same' : 'is-diff'}`;
    el.innerHTML = k === -1
      ? `✅ <b>On this matrix UPGMA and WPGMA give exactly the same answer</b> (root height ${fmt(hu, dp)}).`
      : `🔎 <b>On this matrix they differ from step ${k + 1}</b> (the reduced matrix after merging clusters of unequal size) — root height UPGMA ${fmt(hu, dp)} vs WPGMA ${fmt(hw, dp)}${robinsonFoulds(u.tree, w.tree).rf ? ', and the tree shape changes too' : ''}.`;
  }

  /* ---------------------------------------------------------------- practice */

  startPractice() {
    if (!this.valid) return;
    this.practice.load({ names: this.names, D: this.D, method: this.method, settings: this.settings });
    $('hint-box').classList.add('hidden');
    this.refreshOutputs();
    this.writeHash();
  }

  /* ---------------------------------------------------------------- presets */

  populatePresets() {
    const sel = $('preset-select');
    PRESETS.forEach(p => {
      const o = document.createElement('option');
      o.value = p.id; o.textContent = p.name;
      sel.appendChild(o);
    });
  }

  loadPreset(p, { quiet = false } = {}) {
    this.setMethod(p.method, { quiet: true });
    if (p.sequences) {
      $('seq-input').value = p.sequences;
      $('seq-model').value = p.model || 'count';
      this.computeFromSequences({ quiet: true });
      this.showTab('seqs');
    } else {
      this.setMatrix(p.names, p.matrix, { label: p.name });
      this.showTab('matrix');
    }
    if (p.sequences) { this.problemName = p.name; this.updateProblemSummary(); }
    if (!quiet) this.toast(`Loaded: ${p.name}. ${p.description}`, 'info', 9000);
  }

  computeFromSequences({ quiet = false } = {}) {
    const out = $('seq-output');
    try {
      const seqs = parseSequences($('seq-input').value);
      if (seqs.length > 12) throw new Error('At most 12 sequences are supported.');
      const model = $('seq-model').value;
      const res = distanceMatrixFromSequences(seqs, model, $('seq-gaps').value);
      const dp = model === 'count' ? 0 : 4;
      const rows = res.details.map(d => `<tr><td>${chip(res.names[d.j], d.j)} – ${chip(res.names[d.i], d.i)}</td><td>${d.diffs}/${d.sites}</td><td class="mono small">${esc(d.detail)}</td><td><b>${fmt(d.value, dp)}</b></td></tr>`).join('');
      out.innerHTML = `<div class="seq-note">${esc(DISTANCE_MODELS[model].name)}: <code>${esc(DISTANCE_MODELS[model].formula)}</code>. The matrix below has been loaded — switch to the <b>Distance matrix</b> tab to see or edit it.</div>
        <div class="mx-scroll"><table class="fit-table"><thead><tr><th>Pair</th><th>Differences / sites</th><th>Working</th><th>Distance</th></tr></thead><tbody>${rows}</tbody></table></div>`;
      const D = res.D.map(r => r.map(v => Number(v.toFixed(dp))));
      this.setMatrix(res.names, D, { label: `From sequences (${DISTANCE_MODELS[model].name})` });
      if (!quiet) this.toast(`Built a ${res.names.length}×${res.names.length} distance matrix from the sequences.`, 'success');
    } catch (err) {
      out.innerHTML = `<div class="prop prop-bad">⛔ ${esc(err.message)}</div>`;
      if (!quiet) this.toast(err.message, 'error');
    }
  }

  showTab(name) {
    document.querySelectorAll('.tab').forEach(t => { const on = t.dataset.tab === name; t.classList.toggle('is-active', on); t.setAttribute('aria-selected', String(on)); });
    document.querySelectorAll('.tab-panel').forEach(p => p.classList.toggle('hidden', p.dataset.panel !== name));
  }

  /* ---------------------------------------------------------------- tree */

  treeOpts(extra = {}) {
    const rooted = METHOD_INFO[this.method].rooted;
    return {
      layout: $('tv-layout').value,
      rootMode: $('tv-root').value,
      showLengths: $('tv-lengths').checked,
      showHeights: $('tv-heights').checked,
      ultrametric: rooted,
      dp: this.settings.dp,
      ...extra,
    };
  }

  fullRun(method = this.method) {
    return runMethod(this.names, this.D, method, {
      choices: method === this.method ? this.practice.getChoices() : [],
      labelStyle: this.settings.labelStyle, njConvention: this.settings.njConvention,
    });
  }

  renderTree() {
    const view = $('tree-view');
    if (!this.valid) { view.innerHTML = '<div class="empty">Enter a valid distance matrix to see the tree.</div>'; return; }
    const { done, total, lastNode } = this.progress;
    const full = this.fullRun();
    const totalHeight = full.tree.nodes[full.tree.root].height;
    const forest = forestAfter(this.names, this.D, this.method, done, { choices: this.practice.getChoices(), labelStyle: this.settings.labelStyle, njConvention: this.settings.njConvention });
    this.currentTree = forest.complete ? forest.tree : null;
    const width = Math.min(1100, view.clientWidth || 720);
    view.innerHTML = renderTreeSVG(this.treeOpts({ tree: forest.tree, roots: forest.roots, highlightNode: forest.complete ? null : lastNode, totalHeight, width }));
    const cap = $('tree-caption');
    const info = METHOD_INFO[this.method];
    if (forest.complete) {
      $('tree-title').textContent = '🌳 Your finished tree';
      const neg = hasNegativeBranches(forest.tree);
      cap.innerHTML = `${info.rooted ? 'Rooted tree — the horizontal axis is node height (half the distance).' : `Unrooted tree${$('tv-root').value === 'midpoint' ? ', drawn rooted at the midpoint of its longest path' : ' drawn from the final central node'}. Only branch lengths and connections matter, not left/right order.`}${neg ? ' <span class="neg-note">Red dashed branches have negative length (non-tree-like data).</span>' : ''}`;
      const nw = $('tree-newick');
      nw.innerHTML = `<span class="muted">Newick:</span> <code>${esc(this.newick(forest.tree))}</code>`;
      nw.classList.remove('hidden');
    } else {
      $('tree-title').textContent = '🌳 Your tree so far';
      cap.innerHTML = done === 0
        ? 'Every taxon starts as its own cluster. Finish a step on the practice board to grow the tree — the newest join is highlighted in green.'
        : `After ${done} of ${total} step${total === 1 ? '' : 's'}: ${forest.roots.length} clusters remain. The newest join is highlighted in green.`;
      $('tree-newick').classList.add('hidden');
    }
  }

  newick(tree) {
    const t = !tree.rooted && $('tv-root').value === 'midpoint' ? midpointRoot(tree) : tree;
    return toNewick(t, Math.max(4, this.settings.dp));
  }

  exportableTree() {
    if (this.currentTree) return this.currentTree;
    return null;
  }

  async copyNewick() {
    const t = this.exportableTree();
    if (!t) { this.toast('Finish the tree first (or open Show Full Solution and copy from there).', 'warning'); return; }
    const ok = await copyText(this.newick(t));
    this.toast(ok ? 'Newick copied to clipboard.' : 'Could not access the clipboard.', ok ? 'success' : 'error');
  }

  async exportTree(kind) {
    const { done, lastNode } = this.progress;
    const full = this.fullRun();
    const forest = forestAfter(this.names, this.D, this.method, done, { choices: this.practice.getChoices(), labelStyle: this.settings.labelStyle, njConvention: this.settings.njConvention });
    const svg = renderTreeSVG(this.treeOpts({ tree: forest.tree, roots: forest.roots, highlightNode: forest.complete ? null : lastNode, totalHeight: full.tree.nodes[full.tree.root].height, width: 900, palette: EXPORT_PALETTE, title: `${METHOD_INFO[this.method].name} tree` }));
    const base = `${this.method}-tree${forest.complete ? '' : '-partial'}`;
    if (kind === 'svg') download(`${base}.svg`, svg, 'image/svg+xml');
    else {
      try { download(`${base}.png`, await svgToPngBlob(svg)); } catch (e) { this.toast(e.message, 'error'); return; }
    }
    this.toast(`Downloaded ${base}.${kind}`, 'success');
  }

  /* ---------------------------------------------------------------- solution / compare */

  toggleSection(id, force) {
    const el = $(id);
    const show = force === undefined ? el.classList.contains('hidden') : force;
    el.classList.toggle('hidden', !show);
    if (id === 'solution') {
      $('btn-solution').innerHTML = show ? '👁️ Hide Full Solution' : '👁️ Show Full Solution';
      $('btn-solution').classList.toggle('btn-active', show);
    } else {
      $('btn-compare').classList.toggle('btn-active', show);
    }
    if (show) {
      if (!this.valid) { this.toast('Fix the distance matrix first.', 'warning'); el.classList.add('hidden'); return; }
      if (id === 'solution') this.renderSolution(); else this.renderCompare();
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  refreshOutputs() {
    if (!this.valid) return;
    if (!$('solution').classList.contains('hidden')) this.renderSolution();
    if (!$('compare').classList.contains('hidden')) this.renderCompare();
  }

  renderSolution() {
    const res = this.fullRun();
    const info = METHOD_INFO[this.method];
    const P = patristicMatrix(res.tree);
    const fit = fitStatistics(this.D, P);
    const dp = this.settings.dp;
    const total = res.tree.nodes.reduce((s, nd) => s + (nd.length > 0 ? nd.length : 0), 0);
    const neg = hasNegativeBranches(res.tree);
    $('sol-summary').innerHTML = `
      <div class="summary-grid">
        <div class="stat"><span class="stat-v">${esc(info.short)}</span><span class="stat-l">method</span></div>
        <div class="stat"><span class="stat-v">${res.steps.length}</span><span class="stat-l">steps</span></div>
        <div class="stat"><span class="stat-v">${fmt(total, dp)}</span><span class="stat-l">total tree length</span></div>
        ${info.rooted ? `<div class="stat"><span class="stat-v">${fmt(res.tree.nodes[res.tree.root].height, dp)}</span><span class="stat-l">root height</span></div>` : ''}
        <div class="stat"><span class="stat-v">${fit.exact ? '0' : fmt(fit.psd, 2) + '%'}</span><span class="stat-l">% std. deviation (PSD)</span></div>
        <div class="stat"><span class="stat-v">${fmt(fit.r, 4)}</span><span class="stat-l">cophenetic correlation</span></div>
      </div>
      <div class="newick"><span class="muted">Newick:</span> <code>${esc(this.newick(res.tree))}</code> <button type="button" class="btn btn-secondary btn-sm" id="btn-sol-newick">Copy</button></div>
      ${neg ? '<div class="sol-note">⚠️ This tree has negative branch lengths — the distances are not tree-like. Courses usually report them as computed (or set them to 0).</div>' : ''}`;
    $('btn-sol-newick').addEventListener('click', async () => { const ok = await copyText(this.newick(res.tree)); this.toast(ok ? 'Newick copied.' : 'Clipboard unavailable.', ok ? 'success' : 'error'); });
    const tv = $('sol-tree');
    tv.innerHTML = renderTreeSVG(this.treeOpts({ tree: res.tree, width: Math.min(1100, tv.clientWidth || 720) }));
    $('sol-steps').innerHTML = renderSolutionSteps({ steps: res.steps, names: this.names, method: this.method, settings: this.settings });
    $('btn-sol-expand').textContent = 'Expand all steps';
    $('sol-fit').innerHTML = `<p class="muted small">Tree (patristic) distance = sum of branch lengths on the path between two taxa. ${fit.exact ? '<b>The tree reproduces every distance exactly.</b>' : `Largest residual ${fmt(fit.maxAbs, dp)}; sum of squared residuals ${fmt(fit.sse, dp)}.`}</p>${renderFitTable({ names: this.names, D: this.D, P, dp })}`;
  }

  renderCompare() {
    const dp = this.settings.dp;
    const runs = METHODS.map(m => ({ m, res: this.fullRun(m) }));
    const grid = $('compare-grid');
    const gw = grid.clientWidth || 900;
    const cols = Math.max(1, Math.floor((gw + 12) / (320 + 12)));
    const w = Math.max(260, Math.floor(gw / cols - 12 - 24));
    grid.innerHTML = runs.map(({ m, res }) => {
      const info = METHOD_INFO[m];
      const P = patristicMatrix(res.tree);
      const fit = fitStatistics(this.D, P);
      const tree = info.rooted ? res.tree : midpointRoot(res.tree);
      const svg = renderTreeSVG({ tree, layout: 'rect', ultrametric: info.rooted, showLengths: true, dp, width: w, compact: true });
      return `<div class="cmp-card ${m === this.method ? 'is-current' : ''}">
        <div class="cmp-head"><b>${esc(info.name)}</b>${m === this.method ? '<span class="badge">current</span>' : ''}</div>
        <div class="cmp-tree">${svg}</div>
        <div class="cmp-stats"><span>PSD ${fit.exact ? '0' : fmt(fit.psd, 2) + '%'}</span><span>r = ${fmt(fit.r, 3)}</span><span>SSE ${fmt(fit.sse, dp)}</span>${hasNegativeBranches(res.tree) ? '<span class="neg-note">negative branches</span>' : ''}</div>
        <code class="cmp-newick">${esc(toNewick(res.tree, dp))}</code>
      </div>`;
    }).join('');
    const head = METHODS.map(m => `<th>${METHOD_INFO[m].short}</th>`).join('');
    const rows = runs.map(a => `<tr><th>${METHOD_INFO[a.m].short}</th>${runs.map(b => {
      const r = robinsonFoulds(a.res.tree, b.res.tree).rf;
      return `<td class="${a.m === b.m ? 'mx-diag' : r === 0 ? 'rf-same' : 'rf-diff'}">${r}</td>`;
    }).join('')}</tr>`).join('');
    $('compare-rf').innerHTML = `<div class="mx-scroll"><table class="mx rf-table"><thead><tr><th class="mx-corner"></th>${head}</tr></thead><tbody>${rows}</tbody></table></div>`;
    const u = runs[0].res; const wp = runs[1].res;
    const sameUW = patristicMatrix(u.tree).every((row, i) => row.every((v, j) => Math.abs(v - patristicMatrix(wp.tree)[i][j]) < 1e-9));
    $('compare-note').innerHTML = `<p>${sameUW ? '✅ UPGMA and WPGMA agree on this matrix.' : '🔎 <b>UPGMA and WPGMA disagree on this matrix</b> — if your course calls the WPGMA tree “UPGMA”, this is why.'} UPGMA/WPGMA trees are rooted (clock); NJ and Fitch-Margoliash trees are unrooted and drawn here rooted at their midpoint so they can be compared by eye. Lower PSD = better fit.</p>`;
  }

  /* ---------------------------------------------------------------- report / share */

  async copyReport() {
    if (!this.valid) { this.toast('Fix the distance matrix first.', 'warning'); return; }
    const res = this.fullRun();
    const dp = this.settings.dp;
    const info = METHOD_INFO[this.method];
    const L = [];
    const pad = (s, n) => String(s).padStart(n);
    const w = Math.max(6, ...this.names.map(n => n.length)) + 2;
    L.push('='.repeat(64), `  PHYLOGENY CONSTRUCTION REPORT — ${info.long}`, '='.repeat(64));
    L.push('Input distance matrix:');
    L.push(' '.repeat(w) + this.names.map(n => pad(n, w)).join(''));
    this.D.forEach((r, i) => L.push(pad(this.names[i], w) + r.map(v => pad(fmt(v, dp).replace('−', '-'), w)).join('')));
    res.steps.forEach((s, k) => {
      L.push('-'.repeat(64));
      if (s.kind === 'triple') {
        L.push(`Final step: join ${s.labels.join(', ')} at the central node`);
        s.triple.forEach(t => L.push(`  branch to ${s.labels[t.x]} = ${fmt(t.value, dp)}`));
        return;
      }
      L.push(`Step ${k + 1}: ${s.n} clusters`);
      if (s.r) L.push(`  r = ${s.labels.map((l, i) => `${l}:${fmt(s.r[i], dp)}`).join('  ')}`);
      L.push(`  join ${s.labels[s.pair[0]]} + ${s.labels[s.pair[1]]}  (min ${this.method === 'nj' && s.n > 2 ? this.settings.njConvention : 'd'} = ${fmt(s.minValue, dp)}${s.tie ? ', tie' : ''})`);
      if (s.height !== undefined) L.push(`  node height = ${fmt(s.height, dp)}`);
      if (s.dAR !== undefined) L.push(`  d(A,R) = ${fmt(s.dAR, dp)}, d(B,R) = ${fmt(s.dBR, dp)}, a = ${fmt(s.a, dp)}, b = ${fmt(s.b, dp)}`);
      L.push(`  branch ${s.labels[s.pair[0]]} = ${fmt(s.branchI, dp)}, branch ${s.labels[s.pair[1]]} = ${fmt(s.branchJ, dp)}`);
      if (s.newRow && s.newRow.length) L.push(`  new distances: ${s.newRow.map(e => `d(${s.newLabel}, ${s.labels[e.k]}) = ${fmt(e.value, dp)}`).join('; ')}`);
    });
    L.push('-'.repeat(64), `Newick: ${toNewick(res.tree, Math.max(4, dp))}`);
    const fit = fitStatistics(this.D, patristicMatrix(res.tree));
    L.push(`Fit: PSD = ${fmt(fit.psd, 2)}%, cophenetic r = ${fmt(fit.r, 4)}, SSE = ${fmt(fit.sse, dp)}`, '='.repeat(64));
    const text = L.join('\n').replace(/−/g, '-');
    const ok = await copyText(text);
    if (!ok) download('phylogeny-report.txt', text);
    this.toast(ok ? 'Full report copied to clipboard.' : 'Clipboard unavailable, so the report was saved as a text file.', 'success');
  }

  writeHash() {
    if (!this.valid) return;
    const lower = this.D.map((r, i) => r.slice(0, i));
    const h = encodeState({ n: this.names, d: lower, m: this.method });
    this.lastHash = h;
    history.replaceState(null, '', `#p=${h}`);
  }

  loadFromHash() {
    const m = location.hash.match(/#p=([\w-]+)/);
    if (!m || m[1] === this.lastHash) return false;
    try {
      const s = decodeState(m[1]);
      const n = s.n.length;
      if (n < 3 || n > 12) throw new Error('bad size');
      const D = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 0 : Number(i > j ? s.d[i][j] : s.d[j][i]))));
      if (METHODS.includes(s.m)) this.setMethod(s.m, { quiet: true });
      this.setMatrix(s.n.map(String), D, { label: 'Shared problem' });
      return true;
    } catch {
      this.toast('That share link could not be read — loaded the default example instead.', 'warning');
      return false;
    }
  }

  async share() {
    this.writeHash();
    const ok = await copyText(location.href);
    this.toast(ok ? 'Link copied — it opens this exact matrix and method.' : 'Copy the address bar to share this problem.', ok ? 'success' : 'info');
  }

  /* ---------------------------------------------------------------- misc */

  toggleTheme() {
    const root = document.documentElement;
    const cur = root.getAttribute('data-theme') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    const next = cur === 'dark' ? 'light' : 'dark';
    root.setAttribute('data-theme', next);
    store.set('phylo-aid:theme', next);
    this.renderTree();
    this.refreshOutputs();
  }

  toast(msg, type = 'info', ms = 4500) {
    const t = $('toast');
    t.textContent = msg;
    t.className = `toast toast-${type} toast-show`;
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => { t.className = 'toast'; }, ms);
  }
}

window.addEventListener('DOMContentLoaded', () => { window.phyloApp = new App(); });
