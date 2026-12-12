import { mountStudentWorkspace, type StudentExercise } from 'crypto-lab-hidden-bit/experiments';
import 'crypto-lab-hidden-bit/experiments/style.css';
import { createDlogChallenge, type DlogMode } from './dlog-challenge';

/** Walk G, 2G, 3G, … until Q appears or the budget runs out. */
export const BRUTE_FORCE_ATTACK = `async function attack(oracle) {
  const { order, budget, G, Q } = await oracle.info(null);
  if (Q === G) return 1;
  let P = G;
  for (let k = 2; k <= budget + 1 && k < order; k++) {
    P = await oracle.add({ a: P, b: G });   // P = k·G
    if (P === Q) return k;
  }
  return 1;   // out of budget: a guess
}`;

/** Baby-step giant-step, sized to the budget. */
export const BSGS_ATTACK = `async function attack(oracle) {
  const { order: n, budget, G, Q } = await oracle.info(null);
  let used = 0;
  const add = async (a, b) => { used++; return oracle.add({ a, b }); };
  // m baby steps, about 2·log2(m) additions to build M = m·G, the rest giant steps.
  const m = Math.min(Math.ceil(Math.sqrt(n)), Math.max(1, Math.floor((budget - 2 * Math.ceil(Math.log2(n))) / 2)));
  const baby = new Map();                  // label of Q + j·G → j
  let P = Q;
  baby.set(P, 0);
  for (let j = 1; j < m; j++) { P = await add(P, G); if (!baby.has(P)) baby.set(P, j); }
  let M = null, D = G;                     // M = m·G by double-and-add
  for (let e = m; e > 0; e >>= 1) {
    if (e & 1) M = M === null ? D : await add(M, D);
    if (e > 1) D = await add(D, D);
  }
  let R = M;                               // R = i·M
  for (let i = 1; ; i++) {
    if (baby.has(R)) {                     // i·m·G = Q + j·G, so k = i·m − j
      const k = (((i * m - baby.get(R)) % n) + n) % n;
      if (k > 0) return k;
    }
    if (used >= budget) break;
    R = await add(R, M);
  }
  return 1;   // out of budget: a guess
}`;

const starter = `async function attack(oracle) {
  // await oracle.info(null) → { order, budget, G, Q }: G and Q are opaque labels.
  // await oracle.add({ a, b }) → the label of a + b; each call spends one unit of budget.
  // Equal points always get equal labels. Return k (1 to order − 1) with k·G = Q.
  const { order, budget, G, Q } = await oracle.info(null);
  return 1;   // replace with your own search
}`;

const apiHint =
  'async function attack(oracle) → k. await oracle.info(null) → { order, budget, G, Q }; await oracle.add({ a, b }) → label, within the budget.';

function exercise(
  id: string,
  mode: DlogMode,
  label: string,
  description: string,
  worked: StudentExercise<number>['worked'],
): StudentExercise<number> {
  return {
    id,
    label,
    description,
    apiHint,
    starter,
    worked,
    inputHint:
      'Each game draws a fresh secret k. You never see coordinates: points are random labels, and adding two of them is the only operation, counted against the budget.',
    metric: { kind: 'forgery' },
    createGame: () => createDlogChallenge(mode),
  };
}

export const dlogExercises: readonly StudentExercise<number>[] = [
  exercise(
    'dlog-small',
    'small',
    'A 599-point group, 600 additions',
    'A curve of prime order 599 over the field of 601 elements: small enough that walking every multiple fits in the budget.',
    {
      source: BRUTE_FORCE_ATTACK,
      title: 'Walk the multiples of G',
      prediction:
        'Success 1. Every k from 1 to 598 is reached within 597 additions, under the budget of 600.',
      explanation:
        'Brute force costs up to n operations. That is why toy curves like the explorer above can be searched by hand, and why real curves use n near 2^256.',
    },
  ),
  exercise(
    'dlog-medium',
    'medium',
    'A 64,621-point group, the same 600 additions',
    'A curve of prime order 64,621 over the field of 65,029 elements. Walking every multiple would take a hundred times the budget.',
    {
      source: BSGS_ATTACK,
      title: 'Baby-step giant-step',
      prediction:
        'Success 1. With m = 255, 254 baby steps, 14 additions for 255·G and at most 254 giant steps cover every k, about 520 additions. The walking program covers only k ≤ 601: 601/64,620 ≈ 0.93%.',
      explanation:
        'Splitting k = i·m − j trades n operations for about 2√n. Pollard’s rho reaches the same √n with almost no memory, which is the attack every real curve size is chosen against.',
    },
  ),
  exercise(
    'dlog-starved',
    'starved',
    'Control: the same group, 64 additions',
    'The 64,621-point group again, with the budget cut to 64: well under the √n that baby-step giant-step needs.',
    {
      source: BSGS_ATTACK,
      title: 'Baby-step giant-step on a budget',
      prediction:
        'Success 736/64,620 ≈ 1.1%. The program shrinks to m = 16: 15 baby steps, 4 doublings for 16·G and 45 giant steps cover exactly k ≤ 736.',
      explanation:
        'This is the control. In the generic group model, no program that only adds labels can do much better: with q operations its success is at most about q²/n, here roughly 6%. That lower bound is Shoup’s theorem, and it is why the key size is twice the security level.',
    },
  ),
];

let challengePanel: HTMLElement | null = null;

/**
 * The page re-renders #app with innerHTML on most interactions, so the workspace
 * is built once and moved back to the end of <main> after each render. Moving it
 * keeps its state and listeners; the runner's sandbox frames live on <body>.
 */
export function placeDlogChallenge(root: HTMLElement): void {
  const main = root.querySelector('main');
  if (!main) return;
  if (challengePanel) {
    main.append(challengePanel);
    return;
  }
  const panel = document.createElement('section');
  panel.id = 'attack-challenge';
  panel.className = 'panel';
  panel.setAttribute('aria-label', 'Student Attack Challenge');
  main.append(panel);
  challengePanel = panel;
  mountStudentWorkspace(panel, {
    exercises: dlogExercises,
    heading: 'Attack Challenge: find k from Q = k·G',
    kicker: 'WRITE, PREDICT, TEST',
    intro:
      'Write your own discrete-log search in JavaScript. Each game hides k behind Q = k·G; points are opaque labels and every addition costs budget. Predict how often your program finds k, then see how the group size and the budget change that.',
    rules:
      'Each game draws a fresh k. Your program returns one integer. A win means k·G equals Q; the shared runner calls this a forgery-style success rate. An addition past the budget, an unknown label, an exception or a timeout aborts the batch.',
    classroom: {
      title: 'A classroom experiment',
      steps: [
        'Walk the multiples of G in the scalar explorer above, then write the same walk as a program.',
        'Predict its success on the 599-point group, then on the 64,621-point group, and run both.',
        'Write baby-step giant-step and predict how many additions it needs.',
        'Run it with 64 additions and compare the result with the q²/n bound.',
      ],
      handIn:
        'Submit your programs, predictions, exported JSON, batch history and Wilson intervals, and a paragraph on why a 256-bit prime-order group has an approximately 128-bit generic attack scale. Explain why that model is not a security guarantee for every curve.',
      link: {
        href: 'https://github.com/systemslibrarian/crypto-lab-curve-lens/blob/main/docs/attack-challenge.md',
        label: 'Instructor and student worksheet',
      },
    },
    defaultTrials: 20,
    maxTrials: 200,
    exportFilename: 'curve-lens-discrete-log-experiment.json',
  });
}
