import { mountStudentWorkspace, type StudentExercise } from 'crypto-lab-hidden-bit/experiments';
import 'crypto-lab-hidden-bit/experiments/style.css';
// The page shows the kit's own files, so a program is the same here and at home.
import babyGiantProgram from '../python/solutions/baby_giant.py?raw';
import walkProgram from '../python/solutions/walk.py?raw';
import starter from '../python/starters/recover.py?raw';
import { createDlogChallenge, type DlogMode } from './dlog-challenge';

const apiHint =
  'def recover(oracle) -> int: return k, a whole number from 1 to order − 1. oracle.info(None) is free and returns a dict: "order" and "budget" are numbers, "G" and "Q" are labels. oracle.add({"a": label, "b": label}) returns the label of a + b and costs 1 of the budget. Do not name a helper function forge or adversary: the page would run it instead of recover.';

/** The shared quick reference says that recover returns bytes. In this game it returns a number. */
const RETURN_LINE =
  'Your program defines <code>recover(oracle)</code> and returns the secret k as a whole number, for example <code>return 7</code>.';
const CALLS_LINE =
  'Oracle calls return the actual answer: <code>P = oracle.add({"a": G, "b": G})</code>. In an <code>async def recover</code> program, write <code>await</code> before every oracle call.';
const LABELS_LINE =
  'A label is text. Compare two labels with <code>==</code>, never with <code>is</code>. A label can be the key of a dict: <code>seen[P] = 5</code> stores a number, and <code>P in seen</code> looks for the label.';

/** What the success rate means in this game. The shared text speaks of submitted bytes. */
export const SUCCESS_EXPLANATION =
  'Success rate is wins / completed games: the share of games in which your program returned the secret k. The Wilson interval shows how far this estimate can be from the true rate of your program, by chance alone. A sample is not a proof: a low rate does not show that no better program exists.';

function exercise(
  id: string,
  mode: DlogMode,
  label: string,
  description: string,
  card: NonNullable<StudentExercise<number>['card']>,
  worked: { python: string; title: string; prediction: string; explanation: string },
): StudentExercise<number> {
  return {
    id,
    label,
    description,
    card,
    apiHint,
    // The page offers Python only. The shared type also requires `starter` and `source`,
    // so they carry the same Python text.
    starter,
    python: { starter, apiHint },
    worked: {
      source: worked.python,
      pythonSource: worked.python,
      title: worked.title,
      prediction: worked.prediction,
      explanation: worked.explanation,
    },
    inputHint:
      'Each game draws a fresh secret k. You never see coordinates: every point is a label, a random name of 16 hex digits, and adding two points is the only operation. Each addition counts against the budget.',
    metric: { kind: 'recovery', explanation: SUCCESS_EXPLANATION },
    createGame: () => createDlogChallenge(mode),
  };
}

const GAME =
  'You get the labels of G and Q = k·G, where k is a secret whole number from 1 to order − 1. Return k.';

export const dlogExercises: readonly StudentExercise<number>[] = [
  exercise(
    'dlog-small',
    'small',
    '599 points, 600 additions',
    'A curve with 599 points (a prime number) over the integers mod 601. The group is small enough that walking through every multiple of G fits in the budget.',
    {
      construction:
        'The curve y² = x³ + 3x + 2 over the integers mod 601. The generator G has order 599.',
      game: GAME,
      budget: '600 additions in each game. info(None) is free.',
      predict:
        'What is the largest number of additions that a walk through G, 2·G, 3·G, … can need here? Does it fit in the budget?',
    },
    {
      python: walkProgram,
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
      construction:
        'The curve y² = x³ + 2x + 5 over the integers mod 65,029. The generator G has order 64,621.',
      game: GAME,
      budget: '600 additions in each game. info(None) is free.',
      predict:
        'In what share of the games does your walk from the first exercise still win? Your program can remember every label that it has seen: how can that save additions?',
    },
    {
      python: babyGiantProgram,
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
      construction: 'The same curve and the same generator G of order 64,621.',
      game: GAME,
      budget: '64 additions in each game. info(None) is free.',
      predict:
        'With only 64 additions, how many different values of k can your best program find? What share of all 64,620 values is that?',
    },
    {
      python: babyGiantProgram,
      title: 'Baby-step giant-step on a budget',
      prediction:
        'Success rate 736/64,620 ≈ 1.1%. With 64 additions the program picks m = 16. It spends 15 additions on the baby steps, 4 doublings on M = 16·G and 45 additions on the giant steps. Together they cover exactly k ≤ 736.',
      explanation:
        'This is the control. Shoup (1997) proved that when a program can only add labels, as here, q additions find k with probability at most about q²/n. Here that is 64²/64,621 ≈ 6%, so no program can do much better with 64 additions. It is also why a curve with about 2^256 points gives only about 128-bit security.',
    },
  ),
];

