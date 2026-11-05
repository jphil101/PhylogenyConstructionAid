/**
 * Guided tutorial for the Phylogeny Construction Aid.
 * Opens automatically on the first visit; skippable; replay with "❓ Tutorial".
 */
import { TutorialTour } from './tutorial.js';

const STEPS = [
  {
    target: null,
    title: '👋 Welcome to the Phylogeny Construction Aid',
    body: `
      <p>Practise building trees from a distance matrix <strong>exactly like you would on paper</strong>, step by step,
      with every value checked — for <b>UPGMA</b>, <b>WPGMA</b>, <b>Neighbor Joining</b> and <b>Fitch-Margoliash</b>.</p>
      <p>This short tour shows you every part of the page. <strong>Skip it any time</strong> (<kbd>Esc</kbd>) and replay it later from <strong>❓ Tutorial</strong>.</p>
      <p>Tip: <kbd>←</kbd> <kbd>→</kbd> move between steps.</p>`,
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
      <p>The banner underneath summarises the rules of the selected method.</p>`,
  },
  {
    target: '#disclaimer',
    title: '2 · Read this if you study UPGMA!',
    body: `<p>Many courses teach <b>WPGMA</b> but call it <b>UPGMA</b>. This box explains the difference and tells you, for the current matrix, <b>whether and from which step</b> the two give different answers.</p>
      <p>If your answer key disagrees with the UPGMA tab, try WPGMA.</p>`,
  },
  {
    target: '#preset-select',
    title: '3 · Load an example',
    body: `<p>Textbook problems (Wikipedia UPGMA & NJ examples, Mount's Fitch-Margoliash example), a case where UPGMA fails but NJ succeeds, larger 6-taxon problems and a sequence example.</p>`,
  },
  {
    target: '#input-card',
    title: '4 · Enter your own distance matrix',
    body: `
      <ul>
        <li><b>🔢 Distance matrix</b> — type the lower triangle; rename taxa; change the number of taxa (3–12) with − / +.</li>
        <li><b>🎲 Random</b> — generate ultrametric, additive or noisy integer matrices for endless practice.</li>
        <li><b>🧬 From sequences</b> — paste aligned sequences and compute mismatch counts, p-distance, Jukes-Cantor or K2P.</li>
        <li><b>📥 Paste / import</b> — paste a matrix from your notes, a spreadsheet or PHYLIP.</li>
      </ul>
      <p>Below the grid, the tool tells you if the matrix is <b>metric, ultrametric or additive</b> — i.e. which methods will recover the true tree.</p>`,
  },
  {
    target: '#toolbar',
    title: '5 · Settings & actions',
    body: `
      <ul>
        <li><b>Decimals / Tolerance</b> — how answers are shown and how close yours must be (±0.01 by default).</li>
        <li><b>NJ matrix</b> — use the <code>Q</code> or <code>M</code> convention, whichever your course uses.</li>
        <li><b>Cluster names</b> — nested <code>(A,B)</code> or short <code>U1</code>. <b>Strict</b> makes you rewrite every reduced matrix cell.</li>
        <li><b>Show Full Solution · Compare Methods · Copy Report · Share</b> link.</li>
      </ul>`,
  },
  {
    target: '#step-card',
    title: '6 · Work through each step',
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
    title: '7 · Check, hint, reveal',
    body: `
      <ul>
        <li><b>✅ Check step</b> — green = correct, red = wrong. When everything is right the step completes.</li>
        <li><b>💡 Hint</b> — fills the next missing / wrong value and shows the formula with your numbers.</li>
        <li><b>👁️ Reveal step</b> — fills the whole step (shown in amber).</li>
        <li><b>Next ▶</b> unlocks when the step is complete. Use the step chips at the top to look back.</li>
      </ul>`,
  },
  {
    target: '#rough',
    title: '8 · Rough work, formulas & calculator',
    placement: 'right',
    body: `
      <p>Click any answer box and this panel tells you <b>what it asks for</b>, with buttons for the <b>formula</b> or a fully <b>worked answer</b>.</p>
      <p>Use the 🧮 calculator (and “Use in box”), and keep notes — saved separately for every step.</p>`,
  },
  {
    target: '#tree-card',
    title: '9 · Watch the tree grow',
    placement: 'top',
    body: `
      <p>Each completed step adds a branch; the newest join is highlighted. Switch between <b>rectangular</b>, <b>radial (unrooted)</b> and <b>cladogram</b> layouts, root NJ/FM trees at the <b>midpoint</b>, and toggle branch lengths / node heights.</p>
      <p>Export the finished tree as <b>Newick</b>, <b>SVG</b> or <b>PNG</b>.</p>`,
  },
  {
    target: '#btn-solution',
    title: '10 · Full worked solution',
    body: `<p>Every step with its matrices (minimum highlighted), every calculation with numbers substituted, the reduced matrices, the final tree and a <b>goodness-of-fit</b> table comparing tree distances to your input.</p>`,
  },
  {
    target: '#btn-compare',
    title: '11 · Compare the four methods',
    body: `<p>Builds UPGMA, WPGMA, NJ and Fitch-Margoliash trees side by side with fit statistics and a <b>Robinson-Foulds</b> table showing which tree shapes differ.</p>`,
  },
  {
    target: '#theory',
    title: '12 · Theory & formulas',
    placement: 'top',
    body: `<p>All formulas for the four methods, which method suits which kind of data, and notes on ties and negative branch lengths.</p>`,
  },
  {
    target: null,
    title: '🎉 Ready to build some trees!',
    body: `
      <p>Suggested workflow: <b>load an example → work through step 1 → Check → use hints when stuck → compare with the full solution</b>, then try a 🎲 random matrix.</p>
      <p>Replay this tour any time with <strong>❓ Tutorial</strong>.</p>`,
  },
];

export function initTutorial() {
  const tour = new TutorialTour({ steps: STEPS, storageKey: 'phylo-aid:tutorial-v1', stickyHeader: '.app-header' });
  const btn = document.getElementById('btn-tutorial');
  if (btn) btn.addEventListener('click', () => tour.start());
  tour.maybeAutoStart(800);
  return tour;
}
