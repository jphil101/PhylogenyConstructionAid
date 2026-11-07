/**
 * Guided tutorial for the Phylogeny Construction Aid.
 * Opens automatically on the first visit; skippable; replay with "❓ Tutorial".
 */
import { TutorialTour } from './tutorial.js';

// Helpers so a step can open a collapsed section while it is highlighted, then restore it.
const openDetails = (id) => {
  const el = document.getElementById(id);
  if (!el) return;
  el.dataset.tourWasOpen = el.open ? '1' : '';
  el.open = true;
};
const restoreDetails = (id) => {
  const el = document.getElementById(id);
  if (el && !el.dataset.tourWasOpen) el.open = false;
};
const showPanel = (btnId, panelId, show) => {
  const panel = document.getElementById(panelId);
  const btn = document.getElementById(btnId);
  if (!panel || !btn) return;
  if (show) { panel.dataset.tourWasHidden = panel.classList.contains('hidden') ? '1' : ''; panel.classList.remove('hidden'); }
  else if (panel.dataset.tourWasHidden) panel.classList.add('hidden');
  btn.setAttribute('aria-expanded', String(!panel.classList.contains('hidden')));
  btn.classList.toggle('btn-active', !panel.classList.contains('hidden'));
};

const STEPS = [
  {
    target: null,
    title: '👋 Welcome to the Phylogeny Construction Aid',
    body: `
      <p>Practise building trees from a distance matrix <strong>exactly like you would on paper</strong>, step by step,
      with every value checked — for <b>UPGMA</b>, <b>WPGMA</b>, <b>Neighbor Joining</b> and <b>Fitch-Margoliash</b>.</p>
      <p>The page shows only what you need to practise; extras stay folded away until you open them (▸).</p>
      <p><strong>Skip this tour any time</strong> (<kbd>Esc</kbd>) and replay it from <strong>❓ Tutorial</strong>. <kbd>←</kbd> <kbd>→</kbd> move between steps.</p>`,
  },
  {
    target: '.method-switch',
    title: '1 · Choose the method',
    body: `
      <ul>
        <li><b>UPGMA / WPGMA</b> — rooted, clock-like trees (they differ only in how the merged cluster's distances are averaged).</li>
        <li><b>Neighbor Joining</b> — unrooted; uses the Q-matrix so unequal rates don't fool it.</li>
        <li><b>Fitch-Margoliash</b> — unrooted; three-point formula against “the rest”.</li>
      </ul>
      <p>The line underneath sums up the selected method in one sentence.</p>`,
  },
  {
    target: '#disclaimer',
    title: '2 · Studying UPGMA? Open this note',
    body: `<p>Many courses teach <b>WPGMA</b> but call it <b>UPGMA</b>. This note is collapsed — <b>click it to read</b> the difference.</p>
      <p>The badge on the right tells you at a glance whether the two give the same answer on the current matrix, and from which step they differ. If your answer key disagrees with the UPGMA tab, try WPGMA.</p>`,
  },
  {
    target: '#preset-select',
    title: '3 · Pick a problem',
    body: `<p>Load a textbook example (Wikipedia UPGMA &amp; NJ, Mount's Fitch-Margoliash, a case where UPGMA fails but NJ succeeds, 6-taxon problems, a sequence example)…</p>
      <p>…or press <b>🎲 New random problem</b> on the practice board for endless practice.</p>`,
  },
  {
    target: '#input-card',
    title: '4 · See or change the problem',
    before: () => openDetails('input-card'),
    after: () => restoreDetails('input-card'),
    body: `
      <p>This bar names the current problem. It's collapsed by default — <b>click it to edit</b>:</p>
      <ul>
        <li><b>🔢 Distance matrix</b> — type the lower triangle, rename taxa, change the number of taxa (3–12), or generate ultrametric / additive / noisy matrices.</li>
        <li><b>🧬 From sequences</b> — aligned sequences → mismatch counts, p-distance, Jukes-Cantor or K2P.</li>
        <li><b>📥 Paste / import</b> — from notes, a spreadsheet or PHYLIP.</li>
      </ul>
      <p>Under the grid you'll see whether the matrix is <b>metric, ultrametric or additive</b> — i.e. which methods will recover the true tree.</p>`,
  },
  {
    target: '#step-card',
    title: '5 · Work through each step',
    placement: 'top',
    body: `
      <p>Each step is broken into small numbered tasks, just like on paper:</p>
      <ul>
        <li><b>Choose the pair</b> — click the cell with the smallest value (for NJ: the ☆ in the Q-matrix, after filling r and Q).</li>
        <li><b>Branch lengths</b> (and node height or the FM averages).</li>
        <li><b>Reduced matrix</b> — the new cluster's distances.</li>
      </ul>
      <p>Answer boxes accept arithmetic, e.g. <code>(21+30)/2</code>. <kbd>Enter</kbd> jumps to the next box.</p>`,
  },
  {
    target: '.step-actions',
    title: '6 · Check, hint, reveal',
    body: `
      <ul>
        <li><b>✅ Check step</b> — green = correct, red = wrong. When everything is right the step completes.</li>
        <li><b>💡 Hint</b> — fills the next missing / wrong value and shows the formula with your numbers.</li>
        <li><b>👁️ Reveal step</b> — fills the whole step (shown in amber).</li>
        <li><b>Next ▶</b> unlocks when the step is complete. The step chips at the top let you look back.</li>
      </ul>`,
  },
  {
    target: '#rough',
    title: '7 · Rough work, formulas & calculator',
    placement: 'right',
    body: `
      <p>Click any answer box and this panel tells you <b>what it asks for</b>, with buttons for the <b>formula</b> or a fully <b>worked answer</b>.</p>
      <p>Use the 🧮 calculator (and “Use in box”), and keep notes — saved separately for every step.</p>`,
  },
  {
    target: '#tree-card',
    title: '8 · Watch the tree grow',
    placement: 'top',
    before: () => showPanel('btn-tree-options', 'tree-options', true),
    after: () => showPanel('btn-tree-options', 'tree-options', false),
    body: `
      <p>Each completed step adds a branch; the newest join is highlighted.</p>
      <p><b>⚙️ Display &amp; export</b> (opened here for you) switches between rectangular, radial and cladogram layouts, midpoint-roots NJ/FM trees, toggles labels, and exports <b>Newick</b>, <b>SVG</b> or <b>PNG</b>.</p>`,
  },
  {
    target: '#toolbar',
    title: '9 · Solutions, comparison & settings',
    before: () => showPanel('btn-settings', 'settings-panel', true),
    after: () => showPanel('btn-settings', 'settings-panel', false),
    body: `
      <ul>
        <li><b>👁️ Show Full Solution</b> — every step worked out (each step folds open), the final tree and a goodness-of-fit table.</li>
        <li><b>⚖️ Compare Methods</b> — all four trees side by side.</li>
        <li><b>📋 Copy Report</b>, <b>🔗 Share</b> a link to this exact problem, <b>↺ Restart</b>.</li>
        <li><b>⚙️ Settings</b> (opened here for you) — decimals, answer tolerance, NJ <code>Q</code> vs <code>M</code> convention, cluster names, matrix view, strict mode.</li>
      </ul>`,
  },
  {
    target: '#theory',
    title: '10 · Theory & formulas',
    placement: 'top',
    body: `<p>Collapsed at the bottom: every formula for the four methods, which method suits which kind of data, and notes on ties and negative branch lengths.</p>`,
  },
  {
    target: null,
    title: '🎉 Ready to build some trees!',
    body: `
      <p>Suggested workflow: <b>pick a problem → work through step 1 → Check → use hints when stuck → compare with the full solution</b>, then try a 🎲 random problem.</p>
      <p>Replay this tour any time with <strong>❓ Tutorial</strong>.</p>`,
  },
];

export function initTutorial() {
  const tour = new TutorialTour({ steps: STEPS, storageKey: 'phylo-aid:tutorial-v2', stickyHeader: '.app-header' });
  const btn = document.getElementById('btn-tutorial');
  if (btn) btn.addEventListener('click', () => tour.start());
  tour.maybeAutoStart(800);
  return tour;
}