/** Make the shared quick reference match this game: a number comes back, not bytes. */
function fitQuickReference(panel: HTMLElement): void {
  for (const item of panel.querySelectorAll('#student-python-reference li')) {
    const text = item.textContent ?? '';
    if (text.includes('recover returns bytes')) item.innerHTML = RETURN_LINE;
    else if (text.includes('oracle.encrypt(m)')) item.innerHTML = CALLS_LINE;
    else if (text.includes('byte format on the card')) item.innerHTML = LABELS_LINE;
  }
}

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
  panel.id = 'challenge';
  panel.className = 'panel';
  panel.setAttribute('aria-label', 'Challenge');
  main.append(panel);
  challengePanel = panel;
  mountStudentWorkspace(panel, {
    exercises: dlogExercises,
    kind: 'Recover',
    level: 'Intermediate',
    heading: 'Challenge',
    kicker: 'STUDENT-WRITTEN PYTHON',
    goal: 'Write a Python program that finds the secret k from Q = k·G, and measure how often it succeeds when it may add only a limited number of points.',
    intro:
      'Each game hides a secret k behind the point Q = k·G. You never see coordinates: each point has a label, a random name, and each addition of two points costs 1 of the budget. Predict how often your program finds k. Then see how the group size and the budget change that.',
    rules:
      'Each game draws a fresh secret k with the browser’s secure random generator. Your program returns a whole number k from 1 to order − 1. It wins when k·G = Q, that is, when k is the secret. info(None) is free; each add call costs 1 of the budget. The first broken rule stops the batch, even when your program catches the error: an addition past the budget, a label that this game did not give you, an answer outside 1 to order − 1, more than 1,024 calls in one game, or a game that takes more than 4 seconds. An exception that your own code raises, such as a KeyError, stops the batch only when your program does not catch it.',
    runtimeHint:
      'Each game runs your program again from the start, with a fresh secret k and fresh labels. A game may take at most 4 seconds; after that the Python worker is stopped, and the next Run starts it again.',
    traceHint:
      'After a game, the list below shows how many additions your program used. The result of the game shows the secret k.',
    languages: ['python'],
    classroom: {
      title: 'A classroom experiment',
      steps: [
        'Walk the multiples of G in Panel 3, Break the Discrete Log. Then write the same walk as a Python program.',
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
    pythonKit: { href: 'curve-lens-python-kit.zip', label: 'Download the Python kit' },
    exportFilename: 'curve-lens-discrete-log-experiment.json',
    onMount: fitQuickReference,
  });
}

/** Links published before the section was named "challenge" still open it. */
const OLD_LINKS = ['#attack-challenge', '#student-adversary'];

const showChallenge = (): void =>
  document.getElementById('challenge')?.scrollIntoView({ block: 'start' });

export function openChallengeFromOldLink(): void {
  if (!OLD_LINKS.includes(location.hash)) return;
  // Keep the page state in the query (?k=…), and change only the name of the section.
  history.replaceState(null, '', `${location.pathname}${location.search}#challenge`);
  showChallenge();
}

/**
 * When the page opens at the Challenge, the web fonts arrive during the first scroll and
 * change the height of everything above it: on a phone the scroll then ends two screens too
 * early. So scroll once more when the fonts are in, unless the visitor has already moved.
 */
export async function settleChallengeLink(): Promise<void> {
  if (location.hash !== '#challenge') return;
  let moved = false;
  const visitorMoved = (): void => void (moved = true);
  const moves = ['wheel', 'touchstart', 'pointerdown', 'keydown'];
  for (const type of moves) addEventListener(type, visitorMoved, { once: true, passive: true });
  await document.fonts?.ready;
  for (const type of moves) removeEventListener(type, visitorMoved);
  if (!moved && location.hash === '#challenge') showChallenge();
}
