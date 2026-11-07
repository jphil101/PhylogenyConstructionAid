# 🌳 Phylogeny Construction Aid

An interactive **practice board, answer checker, solution provider and tree visualizer** for distance-based phylogenetic tree construction:

- **UPGMA** (Unweighted Pair Group Method with Arithmetic mean)
- **WPGMA** (Weighted Pair Group Method with Arithmetic mean)
- **Neighbor Joining** (Saitou & Nei, 1987)
- **Fitch-Margoliash** (sequential clustering, 1967, as taught in most courses)

Sister tool of [Bio-DP Alignment Aid](https://github.com/jphil101/AlignmentAidTest) (Needleman-Wunsch / Smith-Waterman). Pure HTML + CSS + ES modules: no build step, no dependencies, works offline and deploys anywhere.

---

## ⚠️ Disclaimer: “UPGMA” is often WPGMA

Many lecture slides, textbooks, exam answer keys, and even **Biopython's `DistanceTreeConstructor.upgma()`**, compute the distance to a merged cluster as the **plain average** `(d(A,X) + d(B,X)) / 2`. That is **WPGMA**.
True **UPGMA** weights by cluster size: `(|A|·d(A,X) + |B|·d(B,X)) / (|A| + |B|)`.

The two only differ once clusters of **different sizes** are merged, so the first step always agrees. On the UPGMA and WPGMA tabs, the app shows this as a collapsed note (click to read). A badge on the note tells you **from which step** the two methods disagree on the current matrix, and can draw them side by side.
**If your course's answers don't match the UPGMA tab, try the WPGMA tab.**

---

## ✨ Features

### Practice board (step by step, like on paper)
- Each step is split into small tasks:
  - **NJ:** net divergence `r(i)` for every cluster → the **Q-matrix** (or the **M-matrix** convention) → pick the pair with the smallest Q.
  - **UPGMA / WPGMA:** pick the closest pair → node height → branch lengths.
  - **Fitch-Margoliash:** pick the closest pair → `d(A,R)`, `d(B,R)` → three-point `a`, `b` → subtract internal depth.
  - **All methods:** compute the **reduced matrix** (the new cluster's row). **Strict mode** makes you rewrite every cell.
  - **Final step:** join the last three clusters at one node (NJ / FM), or the last two at the root (UPGMA / WPGMA).
- **Click a matrix cell** to choose the pair. Wrong choices are flagged; **ties** are detected, and any tied pair is accepted. Later steps follow your choice.
- Answer boxes take **arithmetic**, e.g. `(21+30)/2`, and show the evaluated value. **Tolerance** is adjustable (±0.001 to ±0.5).
- **✅ Check step**: green means correct, red means wrong. **💡 Hint** fills the next missing or wrong value and shows its formula with your numbers substituted. **👁️ Reveal step** fills the whole step (marked in amber).
- A stepper lets you move between steps, and a progress bar tracks correct answers, mistakes, hints and reveals.
- **Rough-work sidebar:** shows what the selected box asks for (**ƒ formula** / **worked answer** on demand), a 🧮 calculator with *Use in box*, and notes kept separately for each step.

### Solution provider
- **Show Full Solution:** every step with its matrices (minimum highlighted, ties outlined), NJ `r` and `Q`, every calculation with numbers substituted, and the reduced matrix with its new row highlighted.
- **Goodness of fit:** observed vs tree (patristic) distances with residuals, % standard deviation (Fitch & Margoliash's PSD), cophenetic correlation and SSE.
- Notes on negative branch lengths and ties.

### Tree visualizer
- The tree **grows live** as you finish steps, and the newest join is highlighted.
- Layouts: **rectangular phylogram** (rooted trees drawn on a height axis), **radial / unrooted** and **cladogram**. NJ and FM trees can be drawn **as built** or **midpoint-rooted**.
- Branch-length labels and node heights. Negative branches are drawn red and dashed.
- Export as **Newick**, **SVG** or **PNG**.

### Compare methods
- All four trees side by side, each with fit statistics and its Newick string.
- A **Robinson-Foulds** table showing which tree shapes differ.

### Input
- Editable **lower-triangle matrix** with 3–12 taxa and renamable taxa.
- **🎲 Random practice matrices** with integer distances:
  - **ultrametric**: UPGMA and WPGMA recover the true tree exactly;
  - **additive**: NJ recovers the true tree exactly;
  - **noisy**: the methods may disagree.
- **From sequences:** paste aligned FASTA and choose **mismatch count, p-distance, Jukes-Cantor (JC69) or Kimura 2-parameter**. Gaps are skipped or counted. Each pairwise working is shown.
- **Paste / import:** full or lower-triangular matrices, CSV, TSV or whitespace, with or without names. PHYLIP works too. You can also download the current matrix as CSV.
- **Matrix diagnosis:** metric (triangle inequality), **ultrametric** (three-point condition) and **additive** (four-point condition) checks, each with an example of any violation. Together they tell you which methods will recover the true tree.
- **Examples:**
  - the Wikipedia UPGMA/WPGMA and NJ worked examples;
  - Mount's Fitch-Margoliash example;
  - a clock-like 4-taxon matrix;
  - *unequal rates: UPGMA fails, NJ succeeds*;
  - 6-taxon additive and noisy matrices;
  - a DNA-sequence example.

### Other
- **Uncluttered by default:** only what you need to practise is open: the method, the practice board with rough work, and the live tree. Everything else is folded away one click from where you need it:
  - the UPGMA/WPGMA note (a badge says whether the two differ on the current matrix);
  - the problem editor (a summary bar names the current problem; it opens itself if the matrix needs fixing);
  - ⚙️ Settings, ⚙️ Display & export, solution steps, fit/RF tables and theory.
- **🎲 New random problem** on the practice board: clock-like for UPGMA/WPGMA, tree-like for NJ/FM.
- **❓ Guided tutorial:** a skippable spotlight tour that opens on the first visit. Replay it from the header. It works on phones.
- **🔗 Share link:** the URL encodes the matrix and method.
- **📋 Copy report:** a plain-text report of the full solution.
- Settings for decimals, NJ Q/M convention, cluster naming (`(A,B)` or `U1`) and lower-triangle or full matrix view.
- **Light and dark themes**, responsive layout and keyboard navigation (`Enter` moves to the next box).

---

## 🧮 Methods implemented

| Method | Pair to join | Branch lengths | New distance to cluster X |
|---|---|---|---|
| UPGMA | min d | h = d/2, branch = h − h(child) | (\|A\|·d(A,X) + \|B\|·d(B,X)) / (\|A\|+\|B\|) |
| WPGMA | min d | h = d/2, branch = h − h(child) | (d(A,X) + d(B,X)) / 2 |
| NJ | min Q, Q = (n−2)d − r(i) − r(j) | d/2 + (r(i)−r(j)) / (2(n−2)) | (d(A,X) + d(B,X) − d(A,B)) / 2 |
| Fitch-Margoliash | min d | a = (d(A,B) + d(A,R) − d(B,R)) / 2, minus depth(A) | size-weighted average (over taxa) |

NJ and Fitch-Margoliash finish by joining the last three clusters at one node: `x = (d(x,y) + d(x,z) − d(y,z)) / 2` (FM subtracts depth). The Fitch-Margoliash procedure is identical to the [`fitchtree`](https://github.com/jphil101/BioinfoPrep/tree/main/fitchtree) Python package.

### Verification
The engine (`js/engine.js`) is unit-tested against published worked examples:
- Wikipedia UPGMA (root height 16.5) and WPGMA (17.5);
- the Wikipedia NJ example;
- Mount's Fitch-Margoliash example.

During development it was also cross-checked on 300 random matrices. All tree distances matched exactly:
- UPGMA against **SciPy** `linkage(method="average")`;
- WPGMA against `linkage(method="weighted")`;
- NJ against **Biopython** `DistanceTreeConstructor.nj`;
- Fitch-Margoliash against `fitchtree`.

The cross-check also confirmed that Biopython's `upgma()` equals WPGMA.

```bash
npm test          # = node --test tests/*.test.mjs  (Node 18+)
```

---

## 🚀 Run / deploy

```bash
python3 -m http.server 3000     # then open http://localhost:3000
```

**Vercel:** import the repo, choose Framework Preset **Other**, leave the root as `./`, and deploy. No build command is needed. GitHub Pages, Netlify or any static host also works.

## 📁 Structure

```
index.html            page layout
styles.css            light/dark theme, responsive styles, tutorial tour styles
js/engine.js          UPGMA / WPGMA / NJ / FM step engine (pure, testable)
js/fields.js          turns each step into checkable fields + formulas + hints
js/practice.js        interactive practice board & checker
js/solution.js        full worked-solution renderer & fit table
js/tree.js            Newick, patristic distances, splits / Robinson-Foulds, midpoint rooting, layouts
js/tree-view.js       SVG tree renderer (rectangular / radial / cladogram) + PNG export
js/distances.js       matrix parsing, sequence distances, ultrametric/additive checks, random matrices
js/expr.js            safe arithmetic evaluator for answer boxes
js/matrix-table.js    matrix table renderer
js/presets.js         example problems
js/tutorial.js        reusable guided-tour engine; js/tutorial-steps.js = the tour
js/app.js             controller
tests/                node:test unit tests
```

## License

MIT
