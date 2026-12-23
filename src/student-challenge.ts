import { mountStudentWorkspace, type StudentExercise } from 'crypto-lab-hidden-bit/experiments';
import 'crypto-lab-hidden-bit/experiments/style.css';
import { createDlogChallenge, type DlogMode } from './dlog-challenge';

/** Walk G, 2G, 3G, … until Q appears or the budget runs out. */
export const BRUTE_FORCE_ATTACK = `async function attack(oracle) {
  const { order, budget, G, Q } =
    await oracle.info(null);
  if (Q === G) return 1;
  let P = G;
  // Try k = 2, 3, …: one addition each.
  for (let k = 2; k < order; k++) {
    if (k - 1 > budget) break;
    P = await oracle.add({ a: P, b: G });
    // Now P = k·G.
    if (P === Q) return k;
  }
  return 1; // out of budget: a guess
}`;

/** Baby-step giant-step, sized to the budget. */
export const BSGS_ATTACK = `async function attack(oracle) {
  const { order: n, budget, G, Q } =
    await oracle.info(null);
  // used = the additions spent so far.
  let used = 0;
  const add = (a, b) => {
    used += 1;
    return oracle.add({ a, b });
  };
  // m baby steps, at most √n. About
  // 2·log2(n) additions build M = m·G.
  // The rest is for the giant steps.
  const logN = Math.ceil(Math.log2(n));
  const spare = budget - 2 * logN;
  const fit = Math.floor(spare / 2);
  const root = Math.ceil(Math.sqrt(n));
  let m = Math.min(root, fit);
  if (m < 1) m = 1;
  // Baby steps: label of Q + j·G → j.
  const baby = new Map();
  let P = Q;
  baby.set(P, 0);
  for (let j = 1; j < m; j++) {
    P = await add(P, G);
    if (!baby.has(P)) baby.set(P, j);
  }
  // M = m·G by double-and-add.
  let M = null;
  let D = G;
  for (let e = m; e > 0; e >>= 1) {
    if (e & 1) {
      if (M === null) M = D;
      else M = await add(M, D);
    }
    if (e > 1) D = await add(D, D);
  }
  // Giant steps: R = i·M = i·m·G.
  let R = M;
  for (let i = 1; ; i++) {
    if (baby.has(R)) {
      // i·m·G = Q + j·G, so k = i·m − j.
      const j = baby.get(R);
      const k = (i * m - j) % n;
      if (k > 0) return k;
    }
    if (used >= budget) break;
    R = await add(R, M);
  }
  return 1; // out of budget: a guess
}`;

const starter = `async function attack(oracle) {
  // await oracle.info(null) gives
  //   { order, budget, G, Q }.
  // G and Q are labels: random names that
  // hide the points. info is free.
  // await oracle.add({ a, b }) gives the
  // label of the point a + b. Each add
  // call spends 1 of the budget.
  // Equal points always get equal labels.
  // Return k (1 to order − 1), k·G = Q.
  const { order, budget, G, Q } =
    await oracle.info(null);
  return 1; // TODO: your own search
}`;

const apiHint =
  'async function attack(oracle) returns k, a whole number from 1 to order − 1. await oracle.info(null) → { order, budget, G, Q } (free). await oracle.add({ a, b }) → the label of a + b (costs 1 of the budget).';

/**
 * The shared panel explains a "forgery" success rate with messages, tags and a
 * verifier. This game is a discrete-log search, so that sentence is replaced.
 */
export const SUCCESS_EXPLANATION =
  'Success rate is wins / completed games: the share of games in which your program returned the secret k. The Wilson interval shows how far this estimate can be from the true rate of your program, by chance alone. A sample is not a proof: a low rate does not show that no better program exists.';

/** Keep the success-rate explanation, which the shared panel rewrites on every exercise change. */
export function explainSuccessRate(panel: HTMLElement): void {
  const target = panel.querySelector<HTMLElement>('#student-stat-explanation');
  if (!target) return;
  const keep = (): void => {
    if (target.textContent !== SUCCESS_EXPLANATION) target.textContent = SUCCESS_EXPLANATION;
  };
  keep();
  new MutationObserver(keep).observe(target, {
    childList: true,
    characterData: true,
    subtree: true,
  });
}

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
      'Each game draws a fresh secret k. You never see coordinates: every point is a label, a random name of 16 hex digits, and adding two points is the only operation. Each addition counts against the budget.',
    metric: { kind: 'forgery' },
    createGame: () => createDlogChallenge(mode),
  };
}

