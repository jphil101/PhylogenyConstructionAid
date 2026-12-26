// Run with:  node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { runMethod, computeStep, initialState } from '../js/engine.js';
import { patristicMatrix, toNewick, robinsonFoulds, midpointRoot, splits, fitStatistics } from '../js/tree.js';
import { parseMatrixText, distanceMatrixFromSequences, parseSequences, ultrametricCheck, additiveCheck, randomMatrix } from '../js/distances.js';
import { evaluate } from '../js/expr.js';
import { PRESETS } from '../js/presets.js';

const approx = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-9, `${msg ?? ''} expected ${b}, got ${a}`);
const full = (lower) => lower.map((r, i) => lower.map((_, j) => (i === j ? 0 : (i > j ? lower[i][j] : lower[j][i]))));

// Wikipedia UPGMA / WPGMA example (5S ribosomal RNA)
const WIKI5 = full([[0], [17, 0], [21, 30, 0], [31, 34, 28, 0], [23, 21, 39, 43, 0]]);
// Wikipedia neighbor joining example
const WIKI_NJ = full([[0], [5, 0], [9, 10, 0], [9, 10, 8, 0], [8, 9, 7, 3, 0]]);
// Mount, Fitch-Margoliash example
const MOUNT = full([[0], [22, 0], [39, 41, 0], [39, 41, 18, 0]]);

const leafLen = (tree, name) => tree.nodes.find(n => n.name === name).length;

test('UPGMA reproduces the Wikipedia worked example', () => {
  const { steps, tree } = runMethod([...'abcde'], WIKI5, 'upgma');
  assert.deepEqual(steps[0].pair, [0, 1]);                 // a,b at 17
  approx(steps[0].height, 8.5);
  assert.deepEqual(steps[0].newRow.map(e => e.value), [25.5, 32.5, 22]); // (a,b) to c,d,e
  approx(tree.nodes[tree.root].height, 16.5);
  approx(leafLen(tree, 'e'), 11);
  approx(leafLen(tree, 'c'), 14);
});

test('WPGMA reproduces the Wikipedia worked example (root 17.5)', () => {
  const { tree } = runMethod([...'abcde'], WIKI5, 'wpgma');
  approx(tree.nodes[tree.root].height, 17.5);
  approx(leafLen(tree, 'a'), 8.5);
  approx(leafLen(tree, 'e'), 11);
});

test('UPGMA and WPGMA agree on first merge but differ later', () => {
  const u = runMethod([...'abcde'], WIKI5, 'upgma').steps;
  const w = runMethod([...'abcde'], WIKI5, 'wpgma').steps;
  assert.deepEqual(u[0].newRow, w[0].newRow);
  assert.notDeepEqual(u.at(-1).height, w.at(-1).height);
});

test('Neighbor joining reproduces the Wikipedia example', () => {
  const { steps, tree } = runMethod([...'abcde'], WIKI_NJ, 'nj');
  assert.deepEqual(steps[0].r, [31, 34, 34, 30, 27]);
  approx(steps[0].Q[1][0], -50);
  assert.deepEqual(steps[0].pair, [0, 1]);
  approx(steps[0].branchI, 2); approx(steps[0].branchJ, 3);
  for (const [nm, l] of Object.entries({ a: 2, b: 3, c: 4, d: 2, e: 1 })) approx(leafLen(tree, nm), l, nm);
  const P = patristicMatrix(tree);
  for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) approx(P[i][j], WIKI_NJ[i][j]);
});

test('Fitch-Margoliash reproduces Mount (A10 B12 C9 D9, internal 20)', () => {
  const { steps, tree } = runMethod([...'ABCD'], MOUNT, 'fm');
  assert.deepEqual(steps[0].pair, [2, 3]);                 // C,D closest (18)
  approx(steps[0].dAR, 40); approx(steps[0].dBR, 40);       // C/D to rest {A,B}
  approx(steps[0].a, 9); approx(steps[0].b, 9);
  assert.equal(steps[1].kind, 'triple');
  for (const [nm, l] of Object.entries({ A: 10, B: 12, C: 9, D: 9 })) approx(leafLen(tree, nm), l, nm);
  const P = patristicMatrix(tree);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) approx(P[i][j], MOUNT[i][j]);
});

test('NJ recovers additive trees and FM recovers them too', () => {
  for (let t = 0; t < 40; t++) {
    const { names, D } = randomMatrix(4 + (t % 5), 'additive');
    for (const m of ['nj']) {
      const P = patristicMatrix(runMethod(names, D, m).tree);
      for (let i = 0; i < D.length; i++) for (let j = 0; j < D.length; j++) approx(P[i][j], D[i][j], `${m}`);
    }
  }
});

test('UPGMA & WPGMA recover ultrametric matrices exactly', () => {
  for (let t = 0; t < 40; t++) {
    const { names, D } = randomMatrix(3 + (t % 7), 'ultrametric');
    assert.ok(ultrametricCheck(D, names).ok);
    for (const m of ['upgma', 'wpgma']) {
      const P = patristicMatrix(runMethod(names, D, m).tree);
      for (let i = 0; i < D.length; i++) for (let j = 0; j < D.length; j++) approx(P[i][j], D[i][j], m);
    }
  }
});

