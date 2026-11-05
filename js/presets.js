/**
 * Preset example problems. Matrices are full & symmetric.
 * `method` is the method the example is best known for (loaded with it).
 */

const full = lower => lower.map((r, i) => lower.map((_, j) => (i === j ? 0 : (i > j ? lower[i][j] : lower[j][i]))));

export const PRESETS = [
  {
    id: 'wiki-upgma',
    name: 'Wikipedia 5S rRNA example (UPGMA / WPGMA)',
    method: 'upgma',
    description: 'The classic 5-taxon example (a–e) used on Wikipedia for both UPGMA (root height 16.5) and WPGMA (root height 17.5). Great for seeing exactly where the two averaging rules diverge.',
    names: ['a', 'b', 'c', 'd', 'e'],
    matrix: full([[0], [17, 0], [21, 30, 0], [31, 34, 28, 0], [23, 21, 39, 43, 0]]),
  },
  {
    id: 'wiki-nj',
    name: 'Wikipedia neighbor-joining example',
    method: 'nj',
    description: 'Additive 5-taxon matrix from the Wikipedia NJ article. NJ recovers the true tree exactly: a 2, b 3, c 4, d 2, e 1, internal branches 3 and 2.',
    names: ['a', 'b', 'c', 'd', 'e'],
    matrix: full([[0], [5, 0], [9, 10, 0], [9, 10, 8, 0], [8, 9, 7, 3, 0]]),
  },
  {
    id: 'mount-fm',
    name: 'Mount textbook Fitch-Margoliash example',
    method: 'fm',
    description: '4 taxa from Mount, "Bioinformatics: Sequence and Genome Analysis". Answer: A 10, B 12, C 9, D 9, internal branch 20.',
    names: ['A', 'B', 'C', 'D'],
    matrix: full([[0], [22, 0], [39, 41, 0], [39, 41, 18, 0]]),
  },
  {
    id: 'ultrametric4',
    name: 'Clock-like (ultrametric) 4 taxa',
    method: 'upgma',
    description: 'Distances from the tree ((A:2,B:2):3,(C:4,D:4):1). Every method recovers it, and UPGMA = WPGMA here.',
    names: ['A', 'B', 'C', 'D'],
    matrix: full([[0], [4, 0], [10, 10, 0], [10, 10, 8, 0]]),
  },
  {
    id: 'unequal-rates',
    name: 'Unequal rates — UPGMA fails, NJ succeeds',
    method: 'upgma',
    description: 'True tree: A and B are neighbours (A:2, B:9) and C and D are neighbours (C:2, D:9), internal branch 1. A and C evolve slowly, so they look closest and UPGMA wrongly groups them. Compare with NJ!',
    names: ['A', 'B', 'C', 'D'],
    matrix: full([[0], [11, 0], [5, 12, 0], [12, 19, 11, 0]]),
  },
  {
    id: 'apes6',
    name: '6 primates — additive (illustrative numbers)',
    method: 'nj',
    description: 'A 6-taxon additive matrix built from a made-up tree (not real data). Good for longer NJ / Fitch-Margoliash practice.',
    names: ['Human', 'Chimp', 'Gorilla', 'Orangutan', 'Gibbon', 'Macaque'],
    matrix: [
      [0, 5, 10, 14, 16, 21],
      [5, 0, 11, 15, 17, 22],
      [10, 11, 0, 16, 18, 23],
      [14, 15, 16, 0, 18, 23],
      [16, 17, 18, 18, 0, 19],
      [21, 22, 23, 23, 19, 0],
    ],
  },
  {
    id: 'apes6-noisy',
    name: '6 primates — noisy (methods disagree)',
    method: 'fm',
    description: 'The same matrix with a few distances nudged so it is no longer perfectly tree-like (illustrative numbers). Compare all four methods and their goodness of fit.',
    names: ['Human', 'Chimp', 'Gorilla', 'Orangutan', 'Gibbon', 'Macaque'],
    matrix: [
      [0, 5, 11, 14, 16, 21],
      [5, 0, 11, 14, 17, 22],
      [11, 11, 0, 16, 18, 22],
      [14, 14, 16, 0, 19, 23],
      [16, 17, 18, 19, 0, 19],
      [21, 22, 22, 23, 19, 0],
    ],
  },
  {
    id: 'seqs5',
    name: '5 aligned DNA sequences → mismatch counts',
    method: 'upgma',
    description: 'Start from aligned sequences: the distance is the number of differing sites (Hamming distance). Switch to the "From sequences" tab to try other distance models.',
    sequences: '>Seq1\nACGTACGTAC\n>Seq2\nACGTACGTTC\n>Seq3\nACGAACGATC\n>Seq4\nTCGAACCATC\n>Seq5\nTCGTTCCATG',
    model: 'count',
  },
];
