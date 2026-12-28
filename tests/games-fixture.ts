/**
 * Plays scripted games with the page's TypeScript game and records every reply.
 * python/fixtures/games.json holds this record; the kit's own tests replay it with oracle.py.
 */
import { createHash } from 'node:crypto';
import { createDlogChallenge, type DlogMode } from '../src/dlog-challenge';

type Step =
  | { info: unknown }
  // a and b name a label: "G", "Q", or the number of an earlier add in this game.
  | { add: [string | number, string | number] }
  | { addRaw: unknown }
  | { answer: unknown };

interface Script {
  name: string;
  exercise: DlogMode;
  /** Random draws to use first, as hex. After them the draws come from SHA-256 of the name. */
  draws?: string[];
  steps: Step[];
}

/** One recorded call: its argument, and either the reply or the text of the error. */
interface RecordedStep {
  call: 'info' | 'add' | 'answer';
  argument: unknown;
  reply?: unknown;
  error?: string;
}
export interface RecordedGame {
  name: string;
  exercise: DlogMode;
  draws: string[];
  secret: number | null;
  steps: RecordedStep[];
}

/** The 4-byte draw that gives this secret k. */
const scalar = (k: number): string => (k - 1).toString(16).padStart(8, '0');
const UNKNOWN = 'deadbeefdeadbeef';

/** Many additions that use earlier results: it reaches sums, doublings and equal points. */
const walk = (count: number): Step[] =>
  Array.from({ length: count }, (_, i): Step => {
    if (i === 0) return { add: ['G', 'Q'] };
    const pick = createHash('sha256').update(`walk ${i}`).digest();
    return { add: [pick[0] % i, pick[1] % 4 === 0 ? 'G' : pick[2] % i] };
  });

const SCRIPTS: Script[] = [
  {
    // Q = −G. So Q + G is the point at infinity, which has a label like any other point.
    name: 'the point at infinity',
    exercise: 'small',
    draws: [scalar(598)],
    steps: [
      { info: null },
      { add: ['Q', 'G'] },
      { add: [0, 'G'] },
      { add: ['Q', 0] },
      { add: [0, 0] },
      { answer: 598 },
    ],
  },
  {
    name: 'a draw that is rejected and a label that is taken',
    exercise: 'small',
    draws: [
      'ffffffff',
      scalar(4),
      'aaaaaaaaaaaaaaaa',
      'aaaaaaaaaaaaaaaa',
      'bbbbbbbbbbbbbbbb',
      'bbbbbbbbbbbbbbbb',
    ],
    steps: [
      { info: null },
      { add: ['G', 'G'] },
      { add: [0, 'G'] },
      { add: [1, 'G'] },
      { answer: 4 },
    ],
  },
  { name: 'a wrong answer', exercise: 'small', draws: [scalar(77)], steps: [{ answer: 78 }] },
  {
    name: 'a random secret',
    exercise: 'small',
    steps: [{ info: null }, ...walk(30), { answer: 1 }],
  },
  {
    name: 'a long walk',
    exercise: 'medium',
    draws: [scalar(12345)],
    steps: [{ info: null }, ...walk(60), { answer: 12345 }],
  },
  {
    name: 'the largest secret',
    exercise: 'medium',
    draws: [scalar(64620)],
    steps: [{ info: null }, ...walk(12), { answer: 64620 }],
  },
  {
    name: 'one addition past the budget',
    exercise: 'starved',
    steps: [...walk(64), { add: ['G', 'G'] }, { info: null }, { answer: 1 }],
  },
  {
    name: 'a call after the answer',
    exercise: 'starved',
    draws: [scalar(9)],
    steps: [{ answer: 9 }, { info: null }],
  },
  ...[1, 0, '', {}, []].map((argument, i): Script => ({
    name: `info refuses this argument (${i + 1})`,
    exercise: 'small',
    steps: [{ info: argument }, { add: ['G', 'G'] }],
  })),
  ...[
    ['x', 'y'],
    null,
    UNKNOWN,
    7,
    {},
    { a: UNKNOWN, b: UNKNOWN },
    { a: 1, b: 2 },
    { a: null, b: null },
  ].map((argument, i): Script => ({
    name: `add refuses this argument (${i + 1})`,
    exercise: 'small',
    steps: [{ addRaw: argument }, { info: null }],
  })),
  ...[0, -1, 599, 600, 1.5, '7', [7], null, true, {}].map((argument, i): Script => ({
    name: `this answer is refused (${i + 1})`,
    exercise: 'small',
    steps: [{ answer: argument }],
  })),
  {
    name: 'this answer is refused in the larger group',
    exercise: 'medium',
    steps: [{ answer: 64621 }],
  },
];

async function record(script: Script): Promise<RecordedGame> {
  const queue = [...(script.draws ?? [])];
  const draws: string[] = [];
  const game = await createDlogChallenge(script.exercise, {
    randomBytes: (length) => {
      const hex =
        queue.shift() ??
        createHash('sha256')
          .update(`${script.name}, draw ${draws.length}`)
          .digest('hex')
          .slice(0, 2 * length);
      draws.push(hex);
      const out = new Uint8Array(Buffer.from(hex, 'hex'));
      if (out.length !== length) throw new Error(`A draw of ${length} bytes was expected.`);
      return out;
    },
  });
  // The first two labels that the game draws belong to G and Q.
  const labels = [...new Set(draws.filter((hex) => hex.length === 16))].slice(0, 2);
  const sums: string[] = [];
  const named = (name: string | number): string =>
    typeof name === 'number' ? sums[name] : labels[name === 'G' ? 0 : 1];
  const steps: RecordedStep[] = [];
  let secret: number | null = null;
  for (const step of script.steps) {
    const call = 'info' in step ? 'info' : 'answer' in step ? 'answer' : 'add';
    const argument =
      'info' in step
        ? step.info
        : 'answer' in step
          ? step.answer
          : 'addRaw' in step
            ? step.addRaw
            : { a: named(step.add[0]), b: named(step.add[1]) };
    try {
      if (call === 'answer') {
        const { won, title, detail, record } = await game.finish(game.parseResult(argument));
        const { k, additions } = record as Record<string, number>;
        secret = k;
        steps.push({ call, argument, reply: { won, title, detail, additions } });
      } else {
        const reply = await game.oracles[call](argument);
        if (call === 'add') sums.push(reply as string);
        steps.push({ call, argument, reply });
      }
    } catch (error) {
      steps.push({ call, argument, error: (error as Error).message });
    }
  }
  return { name: script.name, exercise: script.exercise, draws, secret, steps };
}

export async function recordGames(): Promise<RecordedGame[]> {
  const games: RecordedGame[] = [];
  for (const script of SCRIPTS) games.push(await record(script));
  return games;
}
