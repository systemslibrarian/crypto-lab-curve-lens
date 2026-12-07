import { describe, expect, it } from 'vitest';
import { enumeratePoints } from './curve';
import {
  createDlogChallenge,
  GROUPS,
  groupIsSound,
  sampleScalar,
  type DlogMode,
  type DlogPlatform,
} from './dlog-challenge';
import { BRUTE_FORCE_ATTACK, BSGS_ATTACK } from './student-challenge';

function seeded(seed: number): DlogPlatform {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) & 0xff;
  };
  return { randomBytes: (n) => Uint8Array.from({ length: n }, next) };
}

/** First chunk: the 4-byte scalar draw; every later request gets fresh seeded bytes. */
function withScalar(k: number, seed = 1): DlogPlatform {
  const rest = seeded(seed);
  let first = true;
  return {
    randomBytes: (n) => {
      if (first && n === 4) {
        first = false;
        return Uint8Array.of(0, 0, ((k - 1) >> 8) & 0xff, (k - 1) & 0xff);
      }
      return rest.randomBytes(n);
    },
  };
}

const compile = (src: string) =>
  new Function(`${src}\nreturn attack;`)() as (o: unknown) => Promise<number>;

async function play(mode: DlogMode, src: string, platform: DlogPlatform): Promise<boolean> {
  const game = await createDlogChallenge(mode, platform);
  return (await game.finish(game.parseResult(await compile(src)(game.oracles)))).won;
}

describe('discrete-log challenger', () => {
  it('uses generators of the stated prime order on their curves', () => {
    for (const mode of ['small', 'medium'] as const) expect(groupIsSound(GROUPS[mode])).toBe(true);
    expect(enumeratePoints(GROUPS.small.curve).length + 1).toBe(599);
  });

  it('samples k uniformly in [1, n − 1] by rejection', () => {
    const script = [
      [0xff, 0xff, 0xff, 0xff],
      [0, 0, 0, 5],
    ];
    const platform = { randomBytes: () => Uint8Array.from(script.shift()!) };
    expect(sampleScalar(599, platform)).toBe(6);
  });

  it('publishes Q = k·G as a label and accepts exactly k', async () => {
    const game = await createDlogChallenge('small', withScalar(77));
    const { G, Q, order, budget } = (await game.oracles.info(null)) as Record<
      string,
      string | number
    >;
    expect([order, budget]).toEqual([599, 600]);
    expect(G).toMatch(/^[0-9a-f]{16}$/);
    expect(Q).not.toBe(G);
    expect((await game.finish(77)).won).toBe(true);
    const g2 = await createDlogChallenge('small', withScalar(77));
    expect((await g2.finish(78)).won).toBe(false);
  });

  it('adds through labels: equal points get equal labels, and G + G + … reaches Q at k', async () => {
    const game = await createDlogChallenge('small', withScalar(5));
    const { G, Q } = (await game.oracles.info(null)) as Record<string, string>;
    let P = G;
    for (let i = 2; i <= 5; i += 1) P = (await game.oracles.add({ a: P, b: G })) as string;
    expect(P).toBe(Q);
    const twoG = await game.oracles.add({ a: G, b: G });
    const twoGagain = await game.oracles.add({ a: G, b: G });
    expect(twoG).toBe(twoGagain);
  });

  it('enforces the addition budget, and the failure is fatal', async () => {
    const game = await createDlogChallenge('starved', seeded(3));
    const { G } = (await game.oracles.info(null)) as Record<string, string>;
    for (let i = 0; i < 64; i += 1) await game.oracles.add({ a: G, b: G });
    await expect(game.oracles.add({ a: G, b: G })).rejects.toThrow(
      'This game allows at most 64 additions.',
    );
    await expect(game.oracles.info(null)).rejects.toThrow('This game allows at most 64 additions.');
  });

  it('refuses unknown labels and malformed calls with exact messages', async () => {
    const cases: [string, unknown, string][] = [
      [
        'add',
        { a: 'deadbeefdeadbeef', b: 'deadbeefdeadbeef' },
        'Pass labels this game has given you.',
      ],
      ['add', ['x', 'y'], 'add expects { a, b }.'],
      ['info', 1, 'Call info(null).'],
    ];
    for (const [oracle, arg, message] of cases) {
      const g = await createDlogChallenge('small', seeded(4));
      await expect(
        (g.oracles as Record<string, (x: unknown) => Promise<unknown>>)[oracle](arg),
      ).rejects.toThrow(message);
    }
    for (const bad of [0, 599, 1.5, '7', null]) {
      const g = await createDlogChallenge('small', seeded(5));
      expect(() => g.parseResult(bad)).toThrow('Return k as an integer from 1 to 598.');
    }
  });

  it('rejects a result while a query is outstanding, and closes after finish', async () => {
    const game = await createDlogChallenge('small', seeded(6));
    const { G } = (await game.oracles.info(null)) as Record<string, string>;
    const inflight = game.oracles.add({ a: G, b: G });
    expect(() => game.finish(1)).toThrow('Await every oracle query before returning an answer.');
    await expect(inflight).rejects.toThrow('Await every oracle query before returning an answer.');
    const g2 = await createDlogChallenge('small', seeded(7));
    await g2.finish(1);
    await expect(g2.oracles.info(null)).rejects.toThrow('This game is already closed.');
  });
});

describe('worked programs', () => {
  it('brute force finds every k in the 599-point group, including the largest', async () => {
    for (const k of [1, 2, 300, 597, 598])
      expect(await play('small', BRUTE_FORCE_ATTACK, withScalar(k))).toBe(true);
  });
  it('brute force covers exactly k ≤ 601 in the 64,621-point group', async () => {
    expect(await play('medium', BRUTE_FORCE_ATTACK, withScalar(601))).toBe(true);
    expect(await play('medium', BRUTE_FORCE_ATTACK, withScalar(602))).toBe(false);
  });
  it('baby-step giant-step finds every k in the 64,621-point group', async () => {
    for (const k of [1, 255, 256, 12345, 64619, 64620]) {
      expect(await play('medium', BSGS_ATTACK, withScalar(k)), `k = ${k}`).toBe(true);
    }
  });
  it('with 64 additions it covers exactly k ≤ 736', async () => {
    expect(await play('starved', BSGS_ATTACK, withScalar(736))).toBe(true);
    expect(await play('starved', BSGS_ATTACK, withScalar(737))).toBe(false);
  });
});