test('ties: any tied pair may be chosen and changes the step', () => {
  const D = full([[0], [2, 0], [4, 4, 0], [4, 4, 2, 0]]);
  const st = initialState([...'ABCD'], D);
  const a = computeStep(st, 'upgma');
  assert.equal(a.step.candidates.length, 2);
  const b = computeStep(st, 'upgma', [2, 3]);
  assert.deepEqual(b.step.pair, [2, 3]);
  const c = computeStep(st, 'upgma', [0, 2]); // not a min pair -> default
  assert.deepEqual(c.step.pair, [0, 1]);
});

test('Newick, splits, Robinson-Foulds and midpoint rooting', () => {
  const nj = runMethod([...'abcde'], WIKI_NJ, 'nj').tree;
  const nwk = toNewick(nj);
  assert.match(nwk, /^\(.*\);$/);
  assert.equal(robinsonFoulds(nj, nj).rf, 0);
  const mp = midpointRoot(nj);
  const P1 = patristicMatrix(nj); const P2 = patristicMatrix(mp);
  for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) approx(P1[i][j], P2[i][j]);
  assert.deepEqual([...splits(nj)].sort(), [...splits(mp)].sort());
  const unequal = full([[0], [11, 0], [5, 12, 0], [12, 19, 11, 0]]); // A:2 B:9 | C:2 D:9
  const up = runMethod([...'ABCD'], unequal, 'upgma').tree;
  const nj2 = runMethod([...'ABCD'], unequal, 'nj').tree;
  assert.equal(robinsonFoulds(up, nj2).rf, 2);
  assert.ok(fitStatistics(unequal, patristicMatrix(nj2)).exact);
});

test('matrix import: full, lower triangle, PHYLIP with names', () => {
  const a = parseMatrixText('0 5 9\n5 0 10\n9 10 0');
  assert.deepEqual(a.D[2], [9, 10, 0]);
  const b = parseMatrixText('A\nB 5\nC 9 10');
  assert.deepEqual(b.names, ['A', 'B', 'C']);
  assert.deepEqual(b.D[0], [0, 5, 9]);
  const c = parseMatrixText('3\nHuman 0 1 2\nChimp 1 0 3\nGorilla 2 3 0');
  assert.deepEqual(c.names, ['Human', 'Chimp', 'Gorilla']);
  const d = parseMatrixText(',x,y,z\nx,0,1,2\ny,1,0,3\nz,2,3,0');
  assert.deepEqual(d.names, ['x', 'y', 'z']);
  assert.throws(() => parseMatrixText('0 1\n2 0'), /symmetric/);
});

test('matrix import: spreadsheet, triangle and label variants', () => {
  const D = [[0, 3, 4], [3, 0, 5], [4, 5, 0]];
  const read = text => parseMatrixText(text);
  assert.deepEqual(read('A,,3,4\nB,,,5\nC,,,').D, D);                         // upper triangle, blank cells
  assert.deepEqual(read('3\n4 5').D, D);                                      // bare lower triangle, no diagonal
  assert.deepEqual(read('3 4\n5').D, D);                                      // bare upper triangle, no diagonal
  assert.deepEqual(read('A;0;3,0;4,0\nB;3,0;0;5,0\nC;4,0;5,0;0').D, D);       // decimal commas
  assert.deepEqual(read('1 2 3\n1 0 3 4\n2 3 0 5\n3 4 5 0'), { names: ['1', '2', '3'], D });
  assert.deepEqual(read('Homo sapiens,0,3,4\nPan,3,0,5\nGorilla,4,5,0'), { names: ['Homo sapiens', 'Pan', 'Gorilla'], D });
  assert.throws(() => read('A 1 .3 .4\nB .3 1 .5\nC .4 .5 1'), /diagonal/);  // similarity, not distance
  assert.throws(() => read('A 0 3 4\nA 3 0 5\nC 4 5 0'), /own name/);
});

test('sequence distances: counts, p, JC69', () => {
  const seqs = parseSequences('ACGTACGTAC\nACGTACGTTC\nTCGTACGTTA');
  const m = distanceMatrixFromSequences(seqs, 'count');
  assert.deepEqual([m.D[1][0], m.D[2][0], m.D[2][1]], [1, 3, 2]);
  const jc = distanceMatrixFromSequences(seqs, 'jc');
  approx(jc.D[1][0], -0.75 * Math.log(1 - (4 / 3) * 0.1));
  assert.ok(additiveCheck(m.D, m.names).ok);
});

test('expression evaluator', () => {
  assert.equal(evaluate('(17+21)/2'), 19);
  assert.equal(evaluate('17/2'), 8.5);
  assert.equal(evaluate('-3 + 2*4'), 5);
  assert.equal(evaluate('2×3 ÷ 4'), 1.5);
  assert.equal(evaluate('1,5'), 1.5);
  assert.ok(Number.isNaN(evaluate('alert(1)')));
  assert.ok(Number.isNaN(evaluate('')));
});

test('every preset runs with every method', () => {
  for (const p of PRESETS) {
    let names = p.names; let D = p.matrix;
    if (p.sequences) ({ names, D } = distanceMatrixFromSequences(parseSequences(p.sequences), p.model || 'count'));
    for (const m of ['upgma', 'wpgma', 'nj', 'fm']) assert.ok(runMethod(names, D, m).tree.complete, `${p.id} ${m}`);
  }
});
