/**
 * Discrete-log game for the student Challenge (GAME-SEARCH).
 *
 * Each game draws a secret k and publishes Q = k·G on a small prime-order
 * curve. The program never sees coordinates: every point is an opaque random
 * label, and the only operation is add({"a": label, "b": label}), counted against
 * a budget. The error messages use the words of the Python program on the page.
 * python/oracle.py is the same game for the kit; python/fixtures/games.json ties the two.
 * This is the generic group model (Shoup 1997), where the square-root cost of
 * baby-step giant-step is also a lower bound.
 *
 *   small    n = 599,    budget 600 additions
 *   medium   n = 64,621, budget 600 additions
 *   starved  n = 64,621, budget 64 additions (the control)
 */
import type { StudentGame, StudentQuery } from 'crypto-lab-hidden-bit/experiments';
import {
  addPoints,
  isOnCurve,
  pointsEqual,
  scalarMultiply,
  type FinitePoint,
  type Point,
  type SmallCurveConfig,
} from './curve';

export type DlogMode = 'small' | 'medium' | 'starved';
export const MODES: readonly DlogMode[] = ['small', 'medium', 'starved'];

export interface ChallengeGroup {
  curve: SmallCurveConfig;
  generator: FinitePoint;
  order: number;
  budget: number;
}

const SMALL_GENERATOR: FinitePoint = { x: 0, y: 222 };
const MEDIUM_GENERATOR: FinitePoint = { x: 0, y: 19672 };
const SMALL_CURVE: SmallCurveConfig = {
  name: 'Challenge curve, 599 points',
  kind: 'weierstrass',
  p: 601,
  a: 3,
  b: 2,
  generator: SMALL_GENERATOR,
  subtitle: 'y^2 = x^3 + 3x + 2 mod 601',
};
const MEDIUM_CURVE: SmallCurveConfig = {
  name: 'Challenge curve, 64,621 points',
  kind: 'weierstrass',
  p: 65029,
  a: 2,
  b: 5,
  generator: MEDIUM_GENERATOR,
  subtitle: 'y^2 = x^3 + 2x + 5 mod 65029',
};

export const GROUPS: Record<DlogMode, ChallengeGroup> = {
  small: { curve: SMALL_CURVE, generator: SMALL_GENERATOR, order: 599, budget: 600 },
  medium: { curve: MEDIUM_CURVE, generator: MEDIUM_GENERATOR, order: 64621, budget: 600 },
  starved: { curve: MEDIUM_CURVE, generator: MEDIUM_GENERATOR, order: 64621, budget: 64 },
};

export interface DlogPlatform {
  randomBytes(length: number): Uint8Array;
}
const webPlatform: DlogPlatform = {
  randomBytes: (n) => crypto.getRandomValues(new Uint8Array(n)),
};

function fresh(platform: DlogPlatform, length: number): Uint8Array {
  const out = platform.randomBytes(length);
  if (!(out instanceof Uint8Array) || out.length !== length) {
    throw new Error('Random source returned an invalid byte string.');
  }
  return out;
}

/** Uniform k in [1, n − 1], by rejection from 4 random bytes. */
export function sampleScalar(order: number, platform: DlogPlatform): number {
  const span = order - 1;
  const limit = Math.floor(2 ** 32 / span) * span;
  for (;;) {
    const [a, b, c, d] = fresh(platform, 4);
    const v = ((a << 24) | (b << 16) | (c << 8) | d) >>> 0;
    if (v < limit) return 1 + (v % span);
  }
}

const pointKey = (p: Point): string => (p === null ? 'O' : `${p.x},${p.y}`);

export async function createDlogChallenge(
  mode: DlogMode,
  platform: DlogPlatform = webPlatform,
): Promise<StudentGame<number>> {
  if (!MODES.includes(mode)) throw new TypeError('Unknown construction.');
  const group = GROUPS[mode];
  const secret = sampleScalar(group.order, platform);
  const target = scalarMultiply(group.curve, secret, group.generator);
  const labelOf = new Map<string, string>();
  const pointOf = new Map<string, Point>();
  const label = (p: Point): string => {
    const k = pointKey(p);
    let l = labelOf.get(k);
    while (l === undefined) {
      const candidate = Array.from(fresh(platform, 8), (b) => b.toString(16).padStart(2, '0')).join(
        '',
      );
      if (!pointOf.has(candidate)) {
        l = candidate;
        labelOf.set(k, l);
        pointOf.set(l, p);
      }
    }
    return l;
  };
  const transcript: StudentQuery[] = [];
  let additions = 0;
  let pending = 0;
  let closed = false;
  let failure: Error | undefined;
  const fail = (cause: unknown): never => {
    failure ??= cause instanceof Error ? cause : new Error('The oracle failed.');
    throw failure;
  };
  const checkOpen = (): void => {
    if (failure) throw failure;
    if (closed) throw new Error('This game is already closed.');
  };
  const known = (raw: unknown): Point => {
    if (typeof raw !== 'string' || !pointOf.has(raw)) {
      throw new TypeError('Pass labels this game has given you.');
    }
    return pointOf.get(raw)!;
  };
  const parseResult = (raw: unknown): number => {
    checkOpen();
    if (typeof raw !== 'number' || !Number.isInteger(raw) || raw < 1 || raw >= group.order) {
      return fail(new TypeError(`Return k as an integer from 1 to ${group.order - 1}.`));
    }
    return raw;
  };
  const G = label(group.generator);
  const Q = label(target);
  return {
    oracles: Object.freeze({
      info: async (arg: unknown) => {
        checkOpen();
        if (arg !== null) return fail(new TypeError('Call info(None).'));
        return { order: group.order, budget: group.budget, G, Q };
      },
      add: async (arg: unknown) => {
        checkOpen();
        let sum: Point;
        try {
          if (typeof arg !== 'object' || arg === null || Array.isArray(arg)) {
            throw new TypeError('add expects {"a": label, "b": label}.');
          }
          const r = arg as Record<string, unknown>;
          const a = known(r.a);
          const b = known(r.b);
          if (additions >= group.budget) {
            throw new RangeError(`This game allows at most ${group.budget} additions.`);
          }
          additions += 1;
          sum = addPoints(group.curve, a, b);
        } catch (error) {
          return fail(error);
        }
        pending += 1;
        try {
          await Promise.resolve();
          checkOpen();
          return label(sum);
        } finally {
          pending -= 1;
        }
      },
    }),
    parseResult,
    finish: (answer: number) => {
      const k = parseResult(answer);
      if (pending !== 0)
        return fail(new Error('Await every oracle query before returning an answer.'));
      closed = true;
      const won = pointsEqual(scalarMultiply(group.curve, k, group.generator), target);
      transcript.push({
        method: 'add, all calls of this game',
        input: `${additions} of ${group.budget} additions used`,
        output: 'one label for each addition',
      });
      return {
        won,
        title: won ? 'Discrete log recovered: k·G = Q' : 'Not the discrete log',
        detail: won
          ? `You returned the secret k = ${secret}.`
          : `Your k·G is not Q. The secret was k = ${secret}.`,
        queries: transcript.map((q) => ({ ...q })),
        record: {
          construction: mode,
          order: group.order,
          budget: group.budget,
          additions,
          k: secret,
        },
      };
    },
    dispose: () => {
      closed = true;
    },
  };
}

/** The challenge generators lie on their curves and have the stated prime order. */
export function groupIsSound(group: ChallengeGroup): boolean {
  return (
    isOnCurve(group.curve, group.generator) &&
    scalarMultiply(group.curve, group.order, group.generator) === null
  );
}