export const dlogExercises: readonly StudentExercise<number>[] = [
  exercise(
    'dlog-small',
    'small',
    '599 points, 600 additions',
    'A curve with 599 points (a prime number) over the integers mod 601. The group is small enough that walking through every multiple of G fits in the budget.',
    {
      source: BRUTE_FORCE_ATTACK,
      title: 'Walk the multiples of G',
      prediction:
        'Success rate 1: it wins every game. k is between 1 and 598, and the walk reaches k·G after k − 1 additions: at most 597, under the budget of 600.',
      explanation:
        'Brute force needs up to n additions. That is why the small curve over 𝔽₁₇ in Panel 1 can be searched by hand. Real curves have n near 2^256: so large that even the square-root attacks of the next exercise are far out of reach.',
    },
  ),
  exercise(
    'dlog-medium',
    'medium',
    '64,621 points, 600 additions',
    'A curve with 64,621 points (a prime number) over the integers mod 65,029. Walking through every multiple of G would need more than 100 times the budget of 600 additions.',
    {
      source: BSGS_ATTACK,
      title: 'Baby-step giant-step',
      prediction:
        'Success rate 1: it wins every game. With m = 255, it needs 254 additions for the baby steps, 14 for M = 255·G and at most 253 for the giant steps: at most 521 in all, and every k is covered. The walking program of the first exercise covers only k ≤ 601 here: 601/64,620 ≈ 0.93%.',
      explanation:
        'Write k = i·m − j. The baby steps store Q + j·G for every j below m. The giant steps compute i·m·G until one of them is in that table. This needs about 2√n additions instead of n. Pollard’s rho method also needs about √n additions, with almost no memory. Real curve sizes are chosen so that √n is far too large.',
    },
  ),
  exercise(
    'dlog-starved',
    'starved',
    'Control: only 64 additions',
    'The same 64,621-point group, but with only 64 additions: far fewer than √n ≈ 254, so baby-step giant-step cannot cover every k.',
    {
      source: BSGS_ATTACK,
      title: 'Baby-step giant-step on a budget',
      prediction:
        'Success rate 736/64,620 ≈ 1.1%. With 64 additions the program picks m = 16. It spends 15 additions on the baby steps, 4 doublings on M = 16·G and 45 additions on the giant steps. Together they cover exactly k ≤ 736.',
      explanation:
        'This is the control. Shoup (1997) proved that when a program can only add labels, as here, q additions find k with probability at most about q²/n. Here that is 64²/64,621 ≈ 6%, so no program can do much better with 64 additions. It is also why a curve with about 2^256 points gives only about 128-bit security.',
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
      'Write your own discrete-log search in JavaScript. Each game hides a secret k behind the point Q = k·G. You never see coordinates: each point has a label, a random name, and each addition of two points costs 1 of the budget. Predict how often your program finds k, then see how the group size and the budget change that.',
    rules:
      'Each game draws a fresh secret k with crypto.getRandomValues. Your program returns a whole number k from 1 to order − 1. It wins when k·G = Q, that is, when k is the secret. info(null) is free; each add call costs 1 of the budget. The first error stops the batch: an addition past the budget, a label that this game did not give you, an answer outside 1 to order − 1, an exception, more than 1,024 calls in one game, or a game that takes more than 2 seconds.',
    classroom: {
      title: 'A classroom experiment',
      steps: [
        'Walk the multiples of G in Panel 3, Break the Discrete Log. Then write the same walk as a program.',
        'Predict its success rate on the 599-point group and on the 64,621-point group. Then run both.',
        'Write baby-step giant-step. Predict the largest number of additions it needs.',
        'Run it on the control, with only 64 additions. Compare the result with the q²/n bound.',
      ],
      handIn:
        'Hand in your programs, your predictions, the exported JSON, the batch counts and the Wilson intervals. Add a paragraph that explains two things: why a generic attack on a prime-order group with about 2^256 points needs about 2^128 additions, and why this does not prove that every such curve is secure.',
      link: {
        href: 'https://github.com/systemslibrarian/crypto-lab-curve-lens/blob/main/docs/attack-challenge.md',
        label: 'Instructor and student worksheet',
      },
    },
    defaultTrials: 20,
    maxTrials: 200,
    exportFilename: 'curve-lens-discrete-log-experiment.json',
    onMount: explainSuccessRate,
  });
}
